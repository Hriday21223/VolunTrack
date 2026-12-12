// Progress webhooks (#1386): award.reached and student.behind_pace. Nothing in
// the app marks the moment a student crosses an award level or falls behind
// (both depend on hours, the requirement and the date), so a daily check works
// it out: runProgressWebhooks(), called from the deadline-reminder run
// (POST /api/progress/internal/run-deadline). Only schools whose own or whose
// organization's endpoint asks for one of these events are looked at, so it
// costs nothing for everyone else.
//
// api_progress_state keeps what each student was last time; an event fires on
// a change. A student seen for the first time is only recorded, so turning
// this on doesn't replay awards reached long ago.
import { query } from './db.js'
import { schoolActiveSql } from './schoolActive.js'
import { schoolProgress } from './routes/school.js'
import { emitWebhook, schoolOwners } from './webhooks.js'

export const PROGRESS_EVENTS = ['award.reached', 'student.behind_pace']
// Same band as the dashboard's pace (src/lib/pace.js): within 5% of the target
// of where they should be still counts as on track.
const TOLERANCE = 0.05

const DAY = 86400000
const dayMs = (d) => Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`)

/** Aug 1 of the school year that ends with this deadline. */
export function schoolYearStart(deadline) {
  const d = new Date(dayMs(deadline))
  const year = d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1
  return `${year}-08-01`
}

/**
 * Where the student should be by now on a straight line from `start` to the
 * deadline, and whether they're behind it. null when there's no pace to speak
 * of (no target or deadline, already met, past due, or not started yet).
 */
export function paceCheck({ hours, target, deadline, start = null, now = new Date() }) {
  if (!target || !deadline || hours >= target) return null
  const due = dayMs(deadline)
  const begin = dayMs(start || schoolYearStart(deadline))
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  if (Number.isNaN(due) || Number.isNaN(begin) || due <= begin || today > due || today <= begin) return null
  const expected = target * ((today - begin) / (due - begin))
  const round = (n) => Math.round(n * 10) / 10
  return {
    behind: hours < expected - target * TOLERANCE,
    expected: round(expected),
    daysLeft: Math.round((due - today) / DAY),
  }
}

async function schoolsToCheck() {
  const { rows } = await query(
    `SELECT s.id FROM schools s
      WHERE ${schoolActiveSql('s')}
        AND EXISTS (
          SELECT 1 FROM webhook_endpoints e
           WHERE e.active AND e.events && $1::text[]
             AND ((e.owner_type = 'school' AND e.owner_id = s.id)
               OR (e.owner_type = 'organization' AND e.owner_id = s.organization_id)))`,
    [PROGRESS_EVENTS],
  )
  return rows.map((r) => r.id)
}

/** One daily run. Returns counts only (the answer lands in an Actions log). */
export async function runProgressWebhooks({ now = new Date() } = {}) {
  let checked = 0
  let awards = 0
  let behind = 0
  for (const schoolId of await schoolsToCheck()) {
    try {
      const p = await schoolProgress(schoolId)
      const owners = await schoolOwners(schoolId)
      const students = p.students.filter((s) => !s.consentPending && !/@test\.com$/i.test(s.email || ''))
      if (!students.length) continue
      const { rows: prev } = await query(
        'SELECT user_id, behind, award, hours::float8 AS hours FROM api_progress_state WHERE school_id = $1 AND user_id = ANY($2::text[])',
        [schoolId, students.map((s) => s.id)],
      )
      const before = new Map(prev.map((r) => [r.user_id, r]))
      for (const s of students) {
        checked += 1
        const pace = paceCheck({ hours: s.hours, target: s.target, deadline: p.deadline, now })
        const isBehind = Boolean(pace?.behind)
        const was = before.get(s.id)
        const student = { id: s.id, name: s.name, email: s.email, grade: s.grade || null, schoolId }
        if (was && s.award && s.award !== was.award && s.hours > (was.hours ?? 0)) {
          awards += 1
          emitWebhook(owners, 'award.reached', { student, award: { level: s.award, previous: was.award || null, hours: s.hours } })
        }
        if (was && isBehind && !was.behind) {
          behind += 1
          emitWebhook(owners, 'student.behind_pace', {
            student,
            pace: { hours: s.hours, expected: pace.expected, target: s.target, remaining: s.remaining, deadline: String(p.deadline).slice(0, 10), daysLeft: pace.daysLeft },
          })
        }
        if (!was || was.behind !== isBehind || was.award !== s.award || was.hours !== s.hours) {
          await query(
            `INSERT INTO api_progress_state (user_id, school_id, behind, award, hours, updated_at)
             VALUES ($1, $2, $3, $4, $5, now())
             ON CONFLICT (user_id, school_id) DO UPDATE SET behind = $3, award = $4, hours = $5, updated_at = now()`,
            [s.id, schoolId, isBehind, s.award || null, s.hours],
          )
        }
      }
    } catch (error) {
      console.error('progress webhooks failed for a school:', error.message)
    }
  }
  return { checked, awards, behind }
}
