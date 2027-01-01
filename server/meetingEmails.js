import { query, hasDatabase } from './db.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { et, emailLang, DATE_LOCALES } from './emailStrings.js'
import { escapeHtml } from './html.js'
import { icsText, icsFold } from './ics.js'
import { notifyAdmins } from './adminNotify.js'

// Invite emails and reminders for the admin calendar (#1251, #1249). Each
// admin in a meeting is emailed separately when they're invited, when it
// changes, when they're taken off it and when it's cancelled (never the one
// who did it), and reminded a day before and 15 minutes before. Times are
// written in Central time with an .ics attached, so a calendar app shows
// them in the reader's own zone. Admins can turn these off on the Calendar
// tab (users.meeting_email_opt_out); @test.com addresses are only logged.
const TZ = 'America/Chicago'
export const SOON_MINUTES = 15

const site = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** "Tue, Dec 15, 10:00 – 11:00 AM CT" (or across two days, both in full). */
export function whenText(startsAt, endsAt, lang = 'en', timeZone = TZ) {
  const s = new Date(startsAt)
  const e = new Date(endsAt)
  const loc = DATE_LOCALES[emailLang(lang)]
  const day = (d) => d.toLocaleDateString(loc, { timeZone, weekday: 'short', month: 'short', day: 'numeric' })
  const time = (d) => d.toLocaleTimeString(loc, { timeZone, hour: 'numeric', minute: '2-digit' })
  const zone = new Intl.DateTimeFormat(loc, { timeZone, timeZoneName: 'short' }).formatToParts(s).find((p) => p.type === 'timeZoneName')?.value || 'CT'
  return day(s) === day(e) ? `${day(s)}, ${time(s)} – ${time(e)} ${zone}` : `${day(s)}, ${time(s)} – ${day(e)}, ${time(e)} ${zone}`
}

/** One calendar file per meeting: the same UID, so an update or a cancel replaces it. */
export function meetingIcs(m, cancelled = false) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VolunTrack//Admin calendar//EN', `METHOD:${cancelled ? 'CANCEL' : 'PUBLISH'}`,
    'BEGIN:VEVENT', `UID:${m.id}@voluntrack-admin`, `SEQUENCE:${Math.floor(new Date(m.updatedAt || Date.now()).getTime() / 1000) % 2147483647}`,
    `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(m.startsAt)}`, `DTEND:${stamp(m.endsAt)}`,
    `SUMMARY:${icsText(m.title)}`,
    `DESCRIPTION:${icsText([m.withName ? `With ${m.withName}` : '', m.notes || '', `${site()}/admin/calendar`].filter(Boolean).join('\n'))}`,
    ...(m.link ? [`LOCATION:${icsText(m.link)}`, `URL:${m.link}`] : []),
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    ...(cancelled ? [] : ['BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(m.title)}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR',
  ]
  return lines.map(icsFold).join('\r\n')
}

const SUBJECT = {
  invite: 'Meeting: {title}, {when}',
  changed: 'Changed: {title}, now {when}',
  removed: 'You’re no longer in: {title}',
  cancelled: 'Cancelled: {title}, {when}',
  day: 'Tomorrow: {title}, {when}',
  soon: 'In {n} minutes: {title}',
}
const LEAD = {
  invite: '{by} added you to a meeting.',
  changed: '{by} changed this meeting. Here’s how it looks now.',
  removed: '{by} took you off this meeting, so you don’t need to go.',
  cancelled: '{by} cancelled this meeting.',
  day: 'A reminder: you have this meeting tomorrow.',
  soon: 'Your meeting starts in {n} minutes.',
}

/** The email for one kind of notice, in `lang`. Pure, for tests. */
export function meetingEmail(kind, m, byName = '', lang = 'en') {
  const who = (m.attendees || []).map((a) => a.name).join(', ')
  const when = whenText(m.startsAt, m.endsAt, lang)
  const lead = et(lang, LEAD[kind], { by: escapeHtml(byName || et(lang, 'An admin')), n: SOON_MINUTES })
  const gone = kind === 'removed' || kind === 'cancelled'
  const link = m.link && !gone
    ? `<p><a href="${escapeHtml(m.link)}" style="display:inline-block;background:#3f8344;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${et(lang, 'Join the call')}</a></p>`
    : ''
  const html = `<p>${lead}</p>
<p style="font-size:16px"><strong>${escapeHtml(m.title)}</strong><br>
${escapeHtml(when)}${m.withName ? `<br>${et(lang, 'With {name}', { name: escapeHtml(m.withName) })}` : ''}${!gone && who ? `<br>${et(lang, 'Who: {names}', { names: escapeHtml(who) })}` : ''}</p>
${m.notes && !gone ? `<p>${escapeHtml(m.notes)}</p>` : ''}
${link}
<p><a href="${escapeHtml(site())}/admin/calendar">${et(lang, 'Open the admin calendar')}</a>${gone ? '' : ` · ${et(lang, 'the attached {file} adds it to your calendar in your own time zone', { file: '<strong>meeting.ics</strong>' })}`}.</p>
<p style="color:#6b7280;font-size:12px">${et(lang, 'You get these because you’re a VolunTrack admin. Turn them off on the Calendar tab.')}</p>`
  return { subject: et(lang, SUBJECT[kind], { title: m.title, when, n: SOON_MINUTES }), html }
}

/**
 * Emails `kind` about meeting `m` to the admins in `to` (user ids), one
 * message each, without waiting. Never throws.
 */
const MEETING_TITLES = { invite: 'added you to a meeting', changed: 'changed a meeting', removed: 'took you off a meeting', cancelled: 'cancelled a meeting' }

export function notifyMeeting(kind, m, to, byId = null) {
  if (!to?.length) return
  if (MEETING_TITLES[kind]) {
    query('SELECT name FROM users WHERE id = $1', [byId || '']).then(({ rows: [u] }) => notifyAdmins(to.filter((id) => id !== byId), {
      kind: 'admin_meeting', title: `${u?.name || 'Someone'} ${MEETING_TITLES[kind]}`, body: `${m.title} · ${whenText(m.startsAt, m.endsAt)}`, link: '/admin/calendar',
    })).catch(() => {})
  }
  ;(async () => {
    const { rows } = await query(
      `SELECT id, email, COALESCE(name, email) AS name, meeting_email_opt_out, language FROM users WHERE id = ANY($1) OR id = $2`,
      [to, byId || ''],
    )
    const byName = rows.find((r) => r.id === byId)?.name || ''
    const attachments = [{ name: 'meeting.ics', content: meetingIcs(m, kind === 'cancelled' || kind === 'removed') }]
    for (const r of rows) {
      if (!to.includes(r.id) || r.id === byId || r.meeting_email_opt_out || !r.email) continue
      // Each admin reads it in their own language (users.language).
      const lang = emailLang(r.language)
      const { subject, html } = meetingEmail(kind, m, byName, lang)
      if (r.email.toLowerCase().endsWith('@test.com')) { console.log(`[meeting email] ${kind} → ${r.email}: ${subject}`); continue }
      await sendEmail({ to: r.email, subject, html: `${html}${emailFooterHtml(lang)}`, attachments }).catch((e) => console.error('meeting email failed:', e.message))
    }
  })().catch((e) => console.error('meeting email failed:', e.message))
}

const MEETING_FOR_EMAIL = `SELECT m.id, m.title, m.kind, m.with_name, m.starts_at, m.ends_at, m.link, m.notes, m.updated_at,
  COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', COALESCE(u.name, u.email)) ORDER BY u.name)
              FROM admin_meeting_attendees a JOIN users u ON u.id = a.user_id WHERE a.meeting_id = m.id), '[]') AS people
  FROM admin_meetings m`
export const forEmail = (r) => ({
  id: r.id, title: r.title, kind: r.kind, withName: r.with_name, startsAt: r.starts_at, endsAt: r.ends_at,
  link: r.link, notes: r.notes, updatedAt: r.updated_at, attendees: r.people,
})

export async function loadForEmail(id) {
  const { rows: [r] } = await query(`${MEETING_FOR_EMAIL} WHERE m.id = $1`, [id])
  return r ? forEmail(r) : null
}

// Reminders: claim each meeting once per reminder in one UPDATE, so two
// server instances never both send it. A meeting booked or moved inside a
// reminder's window is marked as reminded when it's saved (the invite or
// change email already told them).
let running = false
export async function sendMeetingReminders() {
  if (!hasDatabase() || running) return
  running = true
  try {
    for (const [kind, column, window, floor] of [
      ['day', 'reminded_day_at', "interval '24 hours'", "interval '60 minutes'"],
      ['soon', 'reminded_soon_at', `interval '${SOON_MINUTES} minutes'`, "interval '-5 minutes'"],
    ]) {
      const { rows } = await query(
        `UPDATE admin_meetings SET ${column} = now()
          WHERE ${column} IS NULL AND starts_at <= now() + ${window} AND starts_at > now() + ${floor}
          RETURNING id`,
      )
      for (const { id } of rows) {
        const m = await loadForEmail(id)
        if (m) notifyMeeting(kind, m, m.attendees.map((a) => a.id))
        // A call booked on a booking page: the school or organization too.
        if (m && kind === 'day') {
          const { loadBooking, emailGuest } = await import('./bookingEmails.js')
          const b = await loadBooking('meeting', id)
          if (b) emailGuest('day', b)
        }
      }
    }
    const { sendBookingReminders } = await import('./bookingEmails.js')
    await sendBookingReminders()
  } catch (e) {
    console.error('meeting reminders failed:', e.message)
  } finally { running = false }
}

export function startMeetingReminders() {
  if (!hasDatabase()) return
  setTimeout(sendMeetingReminders, 20 * 1000)
  setInterval(sendMeetingReminders, 60 * 1000).unref?.()
}
