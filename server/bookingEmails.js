// Emails about a call booked on an admin's booking page (server/bookingPages.js):
// one to the school or organization (their own time zone and language, with a
// link to move or cancel it) and one to the admin. @test.com is only logged.
import { query } from './db.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { et, emailLang } from './emailStrings.js'
import { escapeHtml } from './html.js'
import { icsText, icsFold } from './ics.js'
import { whenText, meetingIcs, loadForEmail } from './meetingEmails.js'
import { notifyAdmins } from './adminNotify.js'
import { managePath } from './bookingPages.js'

const site = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

const GUEST = {
  booked: ['Your call with {admin} is booked: {when}', 'Your call with {admin} from VolunTrack is booked.'],
  moved: ['Your call with {admin} changed: {when}', 'Your call with {admin} from VolunTrack changed. Here’s how it looks now.'],
  cancelled: ['Your call with {admin} is cancelled', '{admin} from VolunTrack had to cancel your call. Sorry about that.'],
  cancelled_self: ['Your call with {admin} is cancelled', 'You cancelled your call with {admin} from VolunTrack.'],
  day: ['Tomorrow: your call with {admin}, {when}', 'A reminder: your call with {admin} from VolunTrack is tomorrow.'],
}
const ADMIN = {
  booked: ['New call booked: {who}, {when}', '{who} booked a call with you.'],
  moved: ['Call moved: {who}, now {when}', '{who} moved their call with you.'],
  cancelled: ['Call cancelled: {who}, {when}', '{who} cancelled their call with you.'],
}

/** The guest's own calendar file: no team notes and no admin links in it. */
export function guestIcs(b, cancelled = false) {
  const title = `VolunTrack: ${b.adminName}`
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VolunTrack//Booking//EN', `METHOD:${cancelled ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT', `UID:${b.id}@voluntrack-booking`, `SEQUENCE:${Math.floor(Date.now() / 1000) % 2147483647}`,
    `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(b.startsAt)}`, `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${icsText(title)}`,
    ...(cancelled ? [] : [`DESCRIPTION:${icsText(`${site()}${managePath(b.id)}`)}`]),
    ...(b.link && !cancelled ? [`LOCATION:${icsText(b.link)}`, `URL:${b.link}`] : []),
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    ...(cancelled ? [] : ['BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR',
  ]
  return lines.map(icsFold).join('\r\n')
}

const button = (href, text) => `<p><a href="${escapeHtml(href)}" style="display:inline-block;background:#3f8344;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${text}</a></p>`

/** The email to the school or organization. Pure, for tests. */
export function guestEmail(kind, b) {
  const lang = emailLang(b.language)
  const t = (s, v) => et(lang, s, v)
  const when = whenText(b.startsAt, b.endsAt, lang, b.timeZone)
  const gone = kind === 'cancelled' || kind === 'cancelled_self'
  const [subject, lead] = GUEST[kind]
  const html = `<p>${t('Hi {name},', { name: escapeHtml(b.guestName) })}</p>
<p>${t(lead, { admin: escapeHtml(b.adminName) })}</p>
<p style="font-size:16px"><strong>${escapeHtml(when)}</strong></p>
${gone
    ? (b.slug ? button(`${site()}/book/${b.slug}`, t('Book another time')) : '')
    : `${b.link ? button(b.link, t('Join the call')) : `<p>${t('{admin} will send you how to join before the call.', { admin: escapeHtml(b.adminName) })}</p>`}
<p><a href="${escapeHtml(site() + managePath(b.id))}">${t('Move or cancel this call')}</a></p>
<p>${t('The attached file adds it to your calendar.')}</p>`}`
  return { subject: t(subject, { admin: b.adminName, when }), html: `${html}${emailFooterHtml(lang)}` }
}

/** The email to the admin, in Central time like the other calendar emails. */
export function adminBookingEmail(kind, b, language) {
  const lang = emailLang(language)
  const t = (s, v) => et(lang, s, v)
  const who = `${b.guestName} (${b.withName})`
  const when = whenText(b.startsAt, b.endsAt, lang)
  const [subject, lead] = ADMIN[kind]
  const html = `<p>${t(lead, { who: escapeHtml(who) })}</p>
<p style="font-size:16px"><strong>${escapeHtml(when)}</strong><br>${escapeHtml(b.guestEmail)}</p>
${b.note && kind !== 'cancelled' ? `<p>${escapeHtml(b.note)}</p>` : ''}
<p><a href="${escapeHtml(site())}/admin/calendar">${t('Open the admin calendar')}</a></p>`
  return { subject: t(subject, { who, when }), html: `${html}${emailFooterHtml(lang)}` }
}

const SELECT = `SELECT b.*, COALESCE(u.name, 'VolunTrack') AS admin_name, u.email AS admin_email, u.language AS admin_language,
    u.meeting_email_opt_out, p.slug, p.is_on, m.link AS meeting_link
  FROM admin_bookings b JOIN users u ON u.id = b.admin_id
  LEFT JOIN admin_booking_pages p ON p.admin_id = b.admin_id
  LEFT JOIN admin_meetings m ON m.id = b.meeting_id`

export async function loadBooking(where, value) {
  const column = where === 'meeting' ? 'b.meeting_id' : 'b.id'
  const { rows: [r] } = await query(`${SELECT} WHERE ${column} = $1`, [value])
  return r ? {
    id: r.id, meetingId: r.meeting_id, adminId: r.admin_id, adminName: r.admin_name, adminEmail: r.admin_email, adminLanguage: r.admin_language,
    adminOptOut: r.meeting_email_opt_out, slug: r.is_on ? r.slug : null, link: r.meeting_link, status: r.status,
    guestName: r.guest_name, guestEmail: r.guest_email, withName: r.with_name, kind: r.kind, note: r.note,
    language: r.language, timeZone: r.time_zone, startsAt: r.starts_at, endsAt: r.ends_at,
  } : null
}

async function send(to, { subject, html }, ics, name) {
  if (to.toLowerCase().endsWith('@test.com')) { console.log(`[booking email] → ${to}: ${subject}`); return }
  await sendEmail({ to, subject, html, attachments: [{ name, content: ics }] })
}

/** Tells the school or organization. Never awaited, never throws. */
export function emailGuest(kind, b) {
  if (!b?.guestEmail) return
  const gone = kind === 'cancelled' || kind === 'cancelled_self'
  Promise.resolve().then(() => send(b.guestEmail, guestEmail(kind, b), guestIcs(b, gone), 'call.ics'))
    .catch((e) => console.error('booking email failed:', e.message))
}

/** Tells the admin: bell notice, and email unless they turned those off. */
export function tellAdmin(kind, b, meeting = null) {
  const title = { booked: 'booked a call with you', moved: 'moved their call with you', cancelled: 'cancelled their call with you' }[kind]
  notifyAdmins([b.adminId], { kind: 'admin_meeting', title: `${b.withName} ${title}`, body: whenText(b.startsAt, b.endsAt), link: '/admin/calendar' })
  if (b.adminOptOut || !b.adminEmail) return
  ;(async () => {
    const m = meeting || await loadForEmail(b.meetingId)
    if (m) await send(b.adminEmail, adminBookingEmail(kind, b, b.adminLanguage), meetingIcs(m, kind === 'cancelled'), 'meeting.ics')
  })().catch((e) => console.error('booking email failed:', e.message))
}
