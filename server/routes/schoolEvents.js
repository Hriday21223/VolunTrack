import express from 'express'
import bcrypt from '../bcrypt.js'
import rateLimit from '../limiter.js'
import { query, hasDatabase, getPool } from '../db.js'
import { requireAuth } from '../auth.js'
import { uid } from '../ids.js'
import { readEvent, EVENT_AUDIENCES } from '../schoolEvents.js'
import { verifyTurnstile } from '../turnstile.js'
import { forLog } from '../email.js'
import { requestAppLang, emailLang } from '../emailStrings.js'
import {
  readRegistration, newTicket, newPin, ticketHash, pinHash, ticketFromScan, TICKET_RE,
  sendRegistrationEmail, pruneEventRegistrations, checkInWithPin, markCheckedIn, ROLES, joinWindow,
  sendWaitlistEmail, promoteWaitlist, ticketQrPng, sendCancelledEmail, sendEventCancelledEmails,
} from '../eventRegistrations.js'

// Events for schools and organizations (#995), at /api/events. The admin
// manages them (Admin → Events and Org events, area 'events'); the public route
// answers with the next published event that hasn't ended, or none. Each event
// is for schools or for organizations (#1189).

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const shape = (r) => ({
  id: r.id,
  title: r.title,
  startsAt: r.starts_at,
  timeZone: r.time_zone,
  durationMinutes: r.duration_minutes,
  mode: r.mode,
  audience: r.audience || 'schools',
  place: r.place,
  agenda: r.agenda,
  offerCode: r.offer_code,
  offerText: r.offer_text,
  rsvpUrl: r.rsvp_url,
  signupInApp: r.signup_in_app,
  capacity: r.capacity,
  joinUrl: r.join_url,
  published: r.published,
  updatedAt: r.updated_at,
})

// What anyone may see. The event code is the reward for attending, so it is
// never sent publicly: it's read out during the session. The page only learns
// that there is one.
// The meeting link goes only to people who signed up (by email).
const publicShape = (r) => {
  const { offerCode, joinUrl, ...rest } = shape(r)
  // Spots left (#1081) when the query counted them (confirmed_count).
  const spotsLeft = r.capacity != null && r.confirmed_count != null ? Math.max(0, r.capacity - r.confirmed_count) : null
  return { ...rest, hasOfferCode: Boolean(offerCode), roles: r.signup_in_app ? ROLES : undefined, spotsLeft, full: spotsLeft === 0 }
}
const CONFIRMED_COUNT_SQL = `(SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = school_events.id AND r.status = 'confirmed') AS confirmed_count`

// GET /api/events/upcoming[?for=orgs] — public. The next published event
// still to come (or under way) for schools, or for organizations, or { event: null }.
router.get('/upcoming', limiter, async (req, res) => {
  if (!hasDatabase()) return res.json({ event: null })
  const audience = EVENT_AUDIENCES.includes(req.query.for) ? req.query.for : 'schools'
  try {
    const { rows } = await query(
      `SELECT *, ${CONFIRMED_COUNT_SQL} FROM school_events
        WHERE published AND audience = $1 AND starts_at + make_interval(mins => duration_minutes) > now()
        ORDER BY starts_at LIMIT 1`, [audience],
    )
    res.set('Cache-Control', 'public, max-age=60')
    return res.json({ event: rows[0] ? publicShape(rows[0]) : null })
  } catch (error) {
    console.error('upcoming event failed:', error.message)
    return res.json({ event: null })
  }
})

// GET /api/events/one/:id — public. One published event, for a link to it
// (/events?id=…), including one that has ended (the page then says so).
router.get('/one/:id', limiter, async (req, res) => {
  if (!/^sev_[A-Za-z0-9_]{4,60}$/.test(req.params.id)) return res.status(404).json({ error: 'Event not found.' })
  if (!hasDatabase()) return res.status(404).json({ error: 'Event not found.' })
  try {
    const { rows } = await query(`SELECT *, ${CONFIRMED_COUNT_SQL} FROM school_events WHERE id = $1 AND published`, [req.params.id])
    if (!rows[0]) return res.status(404).json({ error: 'Event not found.' })
    res.set('Cache-Control', 'public, max-age=60')
    return res.json({ event: publicShape(rows[0]) })
  } catch (error) {
    console.error('get event failed:', error.message)
    return res.status(500).json({ error: 'Could not load the event.' })
  }
})

// Admin: list, add, change, remove.
router.get('/admin', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    const { rows } = await query(`
      SELECT e.*,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS signed_up,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.status = 'waitlisted') AS waitlisted,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.checked_in_at IS NOT NULL) AS checked_in
        FROM school_events e ORDER BY e.starts_at DESC LIMIT 100`)
    return res.json({ events: rows.map((r) => ({ ...shape(r), signedUp: r.signed_up, waitlisted: r.waitlisted, checkedIn: r.checked_in })) })
  } catch (error) {
    console.error('list events failed:', error)
    return res.status(500).json({ error: 'Could not load events.' })
  }
})

// GET /api/events/admin/:id — one event with its counts, for the check-in page (#1076).
router.get('/admin/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT e.*,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.status = 'confirmed') AS signed_up,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.status = 'waitlisted') AS waitlisted,
             (SELECT count(*)::int FROM school_event_registrations r WHERE r.event_id = e.id AND r.checked_in_at IS NOT NULL) AS checked_in
        FROM school_events e WHERE e.id = $1`, [req.params.id])
    if (!rows[0]) return res.status(404).json({ error: 'Event not found.' })
    return res.json({ event: { ...shape(rows[0]), signedUp: rows[0].signed_up, waitlisted: rows[0].waitlisted, checkedIn: rows[0].checked_in } })
  } catch (error) {
    console.error('get event failed:', error)
    return res.status(500).json({ error: 'Could not load the event.' })
  }
})

router.post('/admin', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { event: e, error } = readEvent(req.body)
  if (error) return res.status(400).json({ error })
  try {
    const { rows } = await query(
      `INSERT INTO school_events (id, title, starts_at, time_zone, duration_minutes, mode, place, agenda, offer_code, offer_text, rsvp_url, published, created_by, signup_in_app, join_url, capacity, audience)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [uid('sev'), e.title, e.startsAt, e.timeZone, e.durationMinutes, e.mode, e.place, e.agenda, e.offerCode, e.offerText, e.rsvpUrl, e.published, req.auth.sub, e.signupInApp, e.joinUrl, e.capacity, e.audience],
    )
    return res.status(201).json({ event: shape(rows[0]) })
  } catch (error) {
    console.error('add event failed:', error)
    return res.status(500).json({ error: 'Could not save the event.' })
  }
})

router.patch('/admin/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { event: e, error } = readEvent(req.body)
  if (error) return res.status(400).json({ error })
  try {
    const { rows } = await query(
      `UPDATE school_events SET title=$2, starts_at=$3, time_zone=$4, duration_minutes=$5, mode=$6, place=$7, agenda=$8,
              offer_code=$9, offer_text=$10, rsvp_url=$11, published=$12, signup_in_app=$13, join_url=$14, capacity=$15, audience=$16, updated_at=now()
        WHERE id=$1 RETURNING *`,
      [req.params.id, e.title, e.startsAt, e.timeZone, e.durationMinutes, e.mode, e.place, e.agenda, e.offerCode, e.offerText, e.rsvpUrl, e.published, e.signupInApp, e.joinUrl, e.capacity, e.audience],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Event not found.' })
    // More spots (or no limit any more): the waitlist moves up (#1081).
    promoteWaitlist(rows[0].id).catch((err) => console.error('waitlist after edit failed:', err.message))
    return res.json({ event: shape(rows[0]) })
  } catch (error) {
    console.error('update event failed:', error)
    return res.status(500).json({ error: 'Could not save the event.' })
  }
})

// DELETE /api/events/admin/:id { notify?, note? } — removes the event. With
// notify (#1085), everyone signed up or waiting is emailed that it's
// cancelled first (only while it hasn't ended), with the admin's note.
router.delete('/admin/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const notify = req.body?.notify === true
  const note = String(req.body?.note || '').trim().slice(0, 1000)
  try {
    const { rows: evs } = await query('SELECT * FROM school_events WHERE id = $1', [req.params.id])
    const ev = evs[0]
    if (!ev) return res.status(404).json({ error: 'Event not found.' })
    let people = []
    if (notify && new Date(ev.starts_at).getTime() + ev.duration_minutes * 60000 > Date.now()) {
      const { rows } = await query('SELECT name, email, language FROM school_event_registrations WHERE event_id = $1', [ev.id])
      people = rows
    }
    await query('DELETE FROM school_events WHERE id = $1', [ev.id])
    if (people.length) sendEventCancelledEmails({ ev, people, note })
    return res.json({ ok: true, emailed: people.length })
  } catch (error) {
    console.error('delete event failed:', error)
    return res.status(500).json({ error: 'Could not remove the event.' })
  }
})

// ── Sign-up and check-in in VolunTrack (#1071) ─────────────────────────────

// Public sign-ups: per address, like the other public forms.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-ups from here. Please try again later.' },
})

// The same answer whether or not this email signed up already, so the form
// can't be used to learn who is coming. Signing up again sends nothing new:
// the first ticket and PIN still work, and nobody can replace someone else's.
const SIGNED_UP = { ok: true, message: 'You’re signed up. Check your email for your ticket and check-in PIN.' }

// POST /api/events/one/:id/register — public, CAPTCHA. { name, email, organization?, role? }
router.post('/one/:id/register', registerLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const { registration: g, error } = readRegistration(req.body)
  if (error) return res.status(400).json({ error })
  try {
    const { rows } = await query(
      `SELECT * FROM school_events WHERE id = $1 AND published AND signup_in_app
          AND starts_at + make_interval(mins => duration_minutes) > now()`,
      [req.params.id],
    )
    const ev = rows[0]
    if (!ev) return res.status(404).json({ error: 'Sign-up for this event is closed.' })
    pruneEventRegistrations().catch((e) => console.error('prune event sign-ups failed:', e.message))

    const id = uid('ser')
    const ticket = newTicket()
    const pin = newPin()
    const lang = requestAppLang(req) // the app's language, kept for their emails (#1851)
    // A spot, or the waitlist when the event is full (#1081). The event row is
    // locked so two people can't take the last spot at once.
    const client = await getPool().connect()
    let status = 'confirmed'
    let position = 0
    let inserted = 0
    try {
      await client.query('BEGIN')
      await client.query('SELECT id FROM school_events WHERE id = $1 FOR UPDATE', [ev.id])
      if (ev.capacity != null) {
        const { rows: c } = await client.query(`SELECT count(*)::int AS n FROM school_event_registrations WHERE event_id = $1 AND status = 'confirmed'`, [ev.id])
        if (c[0].n >= ev.capacity) status = 'waitlisted'
      }
      const ins = await client.query(
        `INSERT INTO school_event_registrations (id, event_id, name, email, organization, role, ticket_hash, pin_hash, status, language)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (event_id, email) DO NOTHING`,
        [id, ev.id, g.name, g.email, g.organization, g.role, ticketHash(ticket), pinHash(id, pin), status, lang],
      )
      inserted = ins.rowCount
      if (inserted && status === 'waitlisted') {
        const { rows: w } = await client.query(`SELECT count(*)::int AS n FROM school_event_registrations WHERE event_id = $1 AND status = 'waitlisted'`, [ev.id])
        position = w[0].n
      }
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      client.release()
    }
    if (inserted === 0) return res.json(SIGNED_UP)
    if (g.email.endsWith('@test.com')) {
      console.log(`[dev] event ${status} for ${forLog(g.email)}: ticket link /events/ticket?t=${forLog(ticket)} (PIN not logged)`)
    } else if (status === 'waitlisted') {
      sendWaitlistEmail({ to: g.email, ev, name: g.name, ticket, position, lang })
        .catch((e) => console.error('waitlist email failed:', e.message))
    } else {
      sendRegistrationEmail({ to: g.email, ev, name: g.name, ticket, pin, lang })
        .catch((e) => console.error('event ticket email failed:', e.message))
    }
    if (status === 'waitlisted') {
      return res.status(201).json({ ok: true, waitlisted: true, message: 'The event is full, so you’re on the waitlist. We’ll email you if a spot opens.' })
    }
    return res.status(201).json(SIGNED_UP)
  } catch (err) {
    console.error('event sign-up failed:', err)
    return res.status(500).json({ error: 'Could not sign you up. Please try again.' })
  }
})

// GET /api/events/ticket/:ticket — public. The ticket page: event details,
// the first name, and whether they're checked in. The ticket is the credential.
router.get('/ticket/:ticket', limiter, requireDb, async (req, res) => {
  if (!TICKET_RE.test(req.params.ticket)) return res.status(404).json({ error: 'Ticket not found.' })
  try {
    const { rows } = await query(
      `SELECT r.name, r.checked_in_at, r.status AS reg_status, e.* FROM school_event_registrations r JOIN school_events e ON e.id = r.event_id
        WHERE r.ticket_hash = $1`,
      [ticketHash(req.params.ticket)],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Ticket not found.' })
    res.set('Cache-Control', 'no-store')
    const r = rows[0]
    // Online: the meeting link only while the join window is open; before
    // that the page counts down to opensAt.
    const win = r.mode === 'online' ? joinWindow(r) : null
    // On the waitlist (#1081): their place in it, and no join window yet.
    let waitlistPosition = null
    if (r.reg_status === 'waitlisted') {
      // All in SQL: a JS Date would drop created_at's microseconds.
      const { rows: w } = await query(
        `SELECT count(*)::int AS n
           FROM school_event_registrations me
           JOIN school_event_registrations w ON w.event_id = me.event_id AND w.status = 'waitlisted' AND (w.created_at, w.id) <= (me.created_at, me.id)
          WHERE me.ticket_hash = $1`,
        [ticketHash(req.params.ticket)],
      )
      waitlistPosition = w[0].n
    }
    return res.json({
      firstName: String(r.name).split(' ')[0],
      status: r.reg_status,
      waitlistPosition,
      checkedInAt: r.checked_in_at,
      serverNow: new Date().toISOString(),
      join: win && r.reg_status === 'confirmed' ? { opensAt: win.opensAt, closesAt: win.closesAt, state: win.state } : undefined,
      event: publicShape(r),
    })
  } catch (err) {
    console.error('ticket failed:', err.message)
    return res.status(500).json({ error: 'Could not load the ticket.' })
  }
})

// GET /api/events/ticket/:ticket/qr.png — the QR picture shown inside the
// ticket email (#1083). Only for a confirmed, in-person ticket; the ticket in
// the address is the same secret as the ticket link.
const qrLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false })
router.get('/ticket/:ticket/qr.png', qrLimiter, requireDb, async (req, res) => {
  if (!TICKET_RE.test(req.params.ticket)) return res.status(404).end()
  try {
    const { rows } = await query(
      `SELECT 1 FROM school_event_registrations r JOIN school_events e ON e.id = r.event_id
        WHERE r.ticket_hash = $1 AND r.status = 'confirmed' AND e.mode = 'in_person'`,
      [ticketHash(req.params.ticket)],
    )
    if (!rows[0]) return res.status(404).end()
    res.set('Content-Type', 'image/png')
    res.set('Cache-Control', 'private, max-age=86400')
    res.set('Cross-Origin-Resource-Policy', 'cross-origin')
    return res.send(await ticketQrPng(req.params.ticket))
  } catch (err) {
    console.error('ticket QR failed:', err.message)
    return res.status(500).end()
  }
})

// POST /api/events/ticket/:ticket/join — online events (#1073). Inside the
// join window, answers with the meeting link and records them as joined
// (attendance on the admin's check-in list). Outside it, 409 with the window.
router.post('/ticket/:ticket/join', limiter, requireDb, async (req, res) => {
  if (!TICKET_RE.test(req.params.ticket)) return res.status(404).json({ error: 'Ticket not found.' })
  try {
    const { rows } = await query(
      `SELECT r.id AS reg_id, r.status AS reg_status, e.* FROM school_event_registrations r JOIN school_events e ON e.id = r.event_id WHERE r.ticket_hash = $1`,
      [ticketHash(req.params.ticket)],
    )
    const r = rows[0]
    if (!r) return res.status(404).json({ error: 'Ticket not found.' })
    if (r.mode !== 'online' || !r.join_url) return res.status(400).json({ error: 'This event isn’t online.' })
    if (r.reg_status !== 'confirmed') return res.status(409).json({ error: 'You’re on the waitlist, not in a spot yet.' })
    const win = joinWindow(r)
    if (win.state !== 'open') {
      return res.status(409).json({ error: win.state === 'early' ? 'It isn’t time to join yet.' : 'This session has ended.', join: { opensAt: win.opensAt, closesAt: win.closesAt, state: win.state } })
    }
    await markCheckedIn({ id: r.reg_id, adminId: null, how: 'join' })
    res.set('Cache-Control', 'no-store')
    return res.json({ joinUrl: r.join_url })
  } catch (err) {
    console.error('join failed:', err)
    return res.status(500).json({ error: 'Could not open the meeting link. Try again.' })
  }
})

// POST /api/events/ticket/:ticket/cancel — the person gives up their spot or
// leaves the waitlist (#1081). Their sign-up is deleted; a freed spot goes to
// the next person on the waitlist. Not once the event has ended.
router.post('/ticket/:ticket/cancel', limiter, requireDb, async (req, res) => {
  if (!TICKET_RE.test(req.params.ticket)) return res.status(404).json({ error: 'Ticket not found.' })
  try {
    const { rows } = await query(
      `DELETE FROM school_event_registrations r USING school_events e
        WHERE r.event_id = e.id AND r.ticket_hash = $1 AND r.checked_in_at IS NULL
          AND e.starts_at + make_interval(mins => e.duration_minutes) > now()
        RETURNING r.status, r.name, r.email, r.language AS reg_language, e.*`,
      [ticketHash(req.params.ticket)],
    )
    if (!rows[0]) return res.status(409).json({ error: 'This can’t be cancelled: it was cancelled already, you’re checked in, or the event is over.' })
    const gone = rows[0]
    if (gone.status === 'confirmed') promoteWaitlist(gone.id).catch((e) => console.error('waitlist after cancel failed:', e.message))
    // A "you've cancelled" email (#1085).
    if (gone.email.endsWith('@test.com')) console.log(`[dev] cancelled email for ${gone.email} not sent (test address)`)
    else sendCancelledEmail({ to: gone.email, ev: gone, name: gone.name, wasWaitlisted: gone.status === 'waitlisted', lang: emailLang(gone.reg_language) }).catch((e) => console.error('cancelled email failed:', e.message))
    return res.json({ ok: true })
  } catch (err) {
    console.error('cancel sign-up failed:', err)
    return res.status(500).json({ error: 'Could not cancel. Try again.' })
  }
})

// Admin check-in dashboard. Under /events/admin, so the Invites area.
const regShape = (r) => ({
  id: r.id, name: r.name, email: r.email, organization: r.organization, role: r.role,
  checkedInAt: r.checked_in_at, checkedInHow: r.checked_in_how, createdAt: r.created_at, status: r.status,
  pinLocked: Boolean(r.pin_locked_until && new Date(r.pin_locked_until) > new Date()),
})

router.get('/admin/:id/registrations', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT * FROM school_event_registrations WHERE event_id = $1 ORDER BY status = 'waitlisted', CASE WHEN status = 'waitlisted' THEN created_at END, lower(name)`,
      [req.params.id],
    )
    return res.json({ registrations: rows.map(regShape) })
  } catch (err) {
    console.error('list event sign-ups failed:', err)
    return res.status(500).json({ error: 'Could not load sign-ups.' })
  }
})

// Scans come fast at a busy door, so this limiter is roomier.
const doorLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many check-ins at once. Wait a moment.' } })

// POST /api/events/admin/:id/checkin/scan { code } — what the camera read.
router.post('/admin/:id/checkin/scan', doorLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const ticket = ticketFromScan(req.body?.code)
  if (!ticket) return res.status(400).json({ error: 'That isn’t a VolunTrack event ticket.' })
  try {
    const { rows } = await query(
      'SELECT id, event_id, name, status FROM school_event_registrations WHERE ticket_hash = $1',
      [ticketHash(ticket)],
    )
    if (!rows[0]) return res.status(404).json({ error: 'That ticket isn’t signed up for anything.' })
    if (rows[0].event_id !== req.params.id) return res.status(409).json({ error: 'That ticket is for a different event.' })
    if (rows[0].status === 'waitlisted') return res.status(409).json({ error: `${rows[0].name} is on the waitlist, not in a spot yet.` })
    const out = await markCheckedIn({ id: rows[0].id, adminId: req.auth.sub, how: 'qr' })
    return res.json({ registration: out.registration })
  } catch (err) {
    console.error('scan check-in failed:', err)
    return res.status(500).json({ error: 'Could not check them in.' })
  }
})

// POST /api/events/admin/:id/checkin/pin { registrationId, pin } — found by
// name; the person reads out the PIN from their email.
router.post('/admin/:id/checkin/pin', doorLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const out = await checkInWithPin({ eventId: req.params.id, registrationId: String(req.body?.registrationId || ''), pin: String(req.body?.pin || '').trim(), adminId: req.auth.sub })
    if (out.error) return res.status(out.status).json({ error: out.error })
    return res.json({ registration: out.registration })
  } catch (err) {
    console.error('PIN check-in failed:', err)
    return res.status(500).json({ error: 'Could not check them in.' })
  }
})

// POST /api/events/admin/:id/registrations/:rid/resend — someone lost their
// email: a new ticket and PIN go to the address they signed up with (never
// anywhere else), and the old ones stop working.
router.post('/admin/:id/registrations/:rid/resend', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const ticket = newTicket()
    const pin = newPin()
    const { rows } = await query(
      `UPDATE school_event_registrations SET ticket_hash = $3, pin_hash = $4, pin_fails = 0, pin_locked_until = NULL
        WHERE id = $1 AND event_id = $2 AND status = 'confirmed' RETURNING name, email, language`,
      [req.params.rid, req.params.id, ticketHash(ticket), pinHash(req.params.rid, pin)],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Not found.' })
    const { rows: evs } = await query('SELECT * FROM school_events WHERE id = $1', [req.params.id])
    if (rows[0].email.endsWith('@test.com')) {
      console.log(`[dev] event ticket re-sent for ${rows[0].email}: /events/ticket?t=${ticket} (PIN not logged)`)
    } else {
      await sendRegistrationEmail({ to: rows[0].email, ev: evs[0], name: rows[0].name, ticket, pin, lang: emailLang(rows[0].language) })
    }
    return res.json({ ok: true })
  } catch (err) {
    console.error('resend ticket failed:', err)
    return res.status(500).json({ error: 'Could not send it again.' })
  }
})

// POST /api/events/admin/:id/checkin/undo { registrationId, pin } — needs the
// admin's own unlock PIN (Settings), so a mis-tap at the door can't undo a
// check-in (#1078). Five wrong PINs in 15 minutes lock Undo for that admin.
const undoFails = new Map() // admin id → { n, since }
const UNDO_MAX_FAILS = 5
const UNDO_WINDOW_MS = 15 * 60 * 1000

router.post('/admin/:id/checkin/undo', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const pin = String(req.body?.pin || '')
  const me = req.auth.sub
  const f = undoFails.get(me)
  if (f && Date.now() - f.since < UNDO_WINDOW_MS && f.n >= UNDO_MAX_FAILS) {
    return res.status(423).json({ error: 'Too many wrong PINs. Undo is locked for 15 minutes.' })
  }
  try {
    const { rows: me1 } = await query('SELECT unlock_pin_hash FROM users WHERE id = $1', [me])
    const hash = me1[0]?.unlock_pin_hash
    if (!hash) return res.status(400).json({ error: 'Set an unlock PIN in Settings first. Undo asks for it.', needsPinSetup: true })
    if (!/^[0-9]{4,8}$/.test(pin) || !(await bcrypt.compare(pin, hash))) {
      const cur = f && Date.now() - f.since < UNDO_WINDOW_MS ? f : { n: 0, since: Date.now() }
      cur.n += 1
      undoFails.set(me, cur)
      const left = UNDO_MAX_FAILS - cur.n
      return res.status(left > 0 ? 400 : 423).json({ error: left > 0 ? `Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong PINs. Undo is locked for 15 minutes.' })
    }
    undoFails.delete(me)
    const { rowCount } = await query(
      `UPDATE school_event_registrations SET checked_in_at = NULL, checked_in_by = NULL, checked_in_how = NULL
        WHERE id = $1 AND event_id = $2`,
      [String(req.body?.registrationId || ''), req.params.id],
    )
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    return res.json({ ok: true })
  } catch (err) {
    console.error('undo check-in failed:', err)
    return res.status(500).json({ error: 'Could not undo that.' })
  }
})

export default router
