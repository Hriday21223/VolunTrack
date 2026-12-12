// Lifecycle emails (#1404), daily from .github/workflows/lifecycle-emails.yml.
//   - Unfinished sign-up: someone asked for a sign-up code 1–7 days ago and
//     never made the account. One reminder, never to someone who said they're
//     under 13. Sign-up rows are deleted 30 days after the last code.
//   - Getting started: a school or free club 3–30 days old, active, whose
//     main account has no students yet. One email per school.
// Each is claimed in the database before sending (a repeated run sends
// nothing twice) and handed back if the send fails. @test.com and child
// accounts are never emailed. Counts only leave this module.
import { query } from './db.js'
import { sendUnfinishedSignupEmail, sendGettingStartedEmail } from './email.js'
import { isChildEmail } from './childAccounts.js'
import { schoolActiveSql } from './schoolActive.js'

const mailable = (to) => to && !/@test\.com$/i.test(to) && !isChildEmail(to)

async function unfinishedSignups(dryRun) {
  await query("DELETE FROM signup_codes WHERE sent_at < now() - interval '30 days'").catch(() => {})
  const { rows } = await query(
    `SELECT sc.email, sc.kind, sc.language FROM signup_codes sc
      WHERE sc.nudge_ok AND sc.nudged_at IS NULL
        AND sc.sent_at < now() - interval '1 day' AND sc.sent_at > now() - interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM users u WHERE lower(u.email) = lower(sc.email))
      ORDER BY sc.sent_at LIMIT 200`,
  )
  const out = { due: 0, sent: 0, failed: 0, skipped: 0 }
  for (const row of rows) {
    if (!mailable(row.email)) { out.skipped += 1; continue }
    out.due += 1
    if (dryRun) continue
    const claim = await query('UPDATE signup_codes SET nudged_at = now() WHERE email = $1 AND nudged_at IS NULL RETURNING email', [row.email])
    if (claim.rowCount === 0) continue
    const result = await sendUnfinishedSignupEmail({ to: row.email, kind: row.kind, language: row.language }).catch((e) => ({ sent: false, error: e.message }))
    if (result?.sent) out.sent += 1
    else {
      out.failed += 1
      await query('UPDATE signup_codes SET nudged_at = NULL WHERE email = $1', [row.email]).catch(() => {})
    }
  }
  return out
}

async function gettingStarted(dryRun) {
  const { rows } = await query(
    `SELECT s.id, s.pin, s.plan, u.email, u.name, u.language
       FROM schools s
       JOIN LATERAL (
         SELECT email, name, language FROM users
          WHERE school_id = s.id AND role = 'school' ORDER BY created_at LIMIT 1
       ) u ON true
      WHERE s.getting_started_sent_at IS NULL
        AND s.created_at < now() - interval '3 days' AND s.created_at > now() - interval '30 days'
        AND ${schoolActiveSql('s')}
        AND NOT EXISTS (SELECT 1 FROM users st WHERE st.school_id = s.id AND st.role = 'student')
      ORDER BY s.created_at LIMIT 100`,
  )
  const out = { due: 0, sent: 0, failed: 0, skipped: 0 }
  for (const row of rows) {
    if (!mailable(row.email)) { out.skipped += 1; continue }
    out.due += 1
    if (dryRun) continue
    const claim = await query('UPDATE schools SET getting_started_sent_at = now() WHERE id = $1 AND getting_started_sent_at IS NULL RETURNING id', [row.id])
    if (claim.rowCount === 0) continue
    const result = await sendGettingStartedEmail({ to: row.email, name: row.name, language: row.language, schoolPin: row.pin, club: row.plan === 'club' })
      .catch((e) => ({ sent: false, error: e.message }))
    if (result?.sent) out.sent += 1
    else {
      out.failed += 1
      await query('UPDATE schools SET getting_started_sent_at = NULL WHERE id = $1', [row.id]).catch(() => {})
    }
  }
  return out
}

export async function runLifecycleEmails({ dryRun = false } = {}) {
  return {
    dryRun,
    unfinishedSignups: await unfinishedSignups(dryRun),
    gettingStarted: await gettingStarted(dryRun),
  }
}
