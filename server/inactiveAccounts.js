// Inactive accounts (#1170). An account nobody has used for INACTIVE_MONTHS
// (users.last_active_at, written by noteActivity() in auth.js on signed-in
// requests) is warned by email WARN_DAYS[0] days and WARN_DAYS[1] days before,
// then marked inactive (users.inactive_at): sign-in and every session are
// refused with ACCOUNT_INACTIVE_MESSAGE. Only a VolunTrack admin (Find a user
// → Make active) or, for a student, an admin or co-admin of their school
// (Students → Student list) can make it active again. Nothing is deleted.
//
// Run daily by .github/workflows/inactive-accounts.yml through
// POST /api/admin/summary/internal/inactive-accounts. Each step is claimed in
// one conditional UPDATE, so a repeated run sends nothing twice. Using the
// account at any time before it's marked clears the warnings.
//
// Left alone: admins, paused accounts, under-13s still waiting on a parent
// (deleted on their own), and the live-check robot. @test.com accounts go
// through the steps but are never emailed.
import { query } from './db.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { escapeHtml } from './html.js'
import { et, emailDate } from './emailStrings.js'
import { endSessions, forgetSessionState } from './auth.js'

export const INACTIVE_MONTHS = 18
export const WARN_DAYS = [30, 7]
export const MAX_PER_STEP = 500
const SEND_BATCH = 5

const frontendUrl = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')

// When an account goes inactive: INACTIVE_MONTHS after it was last used, but
// never sooner than the first warning's notice. Pure, for tests.
export function inactiveDeadline(lastActive, now = new Date()) {
  const due = new Date(lastActive)
  due.setUTCMonth(due.getUTCMonth() + INACTIVE_MONTHS)
  const earliest = new Date(now.getTime() + WARN_DAYS[0] * 86_400_000)
  return due > earliest ? due : earliest
}

const LEFT_ALONE_SQL = `
  u.role <> 'admin' AND u.inactive_at IS NULL AND u.paused_at IS NULL
  AND (u.parental_consent_status IS NULL OR u.parental_consent_status <> 'pending')
  AND lower(u.email) <> $1`

// The warning email, in the account's language. Pure, for tests.
export function warningEmail({ name, email, language, deadline }) {
  const t = (text, vars) => et(language, text, vars)
  const date = emailDate(language, new Date(deadline), true)
  return {
    subject: t('Your VolunTrack account will be marked inactive on {date}', { date }),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || 'there') })}</p>
<p>${t('Nobody has signed in to your VolunTrack account ({email}) for a long time.', { email: escapeHtml(email) })}</p>
<p>${t('If nobody signs in by {date}, it will be marked inactive. After that, to use it again you’ll need to contact us, or your school if you’re linked to one, to make it active. Nothing in it is deleted.', { date })}</p>
<p>${t('To keep it active, just sign in before then.')}</p>
<p><a href="${frontendUrl()}/login">${t('Sign in to VolunTrack')}</a></p>
${emailFooterHtml(language)}`,
  }
}

// The note sent when an admin makes it active again. Pure, for tests.
export function reactivatedEmail({ name, language }) {
  const t = (text, vars) => et(language, text, vars)
  return {
    subject: t('Your VolunTrack account is active again'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || 'there') })}</p>
<p>${t('Your VolunTrack account is active again. You can sign in as usual.')}</p>
<p><a href="${frontendUrl()}/login">${t('Sign in to VolunTrack')}</a></p>
${emailFooterHtml(language)}`,
  }
}

const mailable = (email) => email && !String(email).toLowerCase().endsWith('@test.com')

async function inBatches(rows, fn) {
  let sent = 0
  for (let i = 0; i < rows.length; i += SEND_BATCH) {
    const results = await Promise.all(rows.slice(i, i + SEND_BATCH).map((r) => fn(r).catch(() => false)))
    sent += results.filter(Boolean).length
  }
  return sent
}

/** One run. Answers counts only: the response lands in a public Actions log. */
export async function runInactiveAccounts({ dryRun = false } = {}) {
  const robot = String(process.env.MONITOR_EMAIL || '').trim().toLowerCase()
  const months = `${INACTIVE_MONTHS} months`

  if (dryRun) {
    const { rows: [c] } = await query(
      `SELECT
         COUNT(*) FILTER (WHERE COALESCE(u.inactive_warning_stage, 0) = 0 AND u.last_active_at <= now() - interval '${months}' + interval '${WARN_DAYS[0]} days')::int AS first,
         COUNT(*) FILTER (WHERE u.inactive_warning_stage = 1 AND u.inactive_deadline <= now() + interval '${WARN_DAYS[1]} days')::int AS second,
         COUNT(*) FILTER (WHERE u.inactive_warning_stage = 2 AND u.inactive_deadline <= now())::int AS marked
       FROM users u WHERE ${LEFT_ALONE_SQL}`,
      [robot],
    )
    return { dryRun: true, firstWarnings: c.first, secondWarnings: c.second, markedInactive: c.marked }
  }

  // 1. First warning: the deadline is set here and doesn't move.
  const { rows: first } = await query(
    `UPDATE users u SET inactive_warning_stage = 1,
            inactive_deadline = GREATEST(u.last_active_at + interval '${months}', now() + interval '${WARN_DAYS[0]} days')
      WHERE u.id IN (
        SELECT u.id FROM users u
         WHERE ${LEFT_ALONE_SQL} AND COALESCE(u.inactive_warning_stage, 0) = 0
           AND u.last_active_at <= now() - interval '${months}' + interval '${WARN_DAYS[0]} days'
         LIMIT ${MAX_PER_STEP})
        AND COALESCE(u.inactive_warning_stage, 0) = 0
      RETURNING u.id, u.name, u.email, u.language, u.inactive_deadline`,
    [robot],
  )
  // 2. Last warning, a week before.
  const { rows: second } = await query(
    `UPDATE users u SET inactive_warning_stage = 2
      WHERE u.id IN (
        SELECT u.id FROM users u
         WHERE ${LEFT_ALONE_SQL} AND u.inactive_warning_stage = 1
           AND u.inactive_deadline <= now() + interval '${WARN_DAYS[1]} days'
         LIMIT ${MAX_PER_STEP})
        AND u.inactive_warning_stage = 1
      RETURNING u.id, u.name, u.email, u.language, u.inactive_deadline`,
    [robot],
  )
  // 3. Inactive: warned twice and the day has come.
  const { rows: marked } = await query(
    `UPDATE users u SET inactive_at = now()
      WHERE u.id IN (
        SELECT u.id FROM users u
         WHERE ${LEFT_ALONE_SQL} AND u.inactive_warning_stage = 2 AND u.inactive_deadline <= now()
         LIMIT ${MAX_PER_STEP})
        AND u.inactive_at IS NULL AND u.inactive_warning_stage = 2
      RETURNING u.id`,
    [robot],
  )
  for (const r of marked) await endSessions(r.id).catch((e) => console.error('inactive sign-out failed:', e.message))

  const warn = (r) => (mailable(r.email)
    ? sendEmail({ to: r.email, ...warningEmail({ name: r.name, email: r.email, language: r.language, deadline: r.inactive_deadline }) }).then((x) => x?.sent === true)
    : Promise.resolve(false))
  const emailed = await inBatches([...first, ...second], warn)
  return { firstWarnings: first.length, secondWarnings: second.length, markedInactive: marked.length, emailed }
}

// Make an inactive account active again (an admin, or the student's school).
// Returns false when it wasn't inactive. Counts as activity, so the 18 months
// start again. The person is told by email.
export async function reactivateAccount(userId) {
  const { rows: [u] } = await query(
    `UPDATE users SET inactive_at = NULL, inactive_warning_stage = NULL, inactive_deadline = NULL, last_active_at = now()
      WHERE id = $1 AND inactive_at IS NOT NULL
      RETURNING id, name, email, language`,
    [String(userId)],
  )
  if (!u) return false
  forgetSessionState(u.id)
  if (mailable(u.email)) {
    sendEmail({ to: u.email, ...reactivatedEmail({ name: u.name, language: u.language }) })
      .catch((error) => console.error('reactivated notice failed:', error.message))
  }
  return true
}
