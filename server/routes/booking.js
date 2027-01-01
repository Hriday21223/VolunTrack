import express from 'express'
import jwt from 'jsonwebtoken'
import rateLimit from '../limiter.js'
import { query, hasDatabase, getPool } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { verifyTurnstile } from '../turnstile.js'
import { requestAppLang } from '../emailStrings.js'
import { readGuest, verifyBookingToken, managePath, MAX_OPEN_PER_GUEST } from '../bookingPages.js'
import { LIVE_PAGE, HOUR_COVERED, shapePage, livePage, openSlots, outsideBusy, pruneBookings } from '../bookingStore.js'
import { loadBooking, emailGuest, tellAdmin, tellAdminMessage } from '../bookingEmails.js'
import { readReply, addMessage, listMessages } from '../bookingMessages.js'
import { videoOn, makeRoom } from '../videoCalls.js'
import { loadForEmail } from '../meetingEmails.js'
import { connectCalendar, googleCalendarOn } from '../googleCalendar.js'

// Public side of the admins' booking pages, at /api/booking: the open times
// behind a link, booking one, and moving or cancelling it from the signed link
// in the email. Only open times are ever sent, never what fills the others.
// The admin's own settings are in server/routes/adminMeetings.js.
const router = express.Router()
const limit = (windowMs, max) => rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const readLimiter = limit(15 * 60 * 1000, 300)
const writeLimiter = limit(60 * 60 * 1000, 20)
const messageLimiter = limit(60 * 60 * 1000, 30)
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const CUSTOMERS = ['school', 'school_staff', 'org']
const TAKEN = { status: 409, error: 'That time was just taken. Pick another one.' }
const CLOSED = { status: 404, error: 'This booking page isn’t open right now.' }

router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

const fail = (res, what, error) => {
  console.error(`booking ${what} failed:`, error.message)
  return res.status(500).json({ error: 'Could not do that. Please try again.' })
}
const publicPage = (p) => ({ slug: p.slug, name: p.name, intro: p.intro, minutes: p.minutes })

const bookable = async () => {
  const { rows } = await query(`${LIVE_PAGE} AND u.admin_away_at IS NULL AND u.email NOT LIKE $1 ORDER BY name`, [process.env.NODE_ENV === 'production' ? '%@test.com' : ''])
  return rows.map(shapePage)
}

// GET /api/booking — everyone a school or organization can book.
router.get('/', readLimiter, requireDb, requireAuth(...CUSTOMERS), async (_req, res) => {
  try {
    return res.json({ pages: (await bookable()).map(publicPage) })
  } catch (error) { return fail(res, 'list', error) }
})

// GET /api/booking/for-schools — the admins who show their page on
// /for-schools, for visitors. The name is a reserved link name.
router.get('/for-schools', readLimiter, requireDb, async (_req, res) => {
  try {
    return res.json({ pages: (await bookable()).filter((p) => p.onSite).map(publicPage) })
  } catch (error) { return fail(res, 'list', error) }
})

// A signed-in school or organization doesn't type what we already know.
async function prefill(auth) {
  if (!auth || !CUSTOMERS.includes(auth.role)) return null
  const { rows: [u] } = await query(
    `SELECT u.name, u.email, s.name AS school, o.name AS org FROM users u
       LEFT JOIN schools s ON s.id = u.school_id LEFT JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`,
    [auth.sub],
  )
  if (!u) return null
  return auth.role === 'org' ? { kind: 'org', name: u.name, email: u.email, withName: u.org || '' } : { kind: 'school', name: u.name, email: u.email, withName: u.school || '' }
}

// Runs `work(client)` holding the calendar's lock, so no two bookings (or an
// admin and a booking) take the same time. → what work returns, or { error }.
async function locked(work) {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('admin_meetings'))`)
    const out = await work(client)
    await client.query(out?.error ? 'ROLLBACK' : 'COMMIT')
    return out
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally { client.release() }
}
const slotAt = (slots, startsAt) => {
  const t = Date.parse(startsAt)
  return slots.find((s) => Date.parse(s.startsAt) === t)
}
// Reminders already covered by the email that goes out now count as sent.
const markReminders = (client, id) => client.query(
  `UPDATE admin_meetings SET
     reminded_day_at = CASE WHEN starts_at <= now() + interval '24 hours' THEN now() END,
     reminded_soon_at = CASE WHEN starts_at <= now() + interval '20 minutes' THEN now() END
   WHERE id = $1`, [id])

// ── Moving or cancelling, with the signed link from the email ─────────────
// The link's two parts come in the body, so they stay out of server logs.
async function bookingFrom(req, res) {
  const { id, t } = req.body || {}
  const b = verifyBookingToken(id, t) ? await loadBooking('id', id) : null
  if (!b) res.status(404).json({ error: 'That link doesn’t work any more.' })
  return b
}
const isOver = (b) => new Date(b.startsAt).getTime() <= Date.now()
const forGuest = (b) => ({
  status: b.status, over: isOver(b), admin: b.adminName, slug: b.slug, withName: b.withName,
  startsAt: b.startsAt, endsAt: b.endsAt, link: b.status === 'booked' ? b.link : null,
})

// POST /api/booking/manage/view { id, t }
router.post('/manage/view', readLimiter, requireDb, async (req, res) => {
  try {
    const b = await bookingFrom(req, res)
    if (!b) return undefined
    const page = b.status === 'booked' && !isOver(b) ? await livePage('admin', b.adminId) : null
    return res.json({ booking: forGuest(b), messages: b.status === 'booked' ? await listMessages(b.id) : [], slots: page ? await openSlots(page, { ignore: b.meetingId, outside: await outsideBusy(page) }) : [] })
  } catch (error) { return fail(res, 'view', error) }
})

// POST /api/booking/manage/cancel { id, t }
router.post('/manage/cancel', readLimiter, requireDb, async (req, res) => {
  try {
    const b = await bookingFrom(req, res)
    if (!b) return undefined
    if (b.status === 'booked' && isOver(b)) return res.status(409).json({ error: 'That call has already started.' })
    const meeting = b.meetingId ? await loadForEmail(b.meetingId) : null
    const { rowCount } = await query(`UPDATE admin_bookings SET status = 'cancelled' WHERE id = $1 AND status = 'booked'`, [b.id])
    if (rowCount) {
      if (b.meetingId) await query('DELETE FROM admin_meetings WHERE id = $1', [b.meetingId])
      emailGuest('cancelled_self', b)
      tellAdmin('cancelled', b, meeting)
    }
    return res.json({ booking: forGuest({ ...b, status: 'cancelled' }) })
  } catch (error) { return fail(res, 'cancel', error) }
})

// POST /api/booking/manage/message { id, t, body } → { messages }: an answer to
// the admin, while the call stands.
router.post('/manage/message', messageLimiter, requireDb, async (req, res) => {
  try {
    const b = await bookingFrom(req, res)
    if (!b) return undefined
    const m = readReply(req.body)
    if (m.error) return res.status(400).json({ error: m.error })
    if (b.status !== 'booked' || !b.meetingId) return res.status(409).json({ error: 'That call was cancelled.' })
    const { rows: [recent] } = await query(`SELECT 1 FROM admin_booking_messages WHERE booking_id = $1 AND NOT from_admin AND created_at > now() - interval '10 minutes' LIMIT 1`, [b.id])
    if (!(await addMessage(b.id, { body: m.body }))) return res.status(409).json({ error: 'This chat is full.' })
    tellAdminMessage(b, m.body, { email: !recent })
    return res.status(201).json({ messages: await listMessages(b.id) })
  } catch (error) { return fail(res, 'message', error) }
})

// POST /api/booking/manage/move { id, t, startsAt }
router.post('/manage/move', writeLimiter, requireDb, async (req, res) => {
  try {
    const b = await bookingFrom(req, res)
    if (!b) return undefined
    // Looked up before taking the lock: a second connection inside it could
    // leave everyone waiting when the pool is full.
    const page = await livePage('admin', b.adminId)
    if (!page) return res.status(CLOSED.status).json({ error: CLOSED.error })
    const outside = await outsideBusy(page, { fresh: true })
    const out = await locked(async (client) => {
      const q = (sql, params) => client.query(sql, params)
      // Read again under the lock: it may have been cancelled or moved since.
      const { rows: [now] } = await q('SELECT status, meeting_id, starts_at FROM admin_bookings WHERE id = $1', [b.id])
      if (now?.status !== 'booked' || !now.meeting_id) return { status: 409, error: 'That call was cancelled.' }
      if (new Date(now.starts_at) <= new Date()) return { status: 409, error: 'That call has already started.' }
      const slot = slotAt(await openSlots(page, { q, ignore: now.meeting_id, outside }), req.body?.startsAt)
      if (!slot) return TAKEN
      await q('UPDATE admin_meetings SET starts_at = $2, ends_at = $3, updated_at = now() WHERE id = $1', [now.meeting_id, slot.startsAt, slot.endsAt])
      await q(`UPDATE admin_bookings SET starts_at = $2::timestamptz, ends_at = $3, reminded_hour_at = CASE WHEN $2::timestamptz <= now() + ${HOUR_COVERED} THEN now() END WHERE id = $1`, [b.id, slot.startsAt, slot.endsAt])
      await markReminders(client, now.meeting_id)
      return {}
    })
    if (out.error) return res.status(out.status).json({ error: out.error })
    const after = await loadBooking('id', b.id)
    emailGuest('moved', after)
    tellAdmin('moved', after)
    return res.json({ booking: forGuest(after) })
  } catch (error) { return fail(res, 'move', error) }
})

// GET /api/booking/google/callback — Google sends an admin back here after
// they connect their calendar (server/googleCalendar.js); the signed 15-minute
// state from /api/admin/meetings/google/connect-url says which admin.
router.get('/google/callback', writeLimiter, requireDb, async (req, res) => {
  const site = (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
  const back = (how) => res.redirect(302, `${site}/admin/calendar?google=${how}`)
  let adminId
  try {
    const st = jwt.verify(String(req.query.state || ''), process.env.JWT_SECRET, { algorithms: ['HS256'] })
    if (st?.purpose !== 'calendar_connect' || !st.admin) throw new Error('bad state')
    adminId = st.admin
  } catch { return back('expired') }
  if (req.query.error || !req.query.code) return back('declined')
  if (!googleCalendarOn()) return back('failed')
  try {
    const { rows: [u] } = await query(`SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND paused_at IS NULL AND inactive_at IS NULL`, [adminId])
    if (!u) return back('failed')
    await connectCalendar(adminId, String(req.query.code))
    return back('connected')
  } catch (error) {
    console.error('google calendar connect failed:', error.message)
    return back(error.code === 'scope' ? 'declined' : 'failed')
  }
})

// ── A booking page ────────────────────────────────────────────────────────
// GET /api/booking/:slug → { page, slots, me }
router.get('/:slug', readLimiter, requireDb, async (req, res) => {
  try {
    const page = await livePage('slug', String(req.params.slug).toLowerCase())
    if (!page) return res.status(CLOSED.status).json({ error: CLOSED.error })
    const [slots, me] = await Promise.all([outsideBusy(page).then((outside) => openSlots(page, { outside })), prefill(req.auth)])
    return res.json({ page: publicPage(page), slots, me })
  } catch (error) { return fail(res, 'page', error) }
})

// POST /api/booking/:slug { startsAt, kind, withName, name, email, phone, guests, note, timeZone, turnstileToken }
router.post('/:slug', writeLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const g = readGuest(req.body)
  if (g.error) return res.status(400).json({ error: g.error })
  try {
    const page = await livePage('slug', String(req.params.slug).toLowerCase())
    if (!page) return res.status(CLOSED.status).json({ error: CLOSED.error })
    const id = uid('bkg')
    const outside = await outsideBusy(page, { fresh: true })
    const out = await locked(async (client) => {
      const q = (sql, params) => client.query(sql, params)
      const { rows: [{ n }] } = await q(
        `SELECT count(*)::int AS n FROM admin_bookings WHERE admin_id = $1 AND email_key(guest_email) = email_key($2) AND status = 'booked' AND starts_at > now()`,
        [page.adminId, g.email],
      )
      if (n >= MAX_OPEN_PER_GUEST) return { status: 409, error: 'You already have calls booked here. Move or cancel one from its email first.' }
      const slot = slotAt(await openSlots(page, { q, outside }), req.body?.startsAt)
      if (!slot) return TAKEN
      const meetingId = uid('mtg')
      // No call link of their own: the call gets its own VolunTrack one.
      const link = page.link || (videoOn() ? await makeRoom({ kind: 'guest', adminId: page.adminId, q }) : null)
      await q(
        `INSERT INTO admin_meetings (id, title, kind, with_name, starts_at, ends_at, link, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [meetingId, `Call with ${g.withName}`, g.kind, g.withName, slot.startsAt, slot.endsAt, link, page.adminId],
      )
      await q('INSERT INTO admin_meeting_attendees (meeting_id, user_id) VALUES ($1, $2)', [meetingId, page.adminId])
      await markReminders(client, meetingId)
      await q(
        `INSERT INTO admin_bookings (id, meeting_id, admin_id, booked_by, kind, with_name, guest_name, guest_email, note, language, time_zone, starts_at, ends_at, guests, phone, reminded_hour_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::timestamptz, $13, $14, $15, CASE WHEN $12::timestamptz <= now() + ${HOUR_COVERED} THEN now() END)`,
        [id, meetingId, page.adminId, CUSTOMERS.includes(req.auth?.role) ? req.auth.sub : null, g.kind, g.withName, g.name, g.email, g.note, requestAppLang(req), g.timeZone, slot.startsAt, slot.endsAt, g.guests, g.phone],
      )
      return {}
    })
    if (out.error) return res.status(out.status).json({ error: out.error })
    const b = await loadBooking('id', id)
    emailGuest('booked', b)
    tellAdmin('booked', b)
    pruneBookings().catch(() => {})
    return res.status(201).json({ booking: forGuest(b), managePath: managePath(id) })
  } catch (error) { return fail(res, 'create', error) }
})

export default router
