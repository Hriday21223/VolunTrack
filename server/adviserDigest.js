// Weekly adviser email (#527) — every Monday, each school's admins and
// co-advisers get one summary: documents waiting for their review, transfer
// requests, students behind on their hour requirement, and the hours logged
// in the past week. Driven by .github/workflows/adviser-digest.yml through
// POST /api/adviser-digest/internal/run (server/routes/adviserDigest.js).
//
// Only active schools (a free club, or a paid school) with at least one
// student. Once per adviser per week: adviser_digest_sends (user_id,
// week_start) is claimed before sending. Skips adviser_digest_opt_out and
// @test.com. Names of students are never in the email — only counts.
import { query } from './db.js'
import { schoolActiveSql } from './schoolActive.js'
import { sendEmail, emailFooterHtml, emailApiBase } from './email.js'
import { escapeHtml } from './html.js'
import { et, emailLang } from './emailStrings.js'
import { ensureDigestUnsubToken } from './digest.js'
import { schoolProgress } from './routes/school.js'
import { policyForSchool } from './policy.js'
import { placeApproved } from './requirements.js'
import { completionsThisWeek } from './goalReached.js'
import { withPartnerPlaces } from './partners.js'
import { clubScope } from './clubScope.js'

export const SEND_BATCH = 5

function frontendUrl() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

const round = (n) => Math.round((Number(n) || 0) * 10) / 10

/** Monday (UTC) of the week `now` is in, as YYYY-MM-DD. */
export function weekStart(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

/**
 * Counts for one school. `scope` (from clubScope) limits them to a co-admin's
 * own students (#980): a counselor with a caseload, or club-only adviser, gets
 * the numbers their dashboard shows, not the whole school's. Transfer
 * requests stay school-wide, as they are in the app.
 */
export async function schoolSummary(schoolId, scope = null) {
  const ids = scope ? [...scope] : null
  const mine = (col) => (ids ? ` AND ${col} = ANY($2::text[])` : '')
  const args = (extra = []) => (ids ? [schoolId, ids, ...extra] : [schoolId, ...extra])
  const [{ rows: docs }, { rows: transfers }, { rows: week }, progress, finished] = await Promise.all([
    query(`SELECT COUNT(*)::int AS n FROM pdf_uploads WHERE school_id = $1 AND status = 'pending'${mine('user_id')}`, args()),
    query(`SELECT COUNT(*)::int AS n FROM school_transfers WHERE to_school_id = $1 AND status = 'pending'`, [schoolId]),
    query(
      `SELECT COALESCE(SUM(l.hours), 0)::float AS hours, COUNT(DISTINCT l.user_id)::int AS students
         FROM logs l JOIN users u ON u.id = l.user_id
        WHERE u.school_id = $1 AND u.role = 'student'
          AND COALESCE(l.verification_status, 'none') <> 'rejected'
          AND l.created_at >= now() - interval '7 days'${mine('l.user_id')}`,
      args(),
    ),
    schoolProgress(schoolId),
    ids
      ? query(`SELECT COUNT(*)::int AS n FROM requirement_completions WHERE school_id = $1 AND user_id = ANY($2::text[]) AND reached_at >= now() - interval '7 days'`, [schoolId, ids]).then((r) => r.rows[0]?.n || 0)
      : completionsThisWeek(schoolId),
  ])
  // Entries from places off the school's approved list (#591), not yet checked.
  let offList = 0
  const target = await policyForSchool(schoolId)
  if (target) target.policy = await withPartnerPlaces(target.policy, target.organizationId)
  if (target?.policy?.logRules?.approvedPlaces?.length) {
    const { rows } = await query(
      `SELECT l.org_name FROM logs l JOIN users u ON u.id = l.user_id
        WHERE u.school_id = $1 AND u.role = 'student' AND l.verification_status IN ('none', 'pending')${mine('l.user_id')}`,
      args(),
    )
    offList = rows.filter((r) => !placeApproved(target.policy, r.org_name)).length
  }
  const students = scope ? progress.students.filter((st) => scope.has(String(st.id))) : progress.students
  const withGoal = students.filter((s) => s.target)
  return {
    pendingDocs: docs[0].n,
    pendingTransfers: transfers[0].n,
    offList,
    weekHours: round(week[0].hours),
    weekStudents: week[0].students,
    students: students.length,
    withGoal: withGoal.length,
    behind: withGoal.filter((s) => s.remaining > 0).length,
    // Students who first met the requirement in the past 7 days (#607).
    finished,
    deadline: progress.deadline,
    scoped: Boolean(scope),
  }
}

export function renderAdviserEmail({ name, schoolName, summary: s, unsubToken, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const site = frontendUrl()
  const todo = []
  if (s.pendingDocs) todo.push(t('Documents waiting for your review: {n}', { n: s.pendingDocs }))
  if (s.pendingTransfers) todo.push(t('Transfer requests to accept or decline: {n}', { n: s.pendingTransfers }))
  if (s.offList) todo.push(t('Entries from places not on your approved list, to check: {n}', { n: s.offList }))
  const subject = todo.length
    ? `${schoolName}: ${todo[0]}${todo.length > 1 ? t(' and more') : ''}`
    : t('{school}: your week on VolunTrack', { school: schoolName })

  const lines = [
    `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>`,
    `<p>${s.scoped ? t('Here’s your students at {school} this week.', { school: escapeHtml(schoolName) }) : t('Here’s {school} this week.', { school: escapeHtml(schoolName) })}</p>`,
    '<ul>',
    ...todo.map((x) => `<li><strong>${escapeHtml(x)}</strong></li>`),
    `<li>${t('Students who logged hours in the past 7 days: {students}. Hours logged: {hours}.', { students: s.weekStudents, hours: s.weekHours })}</li>`,
    s.withGoal
      ? `<li>${s.deadline
        ? t('{behind} of {total} students are still short of your hour requirement (due {date}).', { behind: s.behind, total: s.withGoal, date: escapeHtml(String(s.deadline).slice(0, 10)) })
        : t('{behind} of {total} students are still short of your hour requirement.', { behind: s.behind, total: s.withGoal })}</li>`
      : `<li>${t('You haven’t set an hour requirement yet, so we can’t tell who is behind. You can set one under School setup → Requirements.')}</li>`,
    s.finished
      ? `<li>🎉 ${t('Students who met your hour requirement this week: {n}.', { n: s.finished })}</li>`
      : '',
    '</ul>',
  ]
  if (s.behind) lines.push(`<p>${t('You can send the students who are behind a reminder from the Students tab.')}</p>`)
  const button = (href, label) => `<a href="${href}" style="display:inline-block;margin:4px 8px 4px 0;padding:10px 16px;border-radius:8px;background:#2e7d32;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(label)}</a>`
  const stop = `<a href="${emailApiBase()}/api/adviser-digest/unsubscribe/${unsubToken}">${t('Stop these emails')}</a>`
  const html = [
    ...lines,
    `<p>${button(`${site}/school/dashboard/students/progress`, t('Open your dashboard'))}${s.offList ? button(`${site}/school/dashboard/students/review`, t('Hours to check')) : ''}</p>`,
    `<p style="font-size:12px;color:#888">${t('You get this every Monday as an adviser at {school}. {stop} or turn them off in Settings.', { school: escapeHtml(schoolName), stop })}</p>`,
    emailFooterHtml(lang),
  ].join('')
  return { subject, html }
}

/** Advisers to email this week, grouped by school. */
export async function findAdvisers(week, { only = null } = {}) {
  const params = [week]
  let onlyClause = ''
  if (only) {
    params.push(only)
    onlyClause = `AND u.id = ANY($${params.length})`
  }
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.language, s.id AS school_id, s.name AS school_name
       FROM users u JOIN schools s ON s.id = u.school_id
      WHERE u.role IN ('school', 'school_staff') AND u.email IS NOT NULL
        AND NOT u.adviser_digest_opt_out
        AND LOWER(u.email) NOT LIKE '%@test.com'
        AND ${schoolActiveSql('s')}
        AND EXISTS (SELECT 1 FROM users st WHERE st.school_id = s.id AND st.role = 'student')
        AND NOT EXISTS (SELECT 1 FROM adviser_digest_sends d WHERE d.user_id = u.id AND d.week_start = $1)
        ${onlyClause}
      ORDER BY s.id, u.id`,
    params,
  )
  return rows
}

async function claim(userId, week) {
  const { rowCount } = await query(
    'INSERT INTO adviser_digest_sends (user_id, week_start) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, week],
  )
  return rowCount === 1
}

// --- Weekly district email (#707) -------------------------------------------
// The organization account gets one Monday summary across its schools:
// hours in the past 7 days, students behind per school, and entries still
// waiting for review. Counts only, never names. Same claim table, opt-out and
// unsubscribe link as the adviser email.

export async function orgSummary(orgId) {
  const { rows: schools } = await query(
    `SELECT s.id, s.name FROM schools s
      WHERE s.organization_id = $1 AND ${schoolActiveSql('s')}
        AND EXISTS (SELECT 1 FROM users st WHERE st.school_id = s.id AND st.role = 'student')
      ORDER BY s.name`,
    [orgId],
  )
  const per = []
  for (const sch of schools) {
    const [{ rows: week }, { rows: waiting }, progress] = await Promise.all([
      query(
        `SELECT COALESCE(SUM(l.hours), 0)::float AS hours FROM logs l JOIN users u ON u.id = l.user_id
          WHERE u.school_id = $1 AND u.role = 'student' AND COALESCE(l.verification_status, 'none') <> 'rejected'
            AND l.created_at >= now() - interval '7 days'`,
        [sch.id],
      ),
      query(
        `SELECT COUNT(*)::int AS n FROM logs l JOIN users u ON u.id = l.user_id
          WHERE u.school_id = $1 AND u.role = 'student' AND l.verification_status IN ('none', 'pending')`,
        [sch.id],
      ),
      schoolProgress(sch.id),
    ])
    const withGoal = progress.students.filter((st) => st.target)
    per.push({
      name: sch.name,
      weekHours: round(week[0].hours),
      waiting: waiting[0].n,
      withGoal: withGoal.length,
      behind: withGoal.filter((st) => st.remaining > 0).length,
    })
  }
  return {
    schools: per,
    weekHours: round(per.reduce((n, s) => n + s.weekHours, 0)),
    waiting: per.reduce((n, s) => n + s.waiting, 0),
    behind: per.reduce((n, s) => n + s.behind, 0),
  }
}

export function renderOrgEmail({ name, orgName, summary: s, unsubToken, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const site = frontendUrl()
  const subject = t('{org}: {hours} hours logged across your schools this week', { org: orgName, hours: s.weekHours })
  const cell = 'padding:6px 8px;border-top:1px solid #eee'
  const rows = s.schools.map((sch) => `<tr>
      <td style="${cell}">${escapeHtml(sch.name)}</td>
      <td style="${cell};text-align:right">${sch.weekHours}</td>
      <td style="${cell};text-align:right">${sch.withGoal ? t('{behind} of {total}', { behind: sch.behind, total: sch.withGoal }) : '—'}</td>
      <td style="${cell};text-align:right">${sch.waiting}</td>
    </tr>`).join('')
  const stop = `<a href="${emailApiBase()}/api/adviser-digest/unsubscribe/${unsubToken}">${t('Stop these emails')}</a>`
  const html = [
    `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>`,
    `<p>${t('Here’s {org} this week: {hours} hours logged in the past 7 days. Students still short of their requirement: {behind}. Entries waiting for review: {waiting}.', { org: escapeHtml(orgName), hours: `<strong>${s.weekHours}</strong>`, behind: `<strong>${s.behind}</strong>`, waiting: `<strong>${s.waiting}</strong>` })}</p>`,
    `<table style="border-collapse:collapse;font-size:14px;width:100%;max-width:560px">
      <tr style="text-align:left;color:#555"><th style="padding:6px 8px">${t('School')}</th><th style="padding:6px 8px;text-align:right">${t('Hours this week')}</th><th style="padding:6px 8px;text-align:right">${t('Behind')}</th><th style="padding:6px 8px;text-align:right">${t('Waiting for review')}</th></tr>
      ${rows}
    </table>`,
    `<p style="font-size:12px;color:#888">${t('Counts only: no student names are in this email. “Behind” counts students short of their school’s hour requirement.')}</p>`,
    `<p><a href="${site}/organization/dashboard/hours" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#2e7d32;color:#ffffff;text-decoration:none;font-weight:600">${t('Open your dashboard')}</a></p>`,
    `<p style="font-size:12px;color:#888">${t('You get this every Monday for {org}. {stop} or turn them off in Settings.', { org: escapeHtml(orgName), stop })}</p>`,
    emailFooterHtml(lang),
  ].join('')
  return { subject, html }
}

export async function findOrgAccounts(week, { only = null } = {}) {
  const params = [week]
  let onlyClause = ''
  if (only) { params.push(only); onlyClause = `AND u.id = ANY($${params.length})` }
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.language, o.id AS org_id, o.name AS org_name
       FROM users u JOIN organizations o ON o.id = u.organization_id
      WHERE u.role = 'org' AND u.email IS NOT NULL AND NOT u.adviser_digest_opt_out
        AND u.access_level IS DISTINCT FROM 'billing'
        AND LOWER(u.email) NOT LIKE '%@test.com'
        AND EXISTS (SELECT 1 FROM schools s WHERE s.organization_id = o.id)
        AND NOT EXISTS (SELECT 1 FROM adviser_digest_sends d WHERE d.user_id = u.id AND d.week_start = $1)
        ${onlyClause}
      ORDER BY o.id, u.id`,
    params,
  )
  return rows
}

async function runOrgDigest(week, { dryRun, only }) {
  const orgs = await findOrgAccounts(week, { only })
  if (dryRun) return { wouldSend: orgs.length, orgs: orgs.map((o) => o.id) }
  let sent = 0
  let emailed = 0
  for (const o of orgs) {
    try {
      if (!(await claim(o.id, week))) continue
      const summary = await orgSummary(o.org_id)
      if (summary.schools.length === 0) continue
      const unsubToken = await ensureDigestUnsubToken(o.id)
      const { subject, html } = renderOrgEmail({ name: o.name, orgName: o.org_name, summary, unsubToken, lang: emailLang(o.language) })
      const result = await sendEmail({ priority: 'low', to: o.email, subject, html, unsubscribeUrl: `${emailApiBase()}/api/adviser-digest/unsubscribe/${unsubToken}` }).catch(() => ({ sent: false }))
      sent += 1
      if (result.sent === true) emailed += 1
    } catch (error) {
      console.error('district digest failed:', error.message)
    }
  }
  return { eligible: orgs.length, sent, emailed }
}

/** One run for this week. dryRun reports counts and ids only (it lands in an Actions log). */
export async function runAdviserDigest({ dryRun = false, only = null, now = new Date() } = {}) {
  const week = weekStart(now)
  const advisers = await findAdvisers(week, { only })
  const districts = await runOrgDigest(week, { dryRun, only })
  if (dryRun) return { week, wouldSend: advisers.length, advisers: advisers.map((a) => a.id), districts }
  const summaries = new Map()
  let sent = 0
  let emailed = 0
  let skipped = 0
  for (let i = 0; i < advisers.length; i += SEND_BATCH) {
    const batch = advisers.slice(i, i + SEND_BATCH)
    const results = await Promise.all(batch.map(async (a) => {
      try {
        if (!(await claim(a.id, week))) return { status: 'skipped' }
        // A co-admin limited to some students gets their own numbers (#980);
        // everyone else shares the school's, worked out once.
        const scope = await clubScope(a.id)
        let summary
        if (scope) summary = await schoolSummary(a.school_id, scope)
        else {
          if (!summaries.has(a.school_id)) summaries.set(a.school_id, schoolSummary(a.school_id))
          summary = await summaries.get(a.school_id)
        }
        const unsubToken = await ensureDigestUnsubToken(a.id)
        const { subject, html } = renderAdviserEmail({ name: a.name, schoolName: a.school_name, summary, unsubToken, lang: emailLang(a.language) })
        const unsubscribeUrl = `${emailApiBase()}/api/adviser-digest/unsubscribe/${unsubToken}`
        const result = await sendEmail({ priority: 'low', to: a.email, subject, html, unsubscribeUrl }).catch(() => ({ sent: false }))
        return { status: 'sent', emailed: result.sent === true }
      } catch (error) {
        console.error('adviser digest failed:', error.message)
        return { status: 'failed' }
      }
    }))
    for (const r of results) {
      if (r.status === 'sent') { sent += 1; if (r.emailed) emailed += 1 } else skipped += 1
    }
  }
  return { week, eligible: advisers.length, sent, emailed, skipped, districts }
}
