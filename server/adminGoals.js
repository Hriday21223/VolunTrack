import { query } from './db.js'

// Monthly goals (#1270): the main admin sets targets for the month (Chicago
// months), and everyone sees progress on the Today page and the main admin in
// the Monday summary. Stored as one site_settings row: { "YYYY-MM": { … } }.
export const GOALS_KEY = 'admin_monthly_goals'
export const GOAL_METRICS = {
  schools: 'New schools',
  organizations: 'New organizations',
  signups: 'Sign-ups',
  hours: 'Hours logged',
}
const MAX_TARGET = 1_000_000

// The current month in Chicago, as YYYY-MM.
export function chicagoMonth(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit' }).formatToParts(now)
  return `${p.find((x) => x.type === 'year').value}-${p.find((x) => x.type === 'month').value}`
}

// { schools: 10, hours: 5000, … } from a request body: whole numbers 1 to a
// million; blank or 0 leaves that goal out. Throws a message for anything else.
export function readGoalTargets(body) {
  const out = {}
  for (const key of Object.keys(GOAL_METRICS)) {
    const raw = body?.[key]
    if (raw === undefined || raw === null || raw === '' || Number(raw) === 0) continue
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 0 || n > MAX_TARGET) throw new Error(`${GOAL_METRICS[key]} must be a whole number up to 1,000,000.`)
    out[key] = n
  }
  return out
}

export async function readAllGoals() {
  const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [GOALS_KEY])
  if (!r) return {}
  try { const v = JSON.parse(r.value); return v && typeof v === 'object' ? v : {} } catch { return {} }
}

export async function saveGoals(month, targets, byName) {
  const all = await readAllGoals()
  if (Object.keys(targets).length) all[month] = { ...targets, by: byName || null, at: new Date().toISOString() }
  else delete all[month]
  // Keep a year of history at most.
  const keep = Object.keys(all).sort().slice(-12)
  const trimmed = Object.fromEntries(keep.map((k) => [k, all[k]]))
  await query(
    `INSERT INTO site_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [GOALS_KEY, JSON.stringify(trimmed)],
  )
  return trimmed[month] || null
}

const REAL_USER = `u.role <> 'admin' AND u.email NOT ILIKE '%@test.com'`
const NOT_TEST = (col) => `COALESCE(${col}, '') NOT ILIKE '%@test.com'`

// This month's numbers, counted the same way as the Monday summary: admins
// and @test.com left out, rejected hours left out.
export async function monthProgress(month = chicagoMonth()) {
  const range = `(created_at AT TIME ZONE 'America/Chicago') >= to_date($1, 'YYYY-MM')
                 AND (created_at AT TIME ZONE 'America/Chicago') < (to_date($1, 'YYYY-MM') + interval '1 month')`
  const rangeL = range.replace(/created_at/g, 'l.created_at')
  const rangeU = range.replace(/created_at/g, 'u.created_at')
  const { rows: [r] } = await query(
    `SELECT (SELECT COUNT(*)::int FROM schools WHERE ${range} AND ${NOT_TEST('contact_email')}) AS schools,
            (SELECT COUNT(*)::int FROM organizations WHERE ${range} AND ${NOT_TEST('contact_email')}) AS organizations,
            (SELECT COUNT(*)::int FROM users u WHERE ${rangeU} AND ${REAL_USER}) AS signups,
            (SELECT COALESCE(SUM(l.hours), 0)::float FROM logs l JOIN users u ON u.id = l.user_id
              WHERE ${rangeL} AND l.verification_status <> 'rejected' AND ${REAL_USER}) AS hours`,
    [month],
  )
  return { schools: r.schools, organizations: r.organizations, signups: r.signups, hours: Math.round(r.hours * 100) / 100 }
}

// [{ key, label, target, done, percent }] for the goals set this month.
export async function goalsForMonth(month = chicagoMonth()) {
  const all = await readAllGoals()
  const set = all[month] || null
  if (!set) return { month, goals: [], by: null, at: null }
  const done = await monthProgress(month)
  const goals = Object.keys(GOAL_METRICS).filter((k) => set[k] > 0).map((k) => ({
    key: k, label: GOAL_METRICS[k], target: set[k], done: done[k],
    percent: Math.min(100, Math.round((done[k] / set[k]) * 100)),
  }))
  return { month, goals, by: set.by, at: set.at }
}
