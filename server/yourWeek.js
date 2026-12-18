// "Your week" (#1561): one Monday note in the bell (and as a push) for the
// two kinds of account that had nothing weekly. Parents, school advisers and
// organizations already get a Monday email (server/digest.js,
// server/adviserDigest.js).
//
//  - Students who logged something in the last ACTIVE_DAYS: hours last week,
//    their weekly streak (with streak freezes, src/lib/streak.js) and the
//    hours left on their goal.
//  - Volunteer Task Makers (and co-hosts): events in the next 7 days with
//    sign-up counts, and sign-ups waiting for them. Nothing to say, no note.
//
// Driven by .github/workflows/your-week.yml through
// POST /api/your-week/internal/run. Once per person per week: your_week_sends
// is claimed before the note goes out. Skips your_week_opt_out, @test.com,
// paused and inactive accounts and under-13s still waiting on a parent.
import { query } from './db.js'
import { notify } from './notifications.js'
import { et } from './emailStrings.js'
import { weekStreak } from '../src/lib/streak.js'
import { weekStart } from './adviserDigest.js'

export const ACTIVE_DAYS = 60
export const SEND_BATCH = 10
export const MAX_PER_RUN = 5000

const round = (n) => Math.round((Number(n) || 0) * 10) / 10
const fmt = (n) => String(round(n))

const ELIGIBLE_SQL = `u.your_week_opt_out = false
  AND u.paused_at IS NULL AND u.inactive_at IS NULL
  AND (u.parental_consent_status IS NULL OR u.parental_consent_status <> 'pending')
  AND (u.email IS NULL OR u.email NOT ILIKE '%@test.com')
  AND NOT EXISTS (SELECT 1 FROM your_week_sends w WHERE w.user_id = u.id AND w.week_start = $1)
  AND ($2::text[] IS NULL OR u.id = ANY($2::text[]))`

/** The student's note, or null when there's nothing worth saying. Pure. */
export function studentNote(lang, { lastWeekHours, streak, goal, total }) {
  const parts = []
  parts.push(lastWeekHours > 0
    ? et(lang, 'You logged {h} hours last week.', { h: fmt(lastWeekHours) })
    : et(lang, 'No hours logged last week.'))
  if (streak?.current > 0) {
    parts.push(et(lang, '🔥 {n}-week streak.', { n: streak.current }))
    if (streak.frozenLastWeek) parts.push(et(lang, '🧊 A streak freeze covered last week.'))
    else if (streak.freezes > 0) parts.push(et(lang, '🧊 Streak freezes saved: {n}.', { n: streak.freezes }))
  }
  if (goal > 0) {
    parts.push(total >= goal
      ? et(lang, '🎉 You reached your {g}-hour goal.', { g: fmt(goal) })
      : et(lang, '{left} hours to go for your {g}-hour goal.', { left: fmt(goal - total), g: fmt(goal) }))
  }
  const title = lastWeekHours > 0
    ? et(lang, 'Your week: {h} hours', { h: fmt(lastWeekHours) })
    : streak?.atRisk
      ? et(lang, 'Your week: keep your streak going')
      : et(lang, 'Your week on VolunTrack')
  return { title, body: parts.join(' '), link: '/dashboard' }
}

/** The event host's note, or null when there's nothing coming up or waiting. Pure. */
export function hostNote(lang, { events, pending }) {
  if (!events.length && !pending) return null
  const parts = []
  if (events.length) {
    parts.push(events.length === 1
      ? et(lang, '1 event in the next 7 days:')
      : et(lang, '{n} events in the next 7 days:', { n: events.length }))
    parts.push(events.slice(0, 3).map((e) => et(lang, '{title} ({taken} of {spots} spots)', e)).join(', ') + (events.length > 3 ? '…' : '.'))
  }
  if (pending) {
    parts.push(pending === 1
      ? et(lang, '1 sign-up is waiting for you.')
      : et(lang, '{n} sign-ups are waiting for you.', { n: pending }))
  }
  const title = pending
    ? et(lang, 'Your week: sign-ups to review')
    : events.length === 1
      ? et(lang, 'Your week: 1 upcoming event')
      : et(lang, 'Your week: {n} upcoming events', { n: events.length })
  return { title, body: parts.join(' '), link: '/my-tasks' }
}

async function claim(userId, week) {
  const { rowCount } = await query(
    'INSERT INTO your_week_sends (user_id, week_start) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, week],
  )
  return rowCount === 1
}

export async function findStudents(week, only = null) {
  const { rows } = await query(
    `SELECT u.id, u.language FROM users u
      WHERE u.role = 'student' AND ${ELIGIBLE_SQL}
        AND EXISTS (SELECT 1 FROM logs l WHERE l.user_id = u.id
                     AND (l.date >= current_date - ${ACTIVE_DAYS} OR l.created_at >= now() - interval '${ACTIVE_DAYS} days'))
      ORDER BY u.id LIMIT ${MAX_PER_RUN}`,
    [week, only],
  )
  return rows
}

export async function findHosts(week, only = null) {
  const mine = `(t.created_by = u.id OR EXISTS (SELECT 1 FROM task_cohosts c WHERE c.task_id = t.id AND c.user_id = u.id))`
  const { rows } = await query(
    `SELECT u.id, u.language FROM users u
      WHERE u.role = 'volunteer' AND ${ELIGIBLE_SQL}
        AND (
          EXISTS (SELECT 1 FROM public_tasks t WHERE ${mine} AND t.status = 'open'
                   AND t.date >= current_date AND t.date <= current_date + 7)
          OR EXISTS (SELECT 1 FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
                      WHERE ${mine} AND s.status = 'pending' AND t.date >= current_date)
        )
      ORDER BY u.id LIMIT ${MAX_PER_RUN}`,
    [week, only],
  )
  return rows
}

export async function studentFacts(userId, week) {
  const [{ rows: logs }, { rows: goals }] = await Promise.all([
    query(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, hours, verification_status, category
         FROM logs WHERE user_id = $1`,
      [userId],
    ),
    // The goal the Dashboard ring shows: the primary one, else the first
    // without a cause.
    query(
      `SELECT target, category FROM goals WHERE user_id = $1 AND target > 0
        ORDER BY is_primary DESC, (category IS NULL) DESC, created_at LIMIT 1`,
      [userId],
    ),
  ])
  const counted = logs.filter((l) => l.verification_status !== 'rejected')
  const goalCategory = goals[0]?.category || null
  const towardGoal = goalCategory ? counted.filter((l) => l.category === goalCategory) : counted
  // Last week = the Monday–Sunday before `week` (this Monday).
  const start = new Date(`${week}T00:00:00Z`)
  const prev = new Date(start.getTime() - 7 * 864e5).toISOString().slice(0, 10)
  const lastWeekHours = counted.filter((l) => l.date >= prev && l.date < week).reduce((n, l) => n + Number(l.hours || 0), 0)
  const total = towardGoal.reduce((n, l) => n + Number(l.hours || 0), 0)
  // The streak as of this Monday: "last week" in it is the week this note
  // is about, and a streak through it is at risk until this week has hours.
  const [y, m, d] = week.split('-').map(Number)
  const streak = weekStreak(logs.map((l) => ({ date: l.date, hours: l.hours, verificationStatus: l.verification_status })), new Date(y, m - 1, d))
  return { lastWeekHours: round(lastWeekHours), total: round(total), goal: Number(goals[0]?.target || 0), streak }
}

export async function hostFacts(userId) {
  const mine = `(t.created_by = $1 OR EXISTS (SELECT 1 FROM task_cohosts c WHERE c.task_id = t.id AND c.user_id = $1))`
  const [{ rows: events }, { rows: pending }] = await Promise.all([
    query(
      `SELECT t.title, t.slots_total AS spots,
              (SELECT COUNT(*)::int FROM public_task_signups s WHERE s.task_id = t.id AND s.status IN ('pending', 'approved')) AS taken
         FROM public_tasks t
        WHERE ${mine} AND t.status = 'open' AND t.date >= current_date AND t.date <= current_date + 7
        ORDER BY t.date, t.time NULLS LAST LIMIT 20`,
      [userId],
    ),
    query(
      `SELECT COUNT(*)::int AS n FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
        WHERE ${mine} AND s.status = 'pending' AND t.date >= current_date`,
      [userId],
    ),
  ])
  return { events, pending: pending[0]?.n || 0 }
}

/** One run for this week. dryRun reports counts only (it lands in an Actions log). */
export async function runYourWeek({ dryRun = false, only = null, now = new Date() } = {}) {
  const week = weekStart(now)
  const [students, hosts] = await Promise.all([findStudents(week, only), findHosts(week, only)])
  if (dryRun) return { week, students: students.length, hosts: hosts.length }
  const out = { week, students: 0, hosts: 0, skipped: 0, failed: 0 }
  const send = async (person, kind) => {
    try {
      const note = kind === 'students'
        ? studentNote(person.language, await studentFacts(person.id, week))
        : hostNote(person.language, await hostFacts(person.id))
      if (!note) { out.skipped += 1; return }
      if (!(await claim(person.id, week))) { out.skipped += 1; return }
      await notify(person.id, { kind: 'your_week', ...note })
      out[kind] += 1
    } catch (error) {
      out.failed += 1
      console.error('your week note failed:', error.message)
    }
  }
  for (const [list, kind] of [[students, 'students'], [hosts, 'hosts']]) {
    for (let i = 0; i < list.length; i += SEND_BATCH) {
      await Promise.all(list.slice(i, i + SEND_BATCH).map((p) => send(p, kind)))
    }
  }
  return out
}
