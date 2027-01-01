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
  hour: ['In 1 hour: your call with {admin}, {when}', 'A reminder: your call with {admin} from VolunTrack is in about an hour.'],
  link: ['How to join your call with {admin}: {when}', 'Here’s how to join your call with {admin} from VolunTrack.'],
}
// To someone the booker invited: never the link that moves or cancels the call.
const INVITED = {
  ...GUEST,
  booked: ['{name} invited you to a call with {admin}: {when}', '{name} invited you to a call with {admin} from VolunTrack.'],
  cancelled_self: ['Your call with {admin} is cancelled', '{name} cancelled the call with {admin} from VolunTrack.'],
}
const ADMIN = {
  booked: ['New call booked: {who}, {when}', '{who} booked a call with you.'],
  moved: ['Call moved: {who}, now {when}', '{who} moved their call with you.'],
  cancelled: ['Call cancelled: {who}, {when}', '{who} cancelled their call with you.'],
}

/** The guest's own calendar file: no team notes and no admin links in it. */
export function guestIcs(b, cancelled = false, invited = false) {
  const title = `VolunTrack: ${b.adminName}`
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VolunTrack//Booking//EN', `METHOD:${cancelled ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT', `UID:${b.id}@voluntrack-booking`, `SEQUENCE:${Math.floor(Date.now() / 1000) % 2147483647}`,
    `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(b.startsAt)}`, `DTEND:${stamp(b.endsAt)}`,
    `SUMMARY:${icsText(title)}`,
    ...(cancelled || invited ? [] : [`DESCRIPTION:${icsText(`${site()}${managePath(b.id)}`)}`]),
    ...(b.link && !cancelled ? [`LOCATION:${icsText(b.link)}`, `URL:${b.link}`] : []),
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    ...(cancelled ? [] : ['BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(title)}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR',
  ]
  return lines.map(icsFold).join('\r\n')
}

const button = (href, text) => `<p><a href="${escapeHtml(href)}" style="display:inline-block;background:#3f8344;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${text}</a></p>`

/** The email to whoever booked, or (`invited`) to someone they invited. Pure, for tests. */
export function guestEmail(kind, b, invited = false) {
  const lang = emailLang(b.language)
  const t = (s, v) => et(lang, s, v)
  const when = whenText(b.startsAt, b.endsAt, lang, b.timeZone)
  const gone = kind === 'cancelled' || kind === 'cancelled_self'
  const [subject, lead] = (invited ? INVITED : GUEST)[kind]
  const html = `${invited ? '' : `<p>${t('Hi {name},', { name: escapeHtml(b.guestName) })}</p>\n`}<p>${t(lead, { admin: escapeHtml(b.adminName), name: escapeHtml(b.guestName) })}</p>
<p style="font-size:16px"><strong>${escapeHtml(when)}</strong></p>
${gone
    ? (b.slug && !invited ? button(`${site()}/book/${b.slug}`, t('Book another time')) : '')
    : `${b.link ? button(b.link, t('Join the call')) : `<p>${t('{admin} will send you how to join before the call.', { admin: escapeHtml(b.adminName) })}</p>`}
<p>${invited ? t('To change or cancel it, ask {name}.', { name: escapeHtml(b.guestName) }) : `<a href="${escapeHtml(site() + managePath(b.id))}">${t('Move or cancel this call')}</a>`}</p>
<p>${t('The attached file adds it to your calendar.')}</p>`}`
  return { subject: t(subject, { admin: b.adminName, name: b.guestName, when }), html: `${html}${emailFooterHtml(lang)}` }
}

// What someone typed, safe to put in an email: text only, lines kept.
const typed = (s) => `<p>${escapeHtml(s).replace(/\n/g, '<br>')}</p>`

/** An admin's own message to whoever booked, with the link to answer. Pure, for tests. */
export function messageEmail(b, { subject, body }) {
  const lang = emailLang(b.language)
  const t = (s, v) => et(lang, s, v)
  const html = `${typed(body)}
<p style="font-size:16px"><strong>${escapeHtml(whenText(b.startsAt, b.endsAt, lang, b.timeZone))}</strong></p>
${b.link ? button(b.link, t('Join the call')) : ''}
<p>${t('Please don’t reply to this email. Answer {admin} here:', { admin: escapeHtml(b.adminName) })} <a href="${escapeHtml(site() + managePath(b.id))}">${t('Answer, move or cancel this call')}</a></p>`
  return { subject, html: `${html}${emailFooterHtml(lang)}` }
}
export const sendMessageEmail = (b, m) => send(b.guestEmail, messageEmail(b, m), null, null, b.adminName)

/** Their account is made (server/bookingAccount.js): choose a password. Pure, for tests. */
export function accountReadyEmail(b, { token, days, pin = null }) {
  const lang = emailLang(b.language)
  const t = (s, v) => et(lang, s, v)
  const html = `<p>${t('Hi {name},', { name: escapeHtml(b.guestName) })}</p>
<p>${t('Thank you for talking with {admin} from VolunTrack. We made an account for {school} from what you told us when you booked, so there’s no form to fill in.', { admin: escapeHtml(b.adminName), school: `<strong>${escapeHtml(b.withName)}</strong>` })}</p>
${button(`${site()}/account-setup?token=${encodeURIComponent(token)}`, t('Choose your password'))}
<p>${t('The link works once and expires in {days} days. Your email to sign in is {email}. When you first sign in, you’ll review our Terms and Privacy Policy. If the link has expired, use {forgot} on the sign-in page.', { days, email: `<strong>${escapeHtml(b.guestEmail)}</strong>`, forgot: `<em>${t('Forgot password')}</em>` })}</p>
${pin ? `<p>${t('Your school code is {code}. Students type it to join your school.', { code: `<strong>${escapeHtml(pin)}</strong>` })}</p>` : ''}
<p>${t('Didn’t ask for this account? Ignore this email and contact us.')}</p>`
  return { subject: t('Your VolunTrack account is ready'), html: `${html}${emailFooterHtml(lang)}` }
}
export const sendAccountReadyEmail = (b, a) => send(b.guestEmail, accountReadyEmail(b, a))

/** Tells the admin the other person wrote: the bell each time, an email at most every 10 minutes. */
export function tellAdminMessage(b, body, { email = true } = {}) {
  notifyAdmins([b.adminId], { kind: 'admin_meeting', title: `${b.guestName} (${b.withName}) sent you a message`, body: body.slice(0, 140), link: '/admin/calendar' })
  if (!email || b.adminOptOut || !b.adminEmail) return
  const lang = emailLang(b.adminLanguage)
  const t = (s, v) => et(lang, s, v)
  const who = `${b.guestName} (${b.withName})`
  const html = `<p>${t('{who} sent you a message about your call:', { who: escapeHtml(who) })}</p>
${typed(body)}
<p><strong>${escapeHtml(whenText(b.startsAt, b.endsAt, lang))}</strong></p>
<p><a href="${escapeHtml(site())}/admin/calendar">${t('Open the admin calendar')}</a></p>${emailFooterHtml(lang)}`
  send(b.adminEmail, { subject: t('New message from {who}', { who }), html }).catch((e) => console.error('booking message email failed:', e.message))
}

/** The email to the admin, in Central time like the other calendar emails. */
export function adminBookingEmail(kind, b, language) {
  const lang = emailLang(language)
  const t = (s, v) => et(lang, s, v)
  const who = `${b.guestName} (${b.withName})`
  const when = whenText(b.startsAt, b.endsAt, lang)
  const [subject, lead] = ADMIN[kind]
  const html = `<p>${t(lead, { who: escapeHtml(who) })}</p>
<p style="font-size:16px"><strong>${escapeHtml(when)}</strong><br>${[b.guestEmail, ...(b.guests || [])].map(escapeHtml).join(', ')}${b.phone ? `<br>${escapeHtml(b.phone)}` : ''}</p>
${b.note && kind !== 'cancelled' ? `<p>${escapeHtml(b.note)}</p>` : ''}
<p><a href="${escapeHtml(site())}/admin/calendar">${t('Open the admin calendar')}</a></p>`
  return { subject: t(subject, { who, when }), html: `${html}${emailFooterHtml(lang)}` }
}

/**
 * The one email after the call: thanks, how to start (for someone without an
 * account yet) and a link to book again while the page is on. Pure, for tests.
 */
export function followUpEmail(b) {
  const lang = emailLang(b.language)
  const t = (s, v) => et(lang, s, v)
  const [text, path, label] = b.kind === 'org'
    ? ['When you’re ready, write to us and we’ll help you set up your account.', '/contact?topic=school', 'Contact us']
    : ['When you’re ready, you can start a free club with up to 50 students.', '/school/register', 'Start a free club']
  const html = `<p>${t('Hi {name},', { name: escapeHtml(b.guestName) })}</p>
<p>${t('Thank you for your call with {admin} from VolunTrack. We hope it helped.', { admin: escapeHtml(b.adminName) })}</p>
${b.hasAccount ? '' : `<p>${t(text)}</p>\n${button(site() + path, t(label))}`}
${b.slug ? `<p>${t('If you missed the call or have more questions, pick another time.')} <a href="${escapeHtml(`${site()}/book/${b.slug}`)}">${t('Book another time')}</a></p>` : ''}`
  return { subject: t('Thank you for your call with {admin}', { admin: b.adminName }), html: `${html}${emailFooterHtml(lang)}` }
}

const SELECT = `SELECT b.*, COALESCE(u.name, 'VolunTrack') AS admin_name, u.email AS admin_email, u.language AS admin_language,
    u.meeting_email_opt_out, p.slug, p.is_on, m.link AS meeting_link,
    (b.booked_by IS NOT NULL OR EXISTS (SELECT 1 FROM users g WHERE email_key(g.email) = email_key(b.guest_email))) AS has_account
  FROM admin_bookings b JOIN users u ON u.id = b.admin_id
  LEFT JOIN admin_booking_pages p ON p.admin_id = b.admin_id
  LEFT JOIN admin_meetings m ON m.id = b.meeting_id`

export async function loadBooking(where, value) {
  const column = where === 'meeting' ? 'b.meeting_id' : 'b.id'
  const { rows: [r] } = await query(`${SELECT} WHERE ${column} = $1`, [value])
  return r ? {
    id: r.id, meetingId: r.meeting_id, adminId: r.admin_id, adminName: r.admin_name, adminEmail: r.admin_email, adminLanguage: r.admin_language,
    adminOptOut: r.meeting_email_opt_out, slug: r.is_on ? r.slug : null, link: r.meeting_link, status: r.status,
    guestName: r.guest_name, guestEmail: r.guest_email, guests: r.guests, phone: r.phone, withName: r.with_name, kind: r.kind, note: r.note,
    language: r.language, timeZone: r.time_zone, startsAt: r.starts_at, endsAt: r.ends_at, hasAccount: r.has_account,
  } : null
}

async function send(to, { subject, html }, ics, name, fromName) {
  if (to.toLowerCase().endsWith('@test.com')) { console.log(`[booking email] → ${to}: ${subject}`); return { sent: true } }
  return sendEmail({ to, subject, html, fromName, ...(ics ? { attachments: [{ name, content: ics }] } : {}) })
}

/** Tells whoever booked and the people they invited, one email each. Never awaited, never throws. */
export function emailGuest(kind, b, { invitedOnly = false } = {}) {
  if (!b?.guestEmail) return
  const gone = kind === 'cancelled' || kind === 'cancelled_self'
  for (const to of [...(invitedOnly ? [] : [b.guestEmail]), ...(b.guests || [])]) {
    const invited = to !== b.guestEmail
    Promise.resolve().then(() => send(to, guestEmail(kind, b, invited), guestIcs(b, gone, invited), 'call.ics'))
      .catch((e) => console.error('booking email failed:', e.message))
  }
}

/**
 * Every minute, with the team's meeting reminders: the guest's reminder an
 * hour before, and one thank-you from 30 minutes after the call (never more
 * than a day late). Each is claimed in one UPDATE, so it's sent once. A call
 * deleted from the calendar counts as cancelled and gets neither.
 */
export async function sendBookingReminders() {
  const { rows: soon } = await query(
    `UPDATE admin_bookings SET reminded_hour_at = now()
      WHERE reminded_hour_at IS NULL AND status = 'booked' AND meeting_id IS NOT NULL
        AND starts_at <= now() + interval '60 minutes' AND starts_at > now() + interval '20 minutes' RETURNING id`,
  )
  for (const { id } of soon) emailGuest('hour', await loadBooking('id', id))
  const { rows: over } = await query(
    `UPDATE admin_bookings SET followed_up_at = now()
      WHERE followed_up_at IS NULL AND status = 'booked' AND meeting_id IS NOT NULL
        AND ends_at <= now() - interval '30 minutes' AND ends_at > now() - interval '1 day' RETURNING id`,
  )
  for (const { id } of over) {
    const b = await loadBooking('id', id)
    if (b) await send(b.guestEmail, followUpEmail(b)).catch((e) => console.error('booking follow-up failed:', e.message))
  }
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
