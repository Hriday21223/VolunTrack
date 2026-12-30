// Reminders to a parent who hasn't answered an under-13 sign-up (#1402).
// The approval email goes out once at sign-up (and again, at most hourly,
// when the child tries to sign in). A busy parent can miss it, and after
// PARENT_CONSENT_TTL_DAYS the account is deleted. So the parent gets one
// reminder 3 days in and a last one 3 days before the end. Each is claimed
// in the database (parent_consent_reminders) before sending, so a repeated
// run sends nothing twice; a failed send is handed back.
import { query } from './db.js'
import { sendParentConsentEmail } from './email.js'

export const REMINDER_DAYS = [3, 11]
const DAY = 24 * 60 * 60 * 1000

// Which reminder (1 or 2) is due for a request made at `requestedAt`, given
// how many were sent, or 0. Only the latest due one is sent, so a sign-up
// found late gets the last reminder, not both.
export function reminderDue(requestedAt, sent, ttlDays, now = Date.now()) {
  const age = now - new Date(requestedAt).getTime()
  if (!(age >= 0) || age >= ttlDays * DAY) return 0
  let due = 0
  REMINDER_DAYS.forEach((d, i) => { if (age >= d * DAY) due = i + 1 })
  return due > (sent || 0) ? due : 0
}

export async function runParentConsentReminders({ ttlDays, dryRun = false }) {
  const { rows } = await query(
    `SELECT id, name, email, language, parent_consent_email, parent_consent_token,
            parent_consent_requested_at, COALESCE(parent_consent_reminders, 0) AS reminders
       FROM users
      WHERE parental_consent_status = 'pending'
        AND parent_consent_email IS NOT NULL AND parent_consent_token IS NOT NULL
        AND parent_consent_requested_at IS NOT NULL
        AND COALESCE(parent_consent_reminders, 0) < $1`,
    [REMINDER_DAYS.length],
  )
  let due = 0; let sent = 0; let failed = 0; let skipped = 0
  for (const row of rows) {
    const stage = reminderDue(row.parent_consent_requested_at, row.reminders, ttlDays)
    if (!stage) continue
    due += 1
    if (dryRun) continue
    // Claim it first: another run at the same moment gets no row back.
    const claim = await query(
      `UPDATE users SET parent_consent_reminders = $2
        WHERE id = $1 AND parental_consent_status = 'pending'
          AND COALESCE(parent_consent_reminders, 0) = $3
        RETURNING id`,
      [row.id, stage, row.reminders],
    )
    if (claim.rowCount === 0) continue
    const to = String(row.parent_consent_email)
    if (/@test\.com$/i.test(to)) {
      console.log(`[parent consent reminder ${stage}] not emailed (@test.com): ${row.id}`)
      skipped += 1
      continue
    }
    const endsOn = new Date(new Date(row.parent_consent_requested_at).getTime() + ttlDays * DAY)
    const result = await sendParentConsentEmail({
      to, childName: row.name, childEmail: row.email, token: row.parent_consent_token, language: row.language,
      reminder: { last: stage === REMINDER_DAYS.length, endsOn },
    }).catch((error) => ({ sent: false, error: error.message }))
    if (result?.sent) {
      sent += 1
      await query('UPDATE users SET parent_consent_sent_at = now() WHERE id = $1', [row.id]).catch(() => {})
    } else {
      failed += 1
      await query('UPDATE users SET parent_consent_reminders = $2 WHERE id = $1 AND parent_consent_reminders = $3', [row.id, row.reminders, stage]).catch(() => {})
    }
  }
  return { due, sent, failed, skipped, dryRun }
}
