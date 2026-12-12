// Writing hours through the public API (#1382, scope hours:write): a school's
// or organization's own system approves or sends back entries that are still
// waiting, and adds hours (approved, like the adviser's import). The same rules
// as the school's own review: only undecided entries, only students at the
// key's schools, a reason to send one back, and the student hears about it.
import { query } from './db.js'
import { uid } from './ids.js'
import { emitHours } from './webhooks.js'
import { recordLogEvent } from './logHistory.js'
import { schoolIsActive, schoolActiveCols, schoolLimited } from './schoolActive.js'
import { MAX_HOURS_PER_ENTRY, isValidDateString } from './validate.js'
import { latestUsDate } from './ageRules.js'
import { SAMPLE } from './apiV1Data.js'

export const NOTE_MAX = 500

export class WriteError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code }
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** A decision body: { note } (required to send back). Throws WriteError. */
export function readDecision(decision, body) {
  if (body?.note != null && typeof body.note !== 'string') throw new WriteError(400, 'invalid_parameter', 'note must be text.')
  const note = text(body?.note, NOTE_MAX) || null
  if (decision === 'reject' && !note) throw new WriteError(400, 'invalid_parameter', 'Send a note saying why, so the student can fix the entry.')
  return note
}

/** A new entry: { studentId, date, hours, activity, category?, place?, notes? }. Throws WriteError. */
export function readNewHours(body, today = latestUsDate()) {
  const studentId = text(body?.studentId, 100)
  const date = text(body?.date, 10)
  const activity = text(body?.activity, 200)
  const hours = Number(body?.hours)
  if (!studentId) throw new WriteError(400, 'invalid_parameter', 'studentId is required.')
  if (!isValidDateString(date) || date > today) throw new WriteError(400, 'invalid_parameter', 'date must be YYYY-MM-DD and not in the future.')
  if (!activity) throw new WriteError(400, 'invalid_parameter', 'activity is required.')
  if (typeof body?.hours === 'boolean' || !Number.isFinite(hours) || hours <= 0 || hours > MAX_HOURS_PER_ENTRY) {
    throw new WriteError(400, 'invalid_parameter', `hours must be more than 0 and at most ${MAX_HOURS_PER_ENTRY}.`)
  }
  return {
    studentId, date, activity,
    hours: Math.round(hours * 100) / 100,
    category: text(body?.category, 100) || 'Community Service',
    place: text(body?.place, 200) || null,
    notes: text(body?.notes, NOTE_MAX) || null,
  }
}

// The student's school, if it is one of the key's and may take changes now.
async function studentSchool(schoolIds, studentId) {
  const { rows } = await query(
    `SELECT u.school_id, ${schoolActiveCols('s')}
       FROM users u JOIN schools s ON s.id = u.school_id
      WHERE u.id = $1 AND u.role = 'student' AND u.school_id = ANY($2::text[])
        AND u.email NOT ILIKE '%@test.com'
        AND (u.parental_consent_status IS NULL OR u.parental_consent_status <> 'pending')`,
    [studentId, schoolIds],
  )
  const row = rows[0]
  if (!row) return null
  if (!schoolIsActive(row)) throw new WriteError(402, 'payment_required', 'This school’s account isn’t active, so changes through the API are paused.')
  if (schoolLimited(row)) throw new WriteError(403, 'view_only', 'A payment is pending at the bank, so changes are paused until it clears.')
  return row.school_id
}

/**
 * Approve or send back one waiting entry. Returns { data, userId, schoolId, entry }
 * (userId etc. for the caller's audit and notice). Throws WriteError.
 */
export async function decideHours(apiKey, schoolIds, logId, decision, note, actorId) {
  const status = decision === 'approve' ? 'approved' : 'rejected'
  if (apiKey.mode === 'test') {
    const h = SAMPLE.hours.find((x) => x.id === logId)
    if (!h) throw new WriteError(404, 'not_found', 'No such entry for this key.')
    if (h.status !== 'unconfirmed') throw new WriteError(409, 'already_decided', 'That entry was already approved or sent back.')
    return { data: { ...h, status, reviewNote: note } }
  }
  const { rows: found } = await query(
    `SELECT l.user_id, l.verification_status FROM logs l JOIN users u ON u.id = l.user_id
      WHERE l.id = $1 AND u.role = 'student' AND u.school_id = ANY($2::text[])`,
    [logId, schoolIds],
  )
  if (!found[0]) throw new WriteError(404, 'not_found', 'No such entry for this key.')
  const schoolId = await studentSchool(schoolIds, found[0].user_id)
  if (!schoolId) throw new WriteError(404, 'not_found', 'No such entry for this key.')
  // Only while still waiting, and only at that school: the WHERE does both,
  // so a race with the dashboard or a transfer gets nothing.
  const { rows } = await query(
    `UPDATE logs l SET verification_status = $3, verified_by = $4, review_note = $5, verification_token = NULL
       FROM users u
      WHERE l.id = $1 AND u.id = l.user_id AND u.school_id = $2 AND u.role = 'student'
        AND l.verification_status IN ('none', 'pending')
      RETURNING l.user_id, l.activity, l.hours::float8 AS hours, to_char(l.date, 'YYYY-MM-DD') AS date`,
    [logId, schoolId, status, actorId, note],
  )
  if (!rows[0]) throw new WriteError(409, 'already_decided', 'That entry was already approved or sent back.')
  emitHours(`hours.${status}`, logId)
  recordLogEvent({ logId, event: status, byKind: 'school', byUserId: actorId, byName: 'API', note })
  return {
    data: { id: logId, studentId: rows[0].user_id, date: rows[0].date, activity: rows[0].activity, hours: rows[0].hours, status, reviewNote: note },
    userId: rows[0].user_id,
    schoolId,
    entry: rows[0],
  }
}

/** Add approved hours. Returns { data, schoolId }. Throws WriteError. */
export async function addHours(apiKey, schoolIds, entry, actorId) {
  if (apiKey.mode === 'test') {
    if (!SAMPLE.students.some((s) => s.id === entry.studentId)) throw new WriteError(404, 'not_found', 'No such student for this key.')
    return { data: { id: 'log_sample_new', studentId: entry.studentId, date: entry.date, activity: entry.activity, category: entry.category, hours: entry.hours, place: entry.place, status: 'approved', verifiedBy: 'school', createdAt: new Date().toISOString() } }
  }
  const schoolId = await studentSchool(schoolIds, entry.studentId)
  if (!schoolId) throw new WriteError(404, 'not_found', 'No such student for this key.')
  const id = uid('log')
  const { rows: sc } = await query('SELECT name FROM schools WHERE id = $1', [schoolId])
  const label = `Added by ${sc[0]?.name || 'the school'} through the API`
  const { rows } = await query(
    `INSERT INTO logs (id, user_id, date, activity, category, hours, notes, org_name, verified_by, verification_status)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, 'approved'
      WHERE NOT EXISTS (SELECT 1 FROM logs WHERE user_id = $2 AND date = $3 AND LOWER(activity) = LOWER($4))
     RETURNING created_at`,
    [id, entry.studentId, entry.date, entry.activity, entry.category, entry.hours, entry.notes ? `${entry.notes} (${label})` : label, entry.place, actorId],
  )
  if (!rows[0]) {
    const { rows: dup } = await query('SELECT id FROM logs WHERE user_id = $1 AND date = $2 AND LOWER(activity) = LOWER($3) LIMIT 1', [entry.studentId, entry.date, entry.activity])
    const err = new WriteError(409, 'duplicate', 'This student already has an entry with that date and activity.')
    err.existingId = dup[0]?.id || null
    throw err
  }
  emitHours('hours.created', id)
  recordLogEvent({ logId: id, event: 'added_by_school', byKind: 'school', byUserId: actorId, byName: 'API', note: 'Added through the API' })
  return {
    data: { id, studentId: entry.studentId, date: entry.date, activity: entry.activity, category: entry.category, hours: entry.hours, place: entry.place, status: 'approved', verifiedBy: 'school', createdAt: rows[0].created_at },
    schoolId,
  }
}
