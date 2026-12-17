// Kind words (#1530): the notes a student was given — an event host's
// thank-you (task_thanks) and a supervisor's note when signing off hours
// (supervisor_verifications.note) — and the ones the student chose to show on
// their public portfolio (kind_words_shown). The portfolio quotes them by role
// and activity, never the writer's name.
import { query } from './db.js'

export const MAX_SHOWN = 5
export const MAX_NOTE = 300
export const KINDS = ['thanks', 'signoff']

// The same reading of "showed up" the thank-you was sent with (school.js).
const SHOWED_UP_SQL = `(s.status = 'approved' AND (s.attendance_status = 'present'
  OR (s.checked_in_at IS NOT NULL AND s.attendance_status IS NULL)))`

/** A supervisor's note: trimmed text up to MAX_NOTE characters, or null. */
export function cleanNote(input) {
  if (typeof input !== 'string') return null
  const s = input.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  return s ? s.slice(0, MAX_NOTE) : null
}

/** Every note this student received, newest first: [{ kind, id, message, what, date, shown }]. */
export async function kindWordsFor(userId) {
  const [{ rows: thanks }, { rows: signoffs }, { rows: shown }] = await Promise.all([
    query(
      `SELECT t.id, t.title AS what, to_char(t.date, 'YYYY-MM-DD') AS date, th.message
         FROM task_thanks th
         JOIN public_tasks t ON t.id = th.task_id
         JOIN public_task_signups s ON s.task_id = t.id AND s.user_id = $1
        WHERE ${SHOWED_UP_SQL}
          AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $1 AND b.blocked_id = t.created_by)`,
      [userId],
    ),
    query(
      `SELECT v.id, v.activity AS what, COALESCE(to_char(l.date, 'YYYY-MM-DD'), to_char(v.responded_at, 'YYYY-MM-DD')) AS date, v.note AS message
         FROM supervisor_verifications v
         LEFT JOIN logs l ON l.id = v.log_id OR (l.verification_token IS NOT NULL AND l.verification_token = v.token)
        WHERE v.student_user_id = $1 AND v.status = 'approved' AND v.note IS NOT NULL`,
      [userId],
    ),
    query('SELECT kind, source_id FROM kind_words_shown WHERE user_id = $1', [userId]),
  ])
  const on = new Set(shown.map((r) => `${r.kind}:${r.source_id}`))
  const seen = new Set()
  const out = []
  for (const [kind, rows] of [['thanks', thanks], ['signoff', signoffs]]) {
    for (const r of rows) {
      const key = `${kind}:${r.id}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ kind, id: r.id, message: r.message, what: r.what || null, date: r.date || null, shown: on.has(key) })
    }
  }
  return out.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}

/** The ones shown on the portfolio, for the public page: no ids, no names. */
export async function shownKindWords(userId) {
  const all = await kindWordsFor(userId)
  return all.filter((w) => w.shown).slice(0, MAX_SHOWN).map((w) => ({
    message: w.message,
    from: w.kind === 'thanks' ? 'Event organizer' : 'Supervisor',
    what: w.what,
    date: w.date,
  }))
}
