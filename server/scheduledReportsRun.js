// Scheduled report emails (#1870): the database side. The daily
// .github/workflows/scheduled-reports.yml posts to
// POST /api/scheduled-reports/internal/run (server/routes/scheduledReports.js).
//
// Recipients: a school's main account, plus co-admins who opted in
// (users.scheduled_reports_opt_in), at active schools with the
// `scheduled_reports` switch on and a schedule due today. A co-admin's report
// covers only their students (clubScope). One email per recipient per period,
// claimed in scheduled_report_sends before sending and handed back if the send
// fails. @test.com is logged, never emailed. Student names are in the email
// (the school's own staff), so each send is audited; the cron response holds
// counts only.
import { query } from './db.js'
import { schoolActiveSql } from './schoolActive.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { emailLang } from './emailStrings.js'
import { schoolProgress } from './routes/school.js'
import { clubScope } from './clubScope.js'
import { featureOnFor } from './featureAccess.js'
import { recordAudit, AUDIT } from './audit.js'
import { activeSchedule, isDue, periodKey, buildReport, renderReportEmail, REPORTS } from './scheduledReports.js'

const isTestAddress = (email) => /@test\.com$/i.test(String(email || '').trim())

function frontendUrl() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

/** Hours waiting for the school, per student (the Hours to check queue). */
async function pendingByStudent(schoolId) {
  const { rows } = await query(
    `SELECT u.id AS student_id, u.name, COUNT(*)::int AS entries
       FROM logs l JOIN users u ON u.id = l.user_id
      WHERE u.school_id = $1 AND u.role = 'student' AND l.verification_status IN ('none', 'pending')
      GROUP BY u.id, u.name`,
    [schoolId],
  )
  return rows.map((r) => ({ studentId: r.student_id, name: r.name, entries: r.entries }))
}

/** One recipient's report, reusing the school's data when given a cache. */
export async function reportFor(user, reports, cache = new Map()) {
  if (!cache.has(user.school_id)) {
    cache.set(user.school_id, Promise.all([
      reports.includes('pending') ? pendingByStudent(user.school_id) : [],
      schoolProgress(user.school_id),
    ]))
  }
  const [pending, progress] = await cache.get(user.school_id)
  const scope = await clubScope(user.id)
  return { report: buildReport({ reports, students: progress.students, pending, scope }), deadline: progress.deadline }
}

function auditSend(user, report, { sample = false, period = null } = {}) {
  if (!report.names) return
  recordAudit({ auth: { sub: user.id, role: user.role }, headers: {} }, {
    action: AUDIT.STUDENT_LIST_READ,
    schoolId: user.school_id,
    objectType: 'scheduled_report',
    objectId: period,
    meta: { names: report.names, reports: report.reports, sample },
  })
}

async function deliver(user, report, deadline, { sample = false } = {}) {
  const lang = emailLang(user.language)
  const { subject, html } = renderReportEmail({
    name: user.name, schoolName: user.school_name, report, deadline, lang, sample,
    site: frontendUrl(), footerHtml: emailFooterHtml(lang),
  })
  if (isTestAddress(user.email)) {
    console.log(`[test address] scheduled report not emailed (@test.com), ${report.names} names`)
    return { sent: true, logged: true }
  }
  return sendEmail({ priority: 'low', to: user.email, subject, html }).catch(() => ({ sent: false }))
}

export async function findRecipients() {
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.language, u.role, s.id AS school_id, s.name AS school_name, s.report_schedule
       FROM users u JOIN schools s ON s.id = u.school_id
      WHERE s.report_schedule IS NOT NULL AND u.email IS NOT NULL
        AND (u.role = 'school' OR (u.role = 'school_staff' AND u.scheduled_reports_opt_in))
        AND u.access_level IS DISTINCT FROM 'billing'
        AND u.paused_at IS NULL AND u.inactive_at IS NULL
        AND ${schoolActiveSql('s')}
      ORDER BY s.id, u.id`,
  )
  return rows
}

async function claim(user, period) {
  const { rowCount } = await query(
    'INSERT INTO scheduled_report_sends (school_id, user_id, period) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
    [user.school_id, user.id, period],
  )
  return rowCount === 1
}

async function handBack(user, period) {
  await query('DELETE FROM scheduled_report_sends WHERE school_id = $1 AND user_id = $2 AND period = $3', [user.school_id, user.id, period]).catch(() => {})
}

/** The daily run. Returns counts only (it lands in a public Actions log). */
export async function runScheduledReports({ dryRun = false, now = new Date() } = {}) {
  const all = await findRecipients()
  const switchOn = new Map()
  const due = []
  for (const u of all) {
    const schedule = activeSchedule(u.report_schedule)
    if (!schedule || !isDue(schedule, now)) continue
    if (!switchOn.has(u.school_id)) switchOn.set(u.school_id, await featureOnFor(u.id, 'scheduled_reports'))
    if (!switchOn.get(u.school_id)) continue
    due.push({ u, schedule, period: periodKey(schedule, now) })
  }
  if (dryRun) {
    return { eligible: due.length, schools: new Set(due.map((d) => d.u.school_id)).size }
  }
  // Rows older than about a year aren't needed to stop a repeat.
  await query(`DELETE FROM scheduled_report_sends WHERE sent_at < now() - interval '400 days'`).catch(() => {})
  const cache = new Map()
  const out = { eligible: due.length, sent: 0, emailed: 0, logged: 0, skipped: 0, failed: 0 }
  for (const { u, schedule, period } of due) {
    try {
      if (!(await claim(u, period))) { out.skipped += 1; continue }
      const { report, deadline } = await reportFor(u, schedule.reports, cache)
      const result = await deliver(u, report, deadline)
      if (result.sent !== true) { await handBack(u, period); out.failed += 1; continue }
      auditSend(u, report, { period })
      out.sent += 1
      if (result.logged) out.logged += 1
      else out.emailed += 1
    } catch (error) {
      console.error('scheduled report failed:', error.message)
      await handBack(u, period)
      out.failed += 1
    }
  }
  return out
}

/** "Send me a sample now": only to the signed-in adviser, never claimed. */
export async function sendSample(userId) {
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.language, u.role, s.id AS school_id, s.name AS school_name, s.report_schedule
       FROM users u JOIN schools s ON s.id = u.school_id
      WHERE u.id = $1 AND u.role IN ('school', 'school_staff')`,
    [userId],
  )
  const u = rows[0]
  if (!u || !u.email) return { error: 'Your account has no email address.' }
  const reports = activeSchedule(u.report_schedule)?.reports || REPORTS
  const { report, deadline } = await reportFor(u, reports)
  const result = await deliver(u, report, deadline, { sample: true })
  if (result.sent !== true) return { error: 'Could not send the email. Please try again later.' }
  auditSend(u, report, { sample: true })
  return { sent: true }
}
