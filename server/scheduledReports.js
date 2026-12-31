// Scheduled report emails for school advisers (#1870). Pure: no database, so
// tests/scheduledReports.test.js covers it. The runner that reads the
// database, claims and sends is server/scheduledReportsRun.js.
//
// A school's main account picks which reports go out (pending approvals,
// students below the hours requirement, seniors at risk), weekly or monthly,
// and the weekday. Weekly = that weekday each week (weeks start Monday, UTC);
// monthly = the first such weekday of the month. A run up to GRACE_DAYS after
// the day still sends, so one missed daily run catches up; the claim per
// school, recipient and period stops a second send.
import { et } from './emailStrings.js'
import { escapeHtml } from './html.js'
import { gradeKey } from './requirements.js'

export const REPORTS = ['pending', 'below', 'seniors']
export const FREQUENCIES = ['weekly', 'monthly']
export const GRACE_DAYS = 2
// Names listed per report; the rest are counted ("…and 12 more").
export const MAX_NAMES = 25

const DAY = 24 * 60 * 60 * 1000
const ymd = (d) => d.toISOString().slice(0, 10)
const utcDay = (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
const round = (n) => Math.round((Number(n) || 0) * 10) / 10

/** A schedule from a request or the database → { schedule } | { error }. */
export function readSchedule(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Send the reports, how often and the day.' }
  const reports = input.reports ?? []
  if (!Array.isArray(reports) || reports.length > REPORTS.length * 2) return { error: 'Pick reports from the list.' }
  if (reports.some((r) => !REPORTS.includes(r))) return { error: 'Pick reports from the list.' }
  const frequency = input.frequency ?? 'weekly'
  if (!FREQUENCIES.includes(frequency)) return { error: 'Pick weekly or monthly.' }
  const weekday = input.weekday ?? 1
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return { error: 'Pick a day of the week.' }
  return { schedule: { reports: REPORTS.filter((r) => reports.includes(r)), frequency, weekday } }
}

/** The stored schedule, or null when it's off or unreadable. */
export function activeSchedule(stored) {
  const { schedule } = readSchedule(stored || null)
  return schedule && schedule.reports.length > 0 ? schedule : null
}

/** This period's send day (UTC Date) for the period `now` is in. */
export function scheduledDay(schedule, now = new Date()) {
  const today = utcDay(now)
  if (schedule.frequency === 'monthly') {
    const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
    first.setUTCDate(1 + ((schedule.weekday - first.getUTCDay() + 7) % 7))
    return first
  }
  const monday = new Date(today)
  monday.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7))
  monday.setUTCDate(monday.getUTCDate() + ((schedule.weekday + 6) % 7))
  return monday
}

/** The key a send is claimed under: 'w:<send day>' or 'm:<YYYY-MM>'. */
export function periodKey(schedule, now = new Date()) {
  const day = scheduledDay(schedule, now)
  return schedule.frequency === 'monthly' ? `m:${ymd(day).slice(0, 7)}` : `w:${ymd(day)}`
}

/** Due today: the period's send day was today or up to GRACE_DAYS ago. */
export function isDue(schedule, now = new Date()) {
  if (!schedule || !schedule.reports?.length) return false
  const late = Math.round((utcDay(now) - scheduledDay(schedule, now)) / DAY)
  return late >= 0 && late <= GRACE_DAYS
}

export const isSenior = (grade) => gradeKey(grade) === '12'

const named = (list, pick) => ({ list: list.slice(0, MAX_NAMES).map(pick), more: Math.max(0, list.length - MAX_NAMES) })

/**
 * The report for one recipient. `students` are schoolProgress() rows
 * ({ id, name, grade, target, remaining }); `pending` rows are
 * { studentId, name, entries } for hours waiting for the school. `scope`
 * (a co-admin's Set of student ids, or null) limits both.
 */
export function buildReport({ reports, students = [], pending = [], scope = null }) {
  const mine = (id) => !scope || scope.has(String(id))
  const out = { reports: REPORTS.filter((r) => reports.includes(r)), names: 0 }
  if (out.reports.includes('pending')) {
    const rows = pending.filter((p) => mine(p.studentId)).sort((a, b) => b.entries - a.entries || String(a.name).localeCompare(String(b.name)))
    out.pending = { entries: rows.reduce((n, r) => n + r.entries, 0), students: rows.length, ...named(rows, (r) => ({ name: r.name, entries: r.entries })) }
    out.names += out.pending.list.length
  }
  const own = students.filter((s) => mine(s.id))
  const short = own.filter((s) => s.target && s.remaining > 0).sort((a, b) => b.remaining - a.remaining || String(a.name).localeCompare(String(b.name)))
  if (out.reports.includes('below')) {
    out.below = { withGoal: own.filter((s) => s.target).length, behind: short.length, ...named(short, (s) => ({ name: s.name, remaining: round(s.remaining) })) }
    out.names += out.below.list.length
  }
  if (out.reports.includes('seniors')) {
    const seniors = short.filter((s) => isSenior(s.grade))
    out.seniors = { atRisk: seniors.length, seniors: own.filter((s) => isSenior(s.grade)).length, ...named(seniors, (s) => ({ name: s.name, remaining: round(s.remaining) })) }
    out.names += out.seniors.list.length
  }
  return out
}

/** Subject and HTML for one recipient. Every name and the school are escaped. */
export function renderReportEmail({ name, schoolName, report: r, lang = 'en', site, footerHtml = '', sample = false, deadline = null }) {
  const t = (text, vars) => et(lang, text, vars)
  const school = escapeHtml(schoolName)
  const subject = sample ? t('{school}: sample report', { school: schoolName }) : t('{school}: your scheduled report', { school: schoolName })
  const button = (href, label) => `<a href="${href}" style="display:inline-block;margin:4px 8px 4px 0;padding:10px 16px;border-radius:8px;background:#2e7d32;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(label)}</a>`
  const list = (items, line, more) => (items.length
    ? `<ul>${items.map((x) => `<li>${line(x)}</li>`).join('')}${more ? `<li>${t('…and {n} more', { n: more })}</li>` : ''}</ul>`
    : '')
  const parts = [
    `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>`,
    `<p>${sample ? t('This is a sample of your report for {school}. Only you got it.', { school }) : t('Here’s your scheduled report for {school}.', { school })}</p>`,
  ]
  if (r.pending) {
    parts.push(`<h3>${t('Hours waiting for your approval')}</h3>`)
    parts.push(`<p>${r.pending.entries ? t('{entries} entries from {students} students are waiting for you.', { entries: r.pending.entries, students: r.pending.students }) : t('Nothing is waiting for your approval.')}</p>`)
    parts.push(list(r.pending.list, (x) => t('{name}: {n} entries', { name: escapeHtml(x.name), n: x.entries }), r.pending.more))
    if (r.pending.entries) parts.push(`<p>${button(`${site}/school/dashboard/students/review`, t('Review hours'))}</p>`)
  }
  if (r.below) {
    parts.push(`<h3>${t('Students below the hours requirement')}</h3>`)
    parts.push(`<p>${r.below.withGoal
      ? (deadline
        ? t('{behind} of {total} students are still short of your hour requirement (due {date}).', { behind: r.below.behind, total: r.below.withGoal, date: escapeHtml(String(deadline).slice(0, 10)) })
        : t('{behind} of {total} students are still short of your hour requirement.', { behind: r.below.behind, total: r.below.withGoal }))
      : t('You haven’t set an hour requirement yet, so we can’t tell who is behind. You can set one under School setup → Requirements.')}</p>`)
    parts.push(list(r.below.list, (x) => t('{name}: {n} hours to go', { name: escapeHtml(x.name), n: x.remaining }), r.below.more))
    if (r.below.behind) parts.push(`<p>${button(`${site}/school/dashboard/students/progress`, t('See student progress'))}</p>`)
  }
  if (r.seniors) {
    parts.push(`<h3>${t('Seniors at risk of missing the graduation requirement')}</h3>`)
    parts.push(`<p>${r.seniors.atRisk ? t('{n} seniors are still short of the hour requirement.', { n: r.seniors.atRisk }) : t('No seniors are short of the hour requirement.')}</p>`)
    parts.push(list(r.seniors.list, (x) => t('{name}: {n} hours to go', { name: escapeHtml(x.name), n: x.remaining }), r.seniors.more))
    if (r.seniors.atRisk) parts.push(`<p>${button(`${site}/school/dashboard/students/graduation`, t('See the graduation list'))}</p>`)
  }
  parts.push(`<p style="font-size:12px;color:#888">${t('Student names in this email are for your school’s staff only. Please don’t forward it.')} ${t('You can change or stop these reports in VolunTrack.')}</p>`)
  parts.push(footerHtml)
  return { subject, html: parts.join('') }
}
