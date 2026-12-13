// Free public tools (#1434): pure maths for /tools/volunteer-hours-calculator
// and /tools/pvsa-checker, kept here so tests/freeTools.test.js can check them.
// Dates are local YYYY-MM-DD strings (never toISOString, which is UTC).

const DAY_MS = 24 * 60 * 60 * 1000

function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''))
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() === Number(m[2]) - 1 ? d : null
}

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

// How many hours a week (and a month) to reach `goal` from `done` by `deadline`,
// counting from `today`. Returns { status, left, days, weeks, perWeek, perMonth }.
// status: 'invalid' | 'done' | 'past' | 'ok'
export function hoursPace({ goal, done = 0, deadline, today }) {
  const g = num(goal)
  const d = num(done || 0)
  const end = parseDay(deadline)
  const start = parseDay(today)
  if (g === null || g <= 0 || d === null || !end || !start) return { status: 'invalid' }
  const left = Math.max(0, Math.round((g - d) * 100) / 100)
  if (left === 0) return { status: 'done', left: 0 }
  // The deadline day itself still counts.
  const days = Math.round((end - start) / DAY_MS) + 1
  if (days <= 0) return { status: 'past', left }
  const weeks = days / 7
  const perWeek = Math.ceil((left / weeks) * 10) / 10
  const perMonth = Math.ceil((left / (days / 30.44)) * 10) / 10
  return { status: 'ok', left, days, weeks: Math.round(weeks * 10) / 10, perWeek, perMonth }
}

// A plain sentence about what a weekly pace looks like in real life.
export function paceAdvice(perWeek) {
  if (!(perWeek > 0)) return ''
  if (perWeek <= 1) return 'About one short shift every week or two covers it.'
  if (perWeek <= 3) return 'One regular shift a week covers it, like an afternoon at a food bank or library.'
  if (perWeek <= 6) return 'Plan on two shifts a week, or one long weekend shift.'
  if (perWeek <= 10) return 'That is a lot each week. Add a regular weekly commitment now and look for full-day events on weekends.'
  return 'That is more than most students can fit in. Ask whether the deadline can move, or whether hours from a camp or full-day events count.'
}

// The President's Volunteer Service Award levels, by age group, for hours in a
// 12-month period. Lifetime Achievement is 4,000+ hours over a lifetime.
export const PVSA_GROUPS = [
  { id: 'kids', label: 'Kids (5–10)', min: 5, max: 10, levels: { Bronze: 26, Silver: 50, Gold: 75 } },
  { id: 'teens', label: 'Teens (11–15)', min: 11, max: 15, levels: { Bronze: 50, Silver: 75, Gold: 100 } },
  { id: 'young', label: 'Young adults (16–25)', min: 16, max: 25, levels: { Bronze: 100, Silver: 175, Gold: 250 } },
  { id: 'adults', label: 'Adults (26 and up)', min: 26, max: 150, levels: { Bronze: 100, Silver: 250, Gold: 500 } },
]
export const PVSA_LIFETIME = 4000
const LEVELS = ['Bronze', 'Silver', 'Gold']

export function pvsaGroup(age) {
  const a = Math.floor(Number(age))
  if (!Number.isFinite(a)) return null
  return PVSA_GROUPS.find((g) => a >= g.min && a <= g.max) || null
}

// { status: 'invalid' | 'too-young' | 'ok', group, level, next, toNext }
export function pvsaLevel(age, hours) {
  const h = num(hours)
  if (age === '' || age === null || age === undefined || hours === '' || hours === null) return { status: 'invalid' }
  const a = Math.floor(Number(age))
  if (h === null || !Number.isFinite(a) || a < 0 || a > 150) return { status: 'invalid' }
  if (a < 5) return { status: 'too-young' }
  const group = pvsaGroup(a)
  if (!group) return { status: 'invalid' }
  let level = null
  for (const name of LEVELS) if (h >= group.levels[name]) level = name
  const nextName = LEVELS.find((name) => h < group.levels[name]) || null
  return {
    status: 'ok',
    group,
    level,
    next: nextName,
    toNext: nextName ? Math.round((group.levels[nextName] - h) * 100) / 100 : 0,
  }
}

// Common goals for the calculator's "Start from a common goal" picker. Only
// rules with one published number; keep in step with the by-state guide.
export const COMMON_GOALS = [
  { id: 'ar', label: 'Arkansas diploma (class of 2027 on): 75 hours', hours: 75 },
  { id: 'md', label: 'Maryland diploma: 75 hours', hours: 75 },
  { id: 'dc', label: 'Washington, D.C. diploma: 100 hours', hours: 100 },
  { id: 'fl-fas', label: 'Florida Bright Futures, Academic (FAS): 100 hours', hours: 100 },
  { id: 'fl-fms', label: 'Florida Bright Futures, Medallion (FMS): 75 hours', hours: 75 },
  { id: 'mo-a', label: 'Missouri A+ Scholarship: 50 hours of tutoring or mentoring', hours: 50 },
  { id: 'key-club', label: 'Key Club guideline: 50 hours a year', hours: 50 },
  { id: 'pvsa-teen', label: 'PVSA Bronze, ages 11–15: 50 hours in 12 months', hours: 50 },
  { id: 'pvsa-young', label: 'PVSA Bronze, ages 16–25: 100 hours in 12 months', hours: 100 },
]
