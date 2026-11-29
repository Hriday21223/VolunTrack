import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto'
import QRCode from 'qrcode'
import validator from 'validator'
import { query } from './db.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { escapeHtml } from './html.js'

// Sign-up and check-in for our own events for schools (#1071), instead of an
// outside RSVP site. Signing up emails a ticket (a QR code, also on the
// ticket page) and, separately, a 6-digit PIN. At the door the admin scans
// the QR, or finds the person by name and types the PIN they read out: the
// QR code doesn't carry the PIN, so a name alone checks nobody in.

export const ROLES = ['Teacher or adviser', 'Counselor', 'Administrator', 'District staff', 'Nonprofit or organization', 'Parent', 'Other']
export const PIN_TRIES = 5
const PIN_LOCK_MINUTES = 15
export const KEEP_DAYS = 90
// Online events (#1073): the join page shows the meeting link from this many
// minutes before the start until this many after the end.
export const JOIN_OPENS_MINUTES = 10
export const JOIN_CLOSES_AFTER_END_MINUTES = 30

// { opensAt, closesAt, state: 'early' | 'open' | 'over' } for an event row.
export function joinWindow(ev, now = new Date()) {
  const start = new Date(ev.starts_at).getTime()
  const opensAt = new Date(start - JOIN_OPENS_MINUTES * 60_000)
  const closesAt = new Date(start + (Number(ev.duration_minutes) + JOIN_CLOSES_AFTER_END_MINUTES) * 60_000)
  const t = now.getTime()
  return { opensAt, closesAt, state: t < opensAt.getTime() ? 'early' : t > closesAt.getTime() ? 'over' : 'open' }
}

const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex')
export const ticketHash = (ticket) => sha256(`ticket:${ticket}`)
export const pinHash = (registrationId, pin) => sha256(`pin:${registrationId}:${pin}`)

export function newTicket() {
  return randomBytes(16).toString('hex')
}
export function newPin() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}
export const TICKET_RE = /^[a-f0-9]{32}$/

export function pinMatches(registrationId, pin, storedHash) {
  if (!/^\d{6}$/.test(String(pin || ''))) return false
  const a = Buffer.from(pinHash(registrationId, pin))
  const b = Buffer.from(String(storedHash || ''))
  return a.length === b.length && timingSafeEqual(a, b)
}

// The ticket out of whatever the camera read: our ticket link
// (<site>/events/ticket?t=…) or the bare ticket.
export function ticketFromScan(text) {
  const raw = String(text || '').trim()
  if (TICKET_RE.test(raw)) return raw
  try {
    const t = new URL(raw).searchParams.get('t')
    if (t && TICKET_RE.test(t)) return t
  } catch { /* not a link */ }
  return null
}

export function readRegistration(body = {}) {
  const str = (v) => (typeof v === 'string' ? v.trim() : '')
  const name = str(body.name).replace(/\s+/g, ' ')
  const email = str(body.email).toLowerCase()
  const organization = str(body.organization).replace(/\s+/g, ' ')
  const role = str(body.role)
  if (name.length < 2 || name.length > 100) return { error: 'Enter your name.' }
  if (!validator.isEmail(email) || email.length > 254) return { error: 'Enter a valid email address.' }
  if (organization.length > 150) return { error: 'The school or organization name is too long.' }
  if (role && !ROLES.includes(role)) return { error: 'Pick your role from the list.' }
  return { registration: { name, email, organization: organization || null, role: role || null } }
}

export function siteUrl() {
  return (process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/$/, '')
}

export function ticketLink(ticket) {
  return `${siteUrl()}/events/ticket?t=${ticket}`
}

function whenText(ev) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: ev.time_zone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    }).format(new Date(ev.starts_at))
  } catch {
    return new Date(ev.starts_at).toUTCString()
  }
}

// The confirmation. In person: ticket link + QR picture, and the PIN on its
// own line. Online (#1073): only the personal join page, which counts down
// and shows the meeting link when it's time; the meeting link itself is
// never emailed.
export function registrationEmail({ ev, name, ticket, pin }) {
  const link = ticketLink(ticket)
  const online = ev.mode === 'online'
  const first = escapeHtml(String(name).split(' ')[0])
  const button = (label) => `<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#3f8344;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a></p>`
  const html = online
    ? `<p>Hi ${first},</p>
<p>You’re signed up for <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} (online).</p>
<p>Here is your own join page. It counts down to the start, and the button to join appears ${JOIN_OPENS_MINUTES} minutes before.</p>
${button('Open my join page')}
<p>Keep this email: the link is just for you.</p>
<p>Can’t make it? Just reply to this email.</p>
${emailFooterHtml('en')}`
    : `<p>Hi ${first},</p>
<p>You’re signed up for <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} at ${escapeHtml(ev.place || '')}.</p>
<p><strong>Your ticket:</strong> show the QR code (attached, and on your <a href="${escapeHtml(link)}">ticket page</a>) when you arrive.</p>
<p><strong>Your check-in PIN: <span style="font-family:monospace;font-size:18px;letter-spacing:2px">${pin}</span></strong><br>If you can’t show the QR code, tell us your name and this PIN. Keep it to yourself.</p>
<p>Can’t make it? Just reply to this email.</p>
${emailFooterHtml('en')}`
  return { subject: online ? `Your join link: ${ev.title}` : `Your ticket: ${ev.title}`, html, link }
}

export async function sendRegistrationEmail({ to, ev, name, ticket, pin }) {
  const { subject, html, link } = registrationEmail({ ev, name, ticket, pin })
  if (ev.mode === 'online') return sendEmail({ to, subject, html, priority: 'high' })
  const png = await QRCode.toBuffer(link, { width: 480, margin: 2 })
  return sendEmail({ to, subject, html, priority: 'high', attachments: [{ name: 'ticket-qr.png', content: png }] })
}

// Sign-ups are kept KEEP_DAYS after their event, then deleted. Run on each
// sign-up, since there's no job runner; cheap with the event index.
export async function pruneEventRegistrations() {
  await query(
    `DELETE FROM school_event_registrations r USING school_events e
      WHERE r.event_id = e.id AND e.starts_at < now() - make_interval(days => $1)`,
    [KEEP_DAYS],
  )
}

// PIN check with a lock: PIN_TRIES wrong answers lock that sign-up for
// PIN_LOCK_MINUTES. The try is counted before the check, in one UPDATE, so
// fast parallel guesses can't get more tries than that.
export async function checkInWithPin({ eventId, registrationId, pin, adminId }) {
  const { rows } = await query(
    `UPDATE school_event_registrations
        SET pin_fails = CASE WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= now() THEN 1 ELSE pin_fails + 1 END,
            pin_locked_until = CASE WHEN pin_locked_until IS NOT NULL AND pin_locked_until <= now() THEN NULL ELSE pin_locked_until END
      WHERE id = $1 AND event_id = $2 AND (pin_locked_until IS NULL OR pin_locked_until <= now())
      RETURNING id, name, pin_hash, pin_fails, checked_in_at`,
    [registrationId, eventId],
  )
  if (!rows[0]) {
    const { rows: exists } = await query('SELECT pin_locked_until FROM school_event_registrations WHERE id = $1 AND event_id = $2', [registrationId, eventId])
    if (!exists[0]) return { status: 404, error: 'That sign-up isn’t on this event.' }
    return { status: 423, error: `Too many wrong PINs. Try again after ${PIN_LOCK_MINUTES} minutes, or scan their QR code.` }
  }
  const r = rows[0]
  if (!pinMatches(r.id, pin, r.pin_hash)) {
    if (r.pin_fails >= PIN_TRIES) {
      await query(`UPDATE school_event_registrations SET pin_locked_until = now() + make_interval(mins => $2) WHERE id = $1`, [r.id, PIN_LOCK_MINUTES])
      return { status: 423, error: `Too many wrong PINs. Try again after ${PIN_LOCK_MINUTES} minutes, or scan their QR code.` }
    }
    return { status: 400, error: `That PIN isn’t right. ${PIN_TRIES - r.pin_fails} ${PIN_TRIES - r.pin_fails === 1 ? 'try' : 'tries'} left.` }
  }
  return markCheckedIn({ id: r.id, adminId, how: 'pin' })
}

export async function markCheckedIn({ id, adminId, how }) {
  // `already` is the earlier check-in time when they were in already, so the
  // door can say "already checked in at 4:05".
  const { rows } = await query(
    `WITH prev AS (SELECT checked_in_at FROM school_event_registrations WHERE id = $1)
     UPDATE school_event_registrations
        SET checked_in_at = COALESCE(checked_in_at, now()),
            checked_in_by = CASE WHEN checked_in_at IS NULL THEN $2 ELSE checked_in_by END,
            checked_in_how = CASE WHEN checked_in_at IS NULL THEN $3 ELSE checked_in_how END,
            pin_fails = 0, pin_locked_until = NULL
      WHERE id = $1
      RETURNING id, name, organization, checked_in_at, checked_in_how, (SELECT checked_in_at FROM prev) AS already`,
    [id, adminId, how],
  )
  return { status: 200, registration: rows[0] }
}
