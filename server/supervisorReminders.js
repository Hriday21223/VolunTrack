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

export function reminderHtml({ supervisorName, studentName, hours, activity, loggedOn, verifyUrl, last, left = 0 }) {
  const greeting = supervisorName ? `Hi ${escapeHtml(supervisorName)},` : 'Hi,'
  return `<p>${greeting}</p>
    <p>A quick reminder: <strong>${escapeHtml(studentName)}</strong> is waiting for you to confirm <strong>${escapeHtml(String(hours))}</strong> volunteer hour(s) for “${escapeHtml(activity)}”${loggedOn ? `, logged on ${escapeHtml(loggedOn)}` : ''}.</p>
    <p>It takes a few seconds and you don’t need an account. If these hours aren’t right, you can reject them on the same page.</p>
    <p style="margin-top:24px"><a href="${verifyUrl}" style="display:inline-block;padding:10px 20px;background:#3f8344;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Review these hours</a></p>
    <p style="font-size:13px;color:#666">${last ? 'This is the last reminder we’ll send about these hours.' : `We’ll remind you once a week until these hours are confirmed or rejected (at most ${left} more ${left === 1 ? 'reminder' : 'reminders'}).`}</p>
    ${emailFooterHtml()}`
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
            to_char(created_at, 'Mon FMDD, YYYY') AS logged_on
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
      const { sent: ok } = await sendEmail({
        to: r.supervisor_email,
        subject: `Reminder: ${r.student_name} is waiting for you to confirm their volunteer hours`,
        html: reminderHtml({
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
