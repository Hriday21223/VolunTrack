import express from 'express'
import jwt from 'jsonwebtoken'
import rateLimit from '../limiter.js'
import { query, hasDatabase, getPool } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { readMeeting, freeSlots, validTimeZone, dayIn, KINDS, MAX_ATTENDEES } from '../adminMeetings.js'
import { notifyMeeting, loadForEmail, whenText } from '../meetingEmails.js'
import { DEFAULT_PAGE, readPage, slugFrom } from '../bookingPages.js'
import { shapePage, syncBookingTimes } from '../bookingStore.js'
import { isRealMainEmail, sameSideSql } from '../mainAdmin.js'
import { googleCalendarOn, calendarAuthUrl, calendarStatus, disconnectCalendar } from '../googleCalendar.js'
import { loadBooking, emailGuest, sendMessageEmail } from '../bookingEmails.js'
import { videoOn } from '../videoCalls.js'
import { makeBookingAccount } from '../bookingAccount.js'
import { DEFAULT_DRAFT, readMessage, fillDraft, addMessage, listMessages } from '../bookingMessages.js'

// Admin calendar (#1249), for every admin whatever their areas (no RULES
// entry, like Team chat). Everyone sees every admin meeting, so the team can
// see who is busy; bookings that would put someone in two meetings at once,
// or in a meeting on their time off, are refused. All on the server.
const router = express.Router()
const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
// Each one is an email to someone outside the team.
const messageLimiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 60 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const admin = [limiter, requireDb, requireAuth('admin')]

const CHI = `'America/Chicago'`
const MEETING_SELECT = `SELECT m.*, c.name AS created_name,
  COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', COALESCE(u.name, u.email)) ORDER BY u.name)
              FROM admin_meeting_attendees a JOIN users u ON u.id = a.user_id WHERE a.meeting_id = m.id), '[]') AS people,
  (SELECT json_build_object('name', b.guest_name, 'email', b.guest_email, 'note', b.note, 'guests', b.guests, 'phone', b.phone, 'kind', b.kind,
    'account', (SELECT json_build_object('ready', u.password_hash IS NOT NULL, 'schoolId', u.school_id, 'orgId', u.organization_id) FROM users u WHERE u.id = b.account_user_id)) FROM admin_bookings b WHERE b.meeting_id = m.id) AS booking
  FROM admin_meetings m LEFT JOIN users c ON c.id = m.created_by`

const shape = (r, me, isMain) => ({
  id: r.id, title: r.title, kind: r.kind, kindLabel: KINDS[r.kind], withName: r.with_name,
  startsAt: r.starts_at, endsAt: r.ends_at, link: r.link, notes: r.notes,
  createdBy: r.created_by, createdName: r.created_name || null,
  attendees: r.people, mine: r.people.some((p) => p.id === me),
  canEdit: r.created_by === me || isMain,
  booking: r.booking || null, // booked on a booking page: who by
})

// With a viewer, only the admins on their side (the test admins are kept apart).
async function admins(viewer = null) {
  const { rows } = await query(`SELECT u.id, COALESCE(u.name, u.email) AS name FROM users u WHERE u.role = 'admin' AND ($1::text IS NULL OR ${sameSideSql('u', '$1')}) ORDER BY name`, [viewer])
  return rows
}

// Approved time off overlapping [from, to] (Chicago dates), dates only.
async function timeOffBetween(fromDay, toDay, viewer = null) {
  const { rows } = await query(
    `SELECT l.admin_id, COALESCE(u.name, u.email) AS name, to_char(l.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(l.ends_on, 'YYYY-MM-DD') AS ends_on
       FROM admin_leave_requests l JOIN users u ON u.id = l.admin_id AND u.role = 'admin'
      WHERE l.status = 'approved' AND l.starts_on <= $2::date AND l.ends_on >= $1::date AND ($3::text IS NULL OR ${sameSideSql('u', '$3')})
      ORDER BY l.starts_on`,
    [fromDay, toDay, viewer],
  )
  return rows.map((r) => ({ adminId: r.admin_id, name: r.name, startsOn: r.starts_on, endsOn: r.ends_on }))
}

// GET /api/admin/meetings?from=&to= (ISO times, at most 62 days apart)
router.get('/', ...admin, async (req, res) => {
  const me = req.auth.sub
  const from = Date.parse(req.query.from)
  const to = Date.parse(req.query.to)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 62 * 864e5) {
    return res.status(400).json({ error: 'Pick a week or a month to show.' })
  }
  try {
    const { isMain } = await adminAccess(me)
    const [{ rows }, team, off] = await Promise.all([
      query(`${MEETING_SELECT} WHERE m.starts_at < $2 AND m.ends_at > $1 ORDER BY m.starts_at LIMIT 500`, [new Date(from), new Date(to)]),
      admins(me),
      timeOffBetween(dayIn(from), dayIn(to), me),
    ])
    const { rows: [pref] } = await query('SELECT meeting_email_opt_out FROM users WHERE id = $1', [me])
    return res.json({ meetings: rows.map((r) => shape(r, me, isMain)), admins: team, timeOff: off, me, isMain, emails: !pref?.meeting_email_opt_out })
  } catch (error) {
    console.error('admin meetings read failed:', error)
    return res.status(500).json({ error: 'Could not load the calendar.' })
  }
})

// PUT /api/admin/meetings/emails { on } — invite emails and reminders for me.
router.put('/emails', ...admin, async (req, res) => {
  try {
    await query('UPDATE users SET meeting_email_opt_out = $2 WHERE id = $1', [req.auth.sub, req.body?.on === false])
    return res.json({ emails: req.body?.on !== false })
  } catch (error) {
    console.error('meeting email setting failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// My booking page (server/bookingPages.js): the link where schools and
// organizations pick one of my open times. Each admin sets only their own.
// GET /api/admin/meetings/booking → { page, saved, team }
router.get('/booking', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { rows } = await query(
      `SELECT p.*, COALESCE(u.name, u.email) AS name, u.email, u.admin_away_at FROM admin_booking_pages p JOIN users u ON u.id = p.admin_id AND u.role = 'admin' WHERE ${sameSideSql('u', '$1')} ORDER BY name`,
      [me],
    )
    const pages = rows.map(shapePage)
    const mine = pages.find((p) => p.adminId === me)
    const team = pages.filter((p) => p.on && p.adminId !== me).map((p) => ({ name: p.name, slug: p.slug, away: p.away }))
    const google = await calendarStatus(me)
    if (mine) return res.json({ page: mine, saved: true, team, google, video: videoOn() })
    const { rows: [u] } = await query('SELECT name, email FROM users WHERE id = $1', [me])
    return res.json({ page: { ...DEFAULT_PAGE, slug: slugFrom(u?.name), onSite: isRealMainEmail(u?.email) }, saved: false, team, google, video: videoOn() })
  } catch (error) {
    console.error('booking page read failed:', error)
    return res.status(500).json({ error: 'Could not load your booking page.' })
  }
})

// My Google Calendar, for hiding busy times on my booking page
// (server/googleCalendar.js). GET /google/connect-url → { url } of Google's
// sign-in page, which returns to /api/booking/google/callback.
router.get('/google/connect-url', ...admin, (req, res) => {
  if (!googleCalendarOn()) return res.status(503).json({ error: 'Google Calendar isn’t set up on this server yet.' })
  const state = jwt.sign({ purpose: 'calendar_connect', admin: req.auth.sub }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '15m' })
  return res.json({ url: calendarAuthUrl(state) })
})
router.delete('/google', ...admin, async (req, res) => {
  try {
    await disconnectCalendar(req.auth.sub)
    return res.json({ google: await calendarStatus(req.auth.sub) })
  } catch (error) {
    console.error('google calendar disconnect failed:', error)
    return res.status(500).json({ error: 'Could not disconnect Google Calendar.' })
  }
})

// PUT /api/admin/meetings/booking — save mine.
router.put('/booking', ...admin, async (req, res) => {
  const p = readPage(req.body)
  if (p.error) return res.status(400).json({ error: p.error })
  try {
    await query(
      `INSERT INTO admin_booking_pages (admin_id, slug, is_on, intro, time_zone, hours, minutes, buffer_minutes, notice_hours, days_ahead, link, on_site)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (admin_id) DO UPDATE SET slug = $2, is_on = $3, intro = $4, time_zone = $5, hours = $6, minutes = $7,
         buffer_minutes = $8, notice_hours = $9, days_ahead = $10, link = $11, on_site = COALESCE($12, admin_booking_pages.on_site), updated_at = now()`,
      [req.auth.sub, p.slug, p.on, p.intro, p.timeZone, JSON.stringify(p.hours), p.minutes, p.buffer, p.noticeHours, p.daysAhead, p.link || null, p.onSite],
    )
    return res.json({ page: p })
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Another admin already uses that link name. Pick another one.' })
    console.error('booking page save failed:', error)
    return res.status(500).json({ error: 'Could not save your booking page.' })
  }
})

// GET /api/admin/meetings/free?attendees=a,b&minutes=30&from=YYYY-MM-DD&days=5&tz=&dayStart=09:00&dayEnd=17:00
// The best times: when everyone picked is free and not on time off.
router.get('/free', ...admin, async (req, res) => {
  const me = req.auth.sub
  const minutes = Math.round(Number(req.query.minutes) || 30)
  const days = Math.min(14, Math.max(1, Math.round(Number(req.query.days) || 5)))
  const tz = String(req.query.tz || 'America/Chicago')
  const from = String(req.query.from || '')
  const time = /^([01]\d|2[0-3]):[0-5]\d$/
  const dayStart = time.test(req.query.dayStart) ? req.query.dayStart : '09:00'
  const dayEnd = time.test(req.query.dayEnd) ? req.query.dayEnd : '17:00'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !validTimeZone(tz) || minutes < 5 || minutes > 480 || dayEnd <= dayStart) {
    return res.status(400).json({ error: 'Pick a day, a length and working hours.' })
  }
  try {
    const team = await admins()
    const ids = new Set(team.map((a) => a.id))
    const people = [...new Set([me, ...String(req.query.attendees || '').split(',').filter(Boolean)])].filter((id) => ids.has(id)).slice(0, MAX_ATTENDEES)
    const ignore = String(req.query.ignore || '') // the meeting being moved
    const start = new Date(Date.parse(`${from}T00:00:00Z`) - 864e5)
    const end = new Date(Date.parse(`${from}T00:00:00Z`) + (days + 1) * 864e5)
    const { rows: busy } = await query(
      `SELECT DISTINCT m.id, m.starts_at, m.ends_at FROM admin_meetings m JOIN admin_meeting_attendees a ON a.meeting_id = m.id
        WHERE a.user_id = ANY($1) AND m.starts_at < $3 AND m.ends_at > $2 AND m.id <> $4`,
      [people, start, end, ignore],
    )
    const off = (await timeOffBetween(dayIn(start), dayIn(end))).filter((l) => people.includes(l.adminId))
    const offDays = new Set()
    for (const l of off) for (let d = l.startsOn; d <= l.endsOn; d = new Date(Date.parse(`${d}T12:00:00Z`) + 864e5).toISOString().slice(0, 10)) offDays.add(d)
    const slots = freeSlots({
      busy: busy.map((b) => ({ start: new Date(b.starts_at).getTime(), end: new Date(b.ends_at).getTime() })),
      offDays, from, days, minutes, timeZone: tz, dayStart, dayEnd, weekends: req.query.weekends === '1',
    })
    return res.json({ slots, people: people.length })
  } catch (error) {
    console.error('admin meetings free failed:', error)
    return res.status(500).json({ error: 'Could not find free times.' })
  }
})

// Saves a new or changed meeting under a lock, so two admins booking at the
// same moment can't both take the same person's time. → { meeting } or { error, status, clashes }
async function saveMeeting(me, body, id = null) {
  const m = readMeeting(body)
  if (m.error) return { error: m.error, status: 400 }
  const team = await admins()
  const names = Object.fromEntries(team.map((a) => [a.id, a.name]))
  if (m.attendees.some((a) => !names[a])) return { error: 'Only admins can be invited.', status: 400 }
  // A new meeting always has the admin who booked it; a changed one keeps
  // whoever booked it, even when the main admin edits it.
  const people = [...new Set(id ? m.attendees : [me, ...m.attendees])]
  if (id) {
    const { rows: [old] } = await query('SELECT created_by FROM admin_meetings WHERE id = $1', [id])
    if (old?.created_by && names[old.created_by] && !people.includes(old.created_by)) people.push(old.created_by)
  }
  if (!people.length) return { error: 'Pick who is in the meeting.', status: 400 }
  const before = id ? await loadForEmail(id) : null
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('admin_meetings'))`)
    const { rows: clashes } = await client.query(
      `SELECT a.user_id, m.title, m.starts_at, m.ends_at FROM admin_meetings m JOIN admin_meeting_attendees a ON a.meeting_id = m.id
        WHERE a.user_id = ANY($1) AND m.starts_at < $3 AND m.ends_at > $2 AND m.id <> $4
        ORDER BY m.starts_at`,
      [people, m.startsAt, m.endsAt, id || ''],
    )
    const { rows: off } = await client.query(
      `SELECT admin_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on FROM admin_leave_requests
        WHERE admin_id = ANY($1) AND status = 'approved'
          AND starts_on <= ($3::timestamptz AT TIME ZONE ${CHI})::date AND ends_on >= ($2::timestamptz AT TIME ZONE ${CHI})::date`,
      [people, m.startsAt, m.endsAt],
    )
    if (clashes.length || off.length) {
      await client.query('ROLLBACK')
      const list = [
        ...clashes.map((c) => ({ adminId: c.user_id, name: c.user_id === me ? 'You' : names[c.user_id], title: c.title, startsAt: c.starts_at, endsAt: c.ends_at })),
        ...off.map((o) => ({ adminId: o.admin_id, name: o.admin_id === me ? 'You' : names[o.admin_id], timeOff: { startsOn: o.starts_on, endsOn: o.ends_on } })),
      ]
      return { error: 'That time clashes with someone’s other meeting or time off. Pick another time, or use Find the best time.', status: 409, clashes: list }
    }
    const meetingId = id || uid('mtg')
    if (id) {
      await client.query(
        `UPDATE admin_meetings SET title = $2, kind = $3, with_name = $4, starts_at = $5, ends_at = $6, link = $7, notes = $8, updated_at = now() WHERE id = $1`,
        [id, m.title, m.kind, m.withName, m.startsAt, m.endsAt, m.link, m.notes],
      )
      await client.query('DELETE FROM admin_meeting_attendees WHERE meeting_id = $1', [id])
    } else {
      await client.query(
        `INSERT INTO admin_meetings (id, title, kind, with_name, starts_at, ends_at, link, notes, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [meetingId, m.title, m.kind, m.withName, m.startsAt, m.endsAt, m.link, m.notes, me],
      )
    }
    await client.query(
      `INSERT INTO admin_meeting_attendees (meeting_id, user_id) SELECT $1, unnest($2::text[])`,
      [meetingId, people],
    )
    // Reminders already covered by the invite or change email count as sent.
    await client.query(
      `UPDATE admin_meetings SET
         reminded_day_at = CASE WHEN starts_at <= now() + interval '24 hours' THEN now() END,
         reminded_soon_at = CASE WHEN starts_at <= now() + interval '20 minutes' THEN now() END
       WHERE id = $1`,
      [meetingId],
    )
    await client.query('COMMIT')
    const after = await loadForEmail(meetingId)
    if (after) {
      const was = new Set((before?.attendees || []).map((a) => a.id))
      const now = after.attendees.map((a) => a.id)
      notifyMeeting('invite', after, now.filter((x) => !was.has(x)), me)
      const moved = before && ['title', 'link', 'withName', 'kind'].some((k) => (before[k] || null) !== (after[k] || null))
        || (before && (+new Date(before.startsAt) !== +new Date(after.startsAt) || +new Date(before.endsAt) !== +new Date(after.endsAt)))
      if (moved) notifyMeeting('changed', after, now.filter((x) => was.has(x)), me)
      // Booked on a booking page: the school or organization hears about a
      // new time or call link too (never about the team's own title or notes).
      if (before) {
        await syncBookingTimes(meetingId)
        if ((before.link || null) !== (after.link || null) || +new Date(before.startsAt) !== +new Date(after.startsAt) || +new Date(before.endsAt) !== +new Date(after.endsAt)) {
          emailGuest('moved', await loadBooking('meeting', meetingId))
        }
      }
      if (before) notifyMeeting('removed', before, [...was].filter((x) => !now.includes(x)), me)
    }
    const { isMain } = await adminAccess(me)
    const { rows: [row] } = await query(`${MEETING_SELECT} WHERE m.id = $1`, [meetingId])
    return { meeting: shape(row, me, isMain) }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

const answer = (res, out, ok = 200) => (out.error ? res.status(out.status).json({ error: out.error, clashes: out.clashes }) : res.status(ok).json(out))

// POST /api/admin/meetings — book a meeting.
router.post('/', ...admin, async (req, res) => {
  try { return answer(res, await saveMeeting(req.auth.sub, req.body), 201) } catch (error) {
    console.error('admin meeting create failed:', error)
    return res.status(500).json({ error: 'Could not book the meeting.' })
  }
})

async function mayEdit(id, me) {
  const { rows: [m] } = await query('SELECT created_by FROM admin_meetings WHERE id = $1', [id])
  if (!m) return { error: 'That meeting is gone.', status: 404 }
  if (m.created_by !== me && !(await adminAccess(me)).isMain) return { error: 'Only the admin who booked it, or the main admin, can change it.', status: 403 }
  return {}
}

// The chat with whoever booked a call (server/bookingMessages.js), for the
// admin they booked or the main admin. GET /:id/messages → { messages, draft,
// fill, link }; POST { subject, body, link, saveDraft } emails them.
async function bookingFor(req, res) {
  const id = String(req.params.id)
  const ok = await mayEdit(id, req.auth.sub)
  if (ok.error) { res.status(ok.status).json({ error: ok.error }); return null }
  const b = await loadBooking('meeting', id)
  if (!b) { res.status(404).json({ error: 'Nobody booked this meeting on a booking page.' }); return null }
  return b
}
async function chatOf(b, me) {
  const { rows: [u] } = await query('SELECT name, booking_draft FROM users WHERE id = $1', [me])
  return {
    messages: await listMessages(b.id), draft: u?.booking_draft || DEFAULT_DRAFT, link: b.link || '',
    fill: { name: b.guestName.split(' ')[0], when: whenText(b.startsAt, b.endsAt, b.language || 'en', b.timeZone), me: u?.name || 'VolunTrack' },
  }
}
router.get('/:id/messages', ...admin, async (req, res) => {
  try {
    const b = await bookingFor(req, res)
    return b ? res.json(await chatOf(b, req.auth.sub)) : undefined
  } catch (error) {
    console.error('booking messages read failed:', error)
    return res.status(500).json({ error: 'Could not load the messages.' })
  }
})
router.post('/:id/messages', messageLimiter, ...admin, async (req, res) => {
  const m = readMessage(req.body)
  if (m.error) return res.status(400).json({ error: m.error })
  try {
    const me = req.auth.sub
    const b = await bookingFor(req, res)
    if (!b) return undefined
    if (b.status !== 'booked') return res.status(409).json({ error: 'That call was cancelled.' })
    const { fill } = await chatOf(b, me)
    const full = { subject: fillDraft(m.subject, fill).slice(0, 300), body: fillDraft(m.body, fill) }
    const newLink = m.link !== (b.link || '')
    if (newLink) await query('UPDATE admin_meetings SET link = $2, updated_at = now() WHERE id = $1', [b.meetingId, m.link || null])
    const now = { ...b, link: m.link || null, adminName: fill.me }
    const messageId = await addMessage(b.id, { senderId: me, ...full })
    if (!messageId) return res.status(409).json({ error: 'This chat is full.' })
    try {
      const sent = await sendMessageEmail(now, full)
      if (sent && sent.sent === false) throw new Error(sent.error || 'not sent')
    } catch (error) {
      await query('DELETE FROM admin_booking_messages WHERE id = $1', [messageId])
      console.error('booking message email failed:', error.message)
      return res.status(502).json({ error: 'The email didn’t go out. Try again.' })
    }
    if (newLink && m.link) emailGuest('link', now, { invitedOnly: true })
    if (req.body?.saveDraft === true) await query('UPDATE users SET booking_draft = $2 WHERE id = $1', [me, JSON.stringify({ subject: m.subject, body: m.body })])
    return res.status(201).json(await chatOf(now, me))
  } catch (error) {
    console.error('booking message failed:', error)
    return res.status(500).json({ error: 'Could not send the message.' })
  }
})

// POST /api/admin/meetings/:id/account { plan: 'school' | 'club' } — they said
// yes on the call: makes their account (server/bookingAccount.js), or sends a
// new link while no password is chosen. Needs the Schools area too.
router.post('/:id/account', messageLimiter, ...admin, async (req, res) => {
  try {
    const me = req.auth.sub
    const { isMain, permissions } = await adminAccess(me)
    if (!isMain && !permissions.includes('schools')) return res.status(403).json({ error: 'You need the Schools area to make an account.' })
    const b = await bookingFor(req, res)
    if (!b) return undefined
    const out = await makeBookingAccount(b, { adminId: me, plan: req.body?.plan })
    if (out.error) return res.status(out.status).json({ error: out.error })
    const { rows: [row] } = await query(`${MEETING_SELECT} WHERE m.id = $1`, [b.meetingId])
    return res.status(201).json({ emailSent: out.emailSent, booking: row?.booking || null })
  } catch (error) {
    console.error('booking account failed:', error)
    return res.status(500).json({ error: 'Could not make the account.' })
  }
})

// PUT /api/admin/meetings/:id — move or change it (who booked it, or the main admin).
router.put('/:id', ...admin, async (req, res) => {
  const id = String(req.params.id)
  try {
    const ok = await mayEdit(id, req.auth.sub)
    if (ok.error) return res.status(ok.status).json({ error: ok.error })
    return answer(res, await saveMeeting(req.auth.sub, req.body, id))
  } catch (error) {
    console.error('admin meeting update failed:', error)
    return res.status(500).json({ error: 'Could not save the meeting.' })
  }
})

// DELETE /api/admin/meetings/:id — cancel it (who booked it, or the main admin).
router.delete('/:id', ...admin, async (req, res) => {
  const id = String(req.params.id)
  try {
    const ok = await mayEdit(id, req.auth.sub)
    if (ok.error) return res.status(ok.status).json({ error: ok.error })
    const gone = await loadForEmail(id)
    const booking = await loadBooking('meeting', id)
    if (booking) await query(`UPDATE admin_bookings SET status = 'cancelled' WHERE id = $1`, [booking.id])
    await query('DELETE FROM admin_meetings WHERE id = $1', [id])
    if (gone) notifyMeeting('cancelled', gone, gone.attendees.map((a) => a.id), req.auth.sub)
    if (booking && new Date(booking.startsAt) > new Date()) emailGuest('cancelled', booking)
    return res.status(204).end()
  } catch (error) {
    console.error('admin meeting delete failed:', error)
    return res.status(500).json({ error: 'Could not cancel the meeting.' })
  }
})

export default router
