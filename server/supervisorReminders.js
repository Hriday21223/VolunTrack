// Supervisor reminders (#555). When VolunTrack emailed a supervisor to confirm
// a student's hours and they haven't answered, they get a polite reminder
// every 7 days (day 7, 14, 21 …) in case the first email got lost (#1506),
// up to MAX_REMINDERS (about two months), and nothing once they approve or
// reject: students shouldn't have to chase their supervisors, and a
// supervisor shouldn't be nagged forever. Driven daily by
// .github/workflows/supervisor-reminders.yml through
// POST /api/progress/internal/run-supervisor-reminders.
//
// Only delivery = 'voluntrack' requests: when the student sent the link
// themselves, the supervisor's address never came to us to remind. Requests
// older than GIVE_UP_DAYS are left alone. Each reminder is claimed on the row
// (reminders_sent) before sending, so a repeated run mails nobody twice.
// @test.com addresses are claimed but never emailed.
import { query } from './db.js'
import { sendEmail, emailFooterHtml, hasEmail } from './email.js'
import { notify } from './notifications.js'
import { et, emailLang } from './emailStrings.js'
import { langOfEmail } from './recipientLang.js'
import { escapeHtml } from './html.js'
import { smsConfigured, sendSms, reminderText } from './sms.js'

// At most this many texts per request (#609): the first one plus two reminders.
export const MAX_TEXTS = 3
// A supervisor's mobile number is kept this long after the request.
export const PHONE_KEEP_DAYS = 30

export const MAX_REMINDERS = 8
export const FIRST_AFTER_DAYS = 7
export const GAP_DAYS = 7
// Long enough for the 8th reminder (day 56) to go out. It's also how long a
// waiting sign-off link works (#1508): after this a pending link is expired.
export const GIVE_UP_DAYS = 60
export const LINK_DAYS = GIVE_UP_DAYS
export const LINK_EXPIRED_MESSAGE = 'This link has expired. Ask the student to send you a new one.'

// A still-waiting request older than LINK_DAYS can no longer be answered.
export function linkExpired(status, createdAt, now = Date.now()) {
  if (status !== 'pending' || !createdAt) return false
  return now - new Date(createdAt).getTime() > LINK_DAYS * 24 * 60 * 60 * 1000
}

function frontendUrl() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

const isTestAddress = (email) => /@test\.com$/i.test(String(email || ''))

// Shown in every supervisor email (#1514): the wrong person can say so.
export const NOT_ME_LINE = 'Not you, or you didn’t supervise this? Open the link and choose <strong>This isn’t me</strong>, and we’ll stop emailing you about it.'
export const notMeLine = (lang) => et(lang, NOT_ME_LINE)

export function wrongPersonEmailHtml({ lang, supervisorEmail, hours, activity, url }) {
  const t = (text, vars) => et(lang, text, vars)
  return `<p>${t('{email} says they aren’t the right person to confirm the {hours} hour(s) you logged for “{activity}”, so we won’t email them about it again.', { email: escapeHtml(supervisorEmail), hours: escapeHtml(String(hours)), activity: escapeHtml(activity) })}</p>
    <p>${t('Check the email address, fix it, and send a new link.')}</p>
    <p style="margin-top:24px"><a href="${url}" style="display:inline-block;padding:10px 20px;background:#3f8344;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${t('Send a new link')}</a></p>
    ${emailFooterHtml(lang)}`
}

// The person emailed says it isn't them (#1514). Spends the link in one
// conditional UPDATE (pending and not expired), tells the student, and
// answers the request's status.
export async function markWrongPerson(token) {
  const { rows } = await query(
    `UPDATE supervisor_verifications v SET status = 'wrong_person', responded_at = now()
      WHERE v.token = $1 AND v.status = 'pending' AND v.created_at > now() - make_interval(days => $2)
      RETURNING v.student_user_id, v.student_email, v.supervisor_email, v.activity, v.hours, v.log_id`,
    [token, LINK_DAYS],
  )
  const r = rows[0]
  if (!r) {
    const { rows: now } = await query('SELECT status, created_at FROM supervisor_verifications WHERE token = $1', [token])
    if (!now[0]) return { error: 'Verification link not found.', code: 404 }
    if (linkExpired(now[0].status, now[0].created_at)) return { error: LINK_EXPIRED_MESSAGE, code: 410 }
    return { status: now[0].status }
  }
  const { rows: extra } = await query(
    `SELECT to_char(l.date, 'YYYY-MM-DD') AS log_date, u.language
       FROM users u LEFT JOIN logs l ON l.id = $2 WHERE u.id = $1`,
    [r.student_user_id, r.log_id],
  )
  const path = extra[0]?.log_date ? `/calendar?day=${extra[0].log_date}` : '/calendar'
  if (r.student_user_id) {
    notify(r.student_user_id, {
      kind: 'supervisor_wrong_person',
      title: 'Check your supervisor’s email',
      body: `${r.supervisor_email} says they aren’t the right person for ${Number(r.hours)} hour(s) of “${r.activity}”. Fix the email and send a new link.`,
      link: path,
    })
  }
  if (r.student_email && hasEmail() && !isTestAddress(r.student_email)) {
    const lang = emailLang(extra[0]?.language)
    sendEmail({
      to: r.student_email,
      subject: et(lang, 'Check your supervisor’s email'),
      html: wrongPersonEmailHtml({ lang, supervisorEmail: r.supervisor_email, hours: Number(r.hours), activity: r.activity, url: `${frontendUrl()}${path}` }),
    }).catch((error) => console.error('wrong person email failed:', error.message))
  }
  return { status: 'wrong_person' }
}

export function reminderHtml({ lang = 'en', supervisorName, studentName, hours, activity, loggedOn, verifyUrl, last, left = 0 }) {
  const t = (text, vars) => et(lang, text, vars)
  const greeting = supervisorName ? t('Hi {name},', { name: escapeHtml(supervisorName) }) : t('Hi,')
  const vars = { student: `<strong>${escapeHtml(studentName)}</strong>`, hours: `<strong>${escapeHtml(String(hours))}</strong>`, activity: escapeHtml(activity), date: escapeHtml(loggedOn || '') }
  return `<p>${greeting}</p>
    <p>${loggedOn
      ? t('A quick reminder: {student} is waiting for you to confirm {hours} volunteer hour(s) for “{activity}”, logged on {date}.', vars)
      : t('A quick reminder: {student} is waiting for you to confirm {hours} volunteer hour(s) for “{activity}”.', vars)}</p>
    <p>${t('It takes a few seconds and you don’t need an account. If these hours aren’t right, you can reject them on the same page.')}</p>
    <p style="margin-top:24px"><a href="${verifyUrl}" style="display:inline-block;padding:10px 20px;background:#3f8344;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${t('Review these hours')}</a></p>
    <p style="font-size:13px;color:#666">${notMeLine(lang)}</p>
    <p style="font-size:13px;color:#666">${last ? t('This is the last reminder we’ll send about these hours.') : t('We’ll remind you once a week until these hours are confirmed or rejected (at most {n} more).', { n: left })}</p>
    ${emailFooterHtml(lang)}`
}

// Expired-link notices (#1512): a student whose supervisor link expired
// unanswered is told once (bell, push and email) and pointed at the day's
// entries, where *Send a new link* is. Only links that expired in the last
// two weeks, so turning this on doesn't tell everyone about old ones.
const EXPIRED_NOTICE_WINDOW_DAYS = 14

export function expiredEmailHtml({ lang, supervisorName, hours, activity, url }) {
  const t = (text, vars) => et(lang, text, vars)
  const who = supervisorName ? escapeHtml(supervisorName) : t('Your supervisor')
  return `<p>${t('{who} didn’t confirm the {hours} hour(s) you logged for “{activity}” within 60 days, so that link has expired.', { who, hours: escapeHtml(String(hours)), activity: escapeHtml(activity) })}</p>
    <p>${t('If they still need to confirm them, send a new link. They’ll get it by email, with a reminder every week.')}</p>
    <p style="margin-top:24px"><a href="${url}" style="display:inline-block;padding:10px 20px;background:#3f8344;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${t('Send a new link')}</a></p>
    ${emailFooterHtml(lang)}`
}

export async function runExpiredLinkNotices({ dryRun = false } = {}) {
  const { rows } = await query(
    `SELECT v.id, v.student_user_id, v.student_email, v.supervisor_name, v.activity, v.hours,
            to_char(l.date, 'YYYY-MM-DD') AS log_date, u.language
       FROM supervisor_verifications v
       JOIN users u ON u.id = v.student_user_id
       LEFT JOIN logs l ON l.id = v.log_id
      WHERE v.status = 'pending' AND v.expired_notified_at IS NULL
        AND v.created_at <= now() - make_interval(days => $1)
        AND v.created_at > now() - make_interval(days => $2)
      ORDER BY v.created_at
      LIMIT 500`,
    [LINK_DAYS, LINK_DAYS + EXPIRED_NOTICE_WINDOW_DAYS],
  )
  if (dryRun) return { due: rows.length, ids: rows.map((r) => r.id) }
  let told = 0
  for (const r of rows) {
    const { rowCount } = await query('UPDATE supervisor_verifications SET expired_notified_at = now() WHERE id = $1 AND expired_notified_at IS NULL', [r.id])
    if (!rowCount) continue
    const path = r.log_date ? `/calendar?day=${r.log_date}` : '/calendar'
    notify(r.student_user_id, {
      kind: 'supervisor_link_expired',
      title: 'Your supervisor’s link expired',
      body: `${r.supervisor_name || 'Your supervisor'} didn’t confirm ${Number(r.hours)} hour(s) for “${r.activity}”. Send them a new link.`,
      link: path,
    })
    told += 1
    if (r.student_email && hasEmail() && !isTestAddress(r.student_email)) {
      const lang = emailLang(r.language)
      sendEmail({
        to: r.student_email,
        subject: et(lang, 'Your supervisor didn’t confirm your hours yet'),
        html: expiredEmailHtml({ lang, supervisorName: r.supervisor_name, hours: Number(r.hours), activity: r.activity, url: `${frontendUrl()}${path}` }),
      }).catch((error) => console.error('expired link email failed:', error.message))
    }
  }
  return { due: rows.length, told }
}

export async function runSupervisorReminders({ dryRun = false } = {}) {
  // Mobile numbers (#609) are only kept while a request can still be
  // answered: 30 days from when it was made, answered or not.
  if (!dryRun) {
    await query(
      `UPDATE supervisor_verifications SET supervisor_phone = NULL
        WHERE supervisor_phone IS NOT NULL AND created_at < now() - ($1 || ' days')::interval`,
      [String(PHONE_KEEP_DAYS)],
    ).catch((error) => console.error('supervisor phone cleanup failed:', error.message))
  }
  const { rows } = await query(
    `SELECT id, token, supervisor_name, supervisor_email, supervisor_phone, texts_sent, student_name, activity, hours, reminders_sent,
            to_char(created_at, 'Mon FMDD, YYYY') AS logged_on,
            (SELECT u.language FROM users u WHERE u.id = student_user_id) AS student_language
       FROM supervisor_verifications
      WHERE status = 'pending'
        AND delivery = 'voluntrack'
        AND reminders_sent < $1
        AND created_at > now() - ($2 || ' days')::interval
        AND (
          (reminders_sent = 0 AND created_at <= now() - ($3 || ' days')::interval)
          OR (reminders_sent > 0 AND last_reminded_at <= now() - ($4 || ' days')::interval)
        )
      ORDER BY created_at
      LIMIT 500`,
    [MAX_REMINDERS, String(GIVE_UP_DAYS), String(FIRST_AFTER_DAYS), String(GAP_DAYS)],
  )
  // Without an email provider nothing is claimed, so the reminders still go
  // out once one is configured.
  if (dryRun || !hasEmail()) return { due: rows.length, sent: 0, skipped: 0, ids: rows.map((r) => r.id) }

  let sent = 0
  let skipped = 0
  for (const r of rows) {
    // Claim first: only the run that moves reminders_sent from what it read
    // sends this one.
    const { rowCount } = await query(
      `UPDATE supervisor_verifications SET reminders_sent = reminders_sent + 1, last_reminded_at = now()
        WHERE id = $1 AND reminders_sent = $2 AND status = 'pending'`,
      [r.id, r.reminders_sent],
    )
    if (rowCount === 0 || isTestAddress(r.supervisor_email)) { skipped += 1; continue }
    const last = r.reminders_sent + 1 >= MAX_REMINDERS
    try {
      const lang = await langOfEmail(r.supervisor_email, r.student_language)
      const { sent: ok } = await sendEmail({
        to: r.supervisor_email,
        subject: et(lang, 'Reminder: {name} is waiting for you to confirm their volunteer hours', { name: r.student_name }),
        html: reminderHtml({
          lang,
          supervisorName: r.supervisor_name,
          studentName: r.student_name,
          hours: Number(r.hours),
          activity: r.activity,
          loggedOn: r.logged_on,
          verifyUrl: `${frontendUrl()}/verify-hours?token=${encodeURIComponent(r.token)}`,
          last,
          left: MAX_REMINDERS - (r.reminders_sent + 1),
        }),
      })
      if (ok) sent += 1
      else skipped += 1
      // And by text, if the student gave a mobile number (#609).
      if (r.supervisor_phone && r.texts_sent < MAX_TEXTS && smsConfigured()) {
        const sms = await sendSms(r.supervisor_phone, reminderText({
          studentName: r.student_name,
          hours: Number(r.hours),
          verifyUrl: `${frontendUrl()}/verify-hours?token=${encodeURIComponent(r.token)}`,
          last,
        }))
        if (sms.ok) await query('UPDATE supervisor_verifications SET texts_sent = texts_sent + 1 WHERE id = $1', [r.id])
        else if (sms.optedOut) await query('UPDATE supervisor_verifications SET supervisor_phone = NULL WHERE id = $1', [r.id])
      }
    } catch (error) {
      console.error('supervisor reminder email failed:', error.message)
      skipped += 1
    }
  }
  return { due: rows.length, sent, skipped, ids: rows.map((r) => r.id) }
}
