import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto'
import QRCode from 'qrcode'
import validator from 'validator'
import { query, getPool } from './db.js'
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

// The ticket's QR code as a picture on our own address (#1083), so it shows
// inside the email: Gmail and Outlook block pictures built into the email.
export function ticketQrUrl(ticket) {
  return `${siteUrl()}/api/events/ticket/${ticket}/qr.png`
}

export async function ticketQrPng(ticket) {
  return QRCode.toBuffer(ticketLink(ticket), { width: 480, margin: 2 })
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

// Add to calendar (#1081): a Google Calendar link and an .ics file (Apple,
// Outlook). The calendar's place is the address, or the join page for an
// online event (never the meeting link itself).
const icsStamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')

export function calendarParts(ev, link) {
  const start = new Date(ev.starts_at)
  const end = new Date(start.getTime() + Number(ev.duration_minutes || 30) * 60000)
  const where = ev.mode === 'online' ? `Online: ${link}` : (ev.place || '')
  const details = `${ev.mode === 'online' ? 'Your join page' : 'Your ticket'}: ${link}`
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: ev.title, dates: `${icsStamp(start)}/${icsStamp(end)}`, details, location: where,
  })}`
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VolunTrack//Events//EN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${ev.id}-${icsStamp(start)}@voluntrack`, `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`, `SUMMARY:${icsText(ev.title)}`,
    `DESCRIPTION:${icsText(details)}`, `LOCATION:${icsText(where)}`, `URL:${link}`,
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(ev.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  return { google, ics }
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
  const { google } = calendarParts(ev, link)
  // Calendar, and cancel (the link opens the ticket page with a Cancel
  // button: nothing is cancelled by just opening it, so mail scanners can't).
  const extras = `<p><a href="${escapeHtml(google)}">Add to Google Calendar</a> · or open the attached <strong>event.ics</strong> for Apple Calendar or Outlook.</p>
<p>Can’t make it? <a href="${escapeHtml(`${link}&cancel=1`)}">Cancel my spot</a>, so someone on the waitlist can have it.</p>`
  const html = online
    ? `<p>Hi ${first},</p>
<p>You’re signed up for <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} (online).</p>
<p>Here is your own join page. It counts down to the start, and the button to join appears ${JOIN_OPENS_MINUTES} minutes before.</p>
${button('Open my join page')}
<p>Keep this email: the link is just for you.</p>
${extras}
${emailFooterHtml('en')}`
    : `<p>Hi ${first},</p>
<p>You’re signed up for <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} at ${escapeHtml(ev.place || '')}.</p>
<p><strong>Your ticket:</strong> show this QR code when you arrive.</p>
<p style="text-align:center;margin:16px 0"><a href="${escapeHtml(link)}"><img src="${escapeHtml(ticketQrUrl(ticket))}" width="220" height="220" alt="Your ticket QR code" style="display:inline-block;width:220px;height:220px;border:8px solid #ffffff;border-radius:8px;background:#ffffff"></a></p>
<p style="font-size:13px;color:#555">No picture? Your email app may be hiding images: open your <a href="${escapeHtml(link)}">ticket page</a>, or the attached <strong>ticket-qr.png</strong>.</p>
<p><strong>Your check-in PIN: <span style="font-family:monospace;font-size:18px;letter-spacing:2px">${pin}</span></strong><br>If you can’t show the QR code, tell us your name and this PIN. Keep it to yourself.</p>
${extras}
${emailFooterHtml('en')}`
  return { subject: online ? `Your join link: ${ev.title}` : `Your ticket: ${ev.title}`, html, link }
}

export async function sendRegistrationEmail({ to, ev, name, ticket, pin, fromWaitlist = false }) {
  const { subject, html: body, link } = registrationEmail({ ev, name, ticket, pin })
  // Off the waitlist (#1081): say so first.
  const html = fromWaitlist ? `<p><strong>Good news: a spot opened up and it’s yours.</strong></p>\n${body}` : body
  const ics = { name: 'event.ics', content: calendarParts(ev, link).ics }
  if (ev.mode === 'online') return sendEmail({ to, subject, html, priority: 'high', attachments: [ics] })
  const png = await ticketQrPng(ticket)
  return sendEmail({ to, subject, html, priority: 'high', attachments: [{ name: 'ticket-qr.png', content: png }, ics] })
}

// Waitlist (#1081): told their place and given their ticket link, which shows
// the place and lets them leave. No QR or PIN until they get a spot.
export function waitlistEmail({ ev, name, ticket, position }) {
  const link = ticketLink(ticket)
  const first = escapeHtml(String(name).split(' ')[0])
  const html = `<p>Hi ${first},</p>
<p><strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} is full, so you’re on the waitlist (number ${position}).</p>
<p>If a spot opens, we’ll email you right away with your ${ev.mode === 'online' ? 'join page' : 'ticket and check-in PIN'}.</p>
<p><a href="${escapeHtml(link)}">See your place on the waitlist</a>. You can leave it there too.</p>
${emailFooterHtml('en')}`
  return { subject: `You’re on the waitlist: ${ev.title}`, html }
}

export async function sendWaitlistEmail({ to, ev, name, ticket, position }) {
  const { subject, html } = waitlistEmail({ ev, name, ticket, position })
  return sendEmail({ to, subject, html, priority: 'high' })
}

// Moves people from the waitlist into free spots, earliest first, under a
// lock on the event so two cancellations can't hand out the same spot. Each
// gets a new ticket and PIN (the waitlist link stops working) by email.
export async function promoteWaitlist(eventId) {
  const client = await getPool().connect()
  const promoted = []
  let ev
  try {
    await client.query('BEGIN')
    const { rows: evs } = await client.query('SELECT * FROM school_events WHERE id = $1 FOR UPDATE', [eventId])
    ev = evs[0]
    if (!ev || new Date(ev.starts_at).getTime() + ev.duration_minutes * 60000 < Date.now()) { await client.query('ROLLBACK'); return [] }
    const { rows: c } = await client.query(`SELECT count(*)::int AS n FROM school_event_registrations WHERE event_id = $1 AND status = 'confirmed'`, [eventId])
    let free = ev.capacity == null ? Infinity : ev.capacity - c[0].n
    while (free > 0) {
      const { rows: next } = await client.query(
        `SELECT id, name, email FROM school_event_registrations WHERE event_id = $1 AND status = 'waitlisted' ORDER BY created_at, id LIMIT 1`,
        [eventId],
      )
      if (!next[0]) break
      const ticket = newTicket()
      const pin = newPin()
      await client.query(
        `UPDATE school_event_registrations SET status = 'confirmed', ticket_hash = $2, pin_hash = $3 WHERE id = $1`,
        [next[0].id, ticketHash(ticket), pinHash(next[0].id, pin)],
      )
      promoted.push({ ...next[0], ticket, pin })
      free -= 1
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
  for (const p of promoted) {
    if (p.email.endsWith('@test.com')) {
      console.log(`[dev] waitlist spot for ${p.email}: ticket link /events/ticket?t=${p.ticket} (PIN not logged)`)
    } else {
      sendRegistrationEmail({ to: p.email, ev, name: p.name, ticket: p.ticket, pin: p.pin, fromWaitlist: true })
        .catch((e) => console.error('waitlist ticket email failed:', e.message))
    }
  }
  return promoted
}

// (#1085) The person cancelled their spot or left the waitlist.
export function cancelledEmail({ ev, name, wasWaitlisted }) {
  const first = escapeHtml(String(name).split(' ')[0])
  const page = `${siteUrl()}/events?id=${encodeURIComponent(ev.id)}`
  const html = `<p>Hi ${first},</p>
<p>${wasWaitlisted ? 'You’ve left the waitlist for' : 'You’ve cancelled your spot at'} <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))}. Your ${ev.mode === 'online' ? 'join page' : 'ticket'} no longer works.</p>
<p>Changed your mind? <a href="${escapeHtml(page)}">Sign up again</a> while there’s room.</p>
<p>If you didn’t cancel this, reply to this email and we’ll sort it out.</p>
${emailFooterHtml('en')}`
  return { subject: `${wasWaitlisted ? 'You left the waitlist' : 'Your spot is cancelled'}: ${ev.title}`, html }
}

export async function sendCancelledEmail({ to, ev, name, wasWaitlisted }) {
  const { subject, html } = cancelledEmail({ ev, name, wasWaitlisted })
  return sendEmail({ to, subject, html })
}

// (#1085) We cancelled the event: one email per person who signed up,
// with the admin's note if they wrote one.
export function eventCancelledEmail({ ev, name, note }) {
  const first = escapeHtml(String(name).split(' ')[0])
  const html = `<p>Hi ${first},</p>
<p>We’re sorry: <strong>${escapeHtml(ev.title)}</strong> on ${escapeHtml(whenText(ev))} is <strong>cancelled</strong>. Your ${ev.mode === 'online' ? 'join page' : 'ticket'} no longer works, and you don’t need to do anything.</p>
${note ? `<p>${escapeHtml(note).replace(/\n/g, '<br>')}</p>` : ''}
<p>See our <a href="${escapeHtml(`${siteUrl()}/events`)}">other events</a>, or reply to this email with any questions.</p>
${emailFooterHtml('en')}`
  return { subject: `Cancelled: ${ev.title}`, html }
}

// Sends after the admin's request has been answered, a few at a time, so a
// big list doesn't hold the request open or hit the provider all at once.
export function sendEventCancelledEmails({ ev, people, note }) {
  ;(async () => {
    for (let i = 0; i < people.length; i += 5) {
      await Promise.all(people.slice(i, i + 5).map(async (p) => {
        if (p.email.endsWith('@test.com')) { console.log(`[dev] event cancelled email for ${p.email} not sent (test address)`); return }
        const { subject, html } = eventCancelledEmail({ ev, name: p.name, note })
        await sendEmail({ to: p.email, subject, html }).catch((e) => console.error('event cancelled email failed:', e.message))
      }))
    }
  })()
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
      WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND (pin_locked_until IS NULL OR pin_locked_until <= now())
      RETURNING id, name, pin_hash, pin_fails, checked_in_at`,
    [registrationId, eventId],
  )
  if (!rows[0]) {
    const { rows: exists } = await query('SELECT pin_locked_until, status FROM school_event_registrations WHERE id = $1 AND event_id = $2', [registrationId, eventId])
    if (!exists[0]) return { status: 404, error: 'That sign-up isn’t on this event.' }
    if (exists[0].status === 'waitlisted') return { status: 409, error: 'They’re on the waitlist, not in a spot yet.' }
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
