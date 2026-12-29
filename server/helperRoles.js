// Helper account types from #1801 (pure, no database; tests/helperRoles.test.js):
//  - guest supervisor accounts (an optional, passwordless sign-in by email
//    code that lists every request sent to that address),
//  - event check-in helper links (one event, QR check-in only, expire after it),
//  - verified partner nonprofits (an admin's decision, who and when),
//  - the API's per-student hours report.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

// --- Guest supervisor accounts ---------------------------------------------------

export const SUPERVISOR_CODE_MINUTES = 10
export const SUPERVISOR_CODE_TRIES = 5
export const SUPERVISOR_CODE_RESEND_SECONDS = 60
export const SUPERVISOR_SESSION_DAYS = 90
// The list shows answered requests from this many days back, beside the waiting ones.
export const SUPERVISOR_HISTORY_DAYS = 60

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

/** A supervisor's typed email, lower-cased, or null. ASCII only (#1398). */
export function supervisorEmail(value) {
  // Checked before lower-casing: that turns look-alikes (the Kelvin sign) into ASCII.
  const raw = String(value ?? '').trim()
  if (!raw || raw.length > 254 || !EMAIL_RE.test(raw)) return null
  return raw.toLowerCase()
}

const secret = () => process.env.JWT_SECRET || 'dev-only-secret'

/** A sign-in code's hash, keyed per address so one hash can't match another inbox. */
export function supervisorCodeHash(email, code) {
  return createHmac('sha256', secret()).update(`supervisor-code:${email}:${code}`).digest('hex')
}

/** An opaque session token and the hash that is stored. */
export function newOpaqueToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: tokenHash(token) }
}

export function tokenHash(token) {
  return createHash('sha256').update(`voluntrack-helper-token:${String(token)}`).digest('hex')
}

/** A plausible token from a header: base64url, 43 characters. */
export const looksLikeToken = (t) => /^[A-Za-z0-9_-]{43}$/.test(String(t || ''))

export function sameHash(a, b) {
  const x = Buffer.from(String(a || ''))
  const y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}

/**
 * What a supervisor's own list shows of one request. Only requests whose
 * supervisor_email is theirs reach here (the query checks it); this keeps the
 * fields to what the emailed link already shows: never the student's email,
 * notes, proof or signature.
 */
export function supervisorRequestOut(r) {
  return {
    id: r.id,
    studentName: r.student_name,
    activity: r.activity,
    hours: Number(r.hours),
    createdAt: r.created_at,
    status: r.status,
    respondedAt: r.responded_at || null,
  }
}

// --- Event check-in helpers -------------------------------------------------------

export const HELPER_MAX_ACTIVE = 10
export const HELPER_LABEL_MAX = 60

function dayOf(date) {
  if (date instanceof Date) return date.toISOString().slice(0, 10)
  return String(date || '').slice(0, 10)
}

/**
 * When a helper link for an event on `taskDate` stops working: the end of the
 * event's day in every US time zone (noon UTC the next day, Hawaii's midnight
 * is 10:00 UTC), or sooner when `hours` asks for less. Null when the event is
 * over already or the date is unreadable.
 */
export function helperLinkExpiry(taskDate, now = new Date(), hours = null) {
  const day = dayOf(taskDate)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const end = new Date(`${day}T00:00:00Z`).getTime() + 36 * 3600 * 1000
  if (!Number.isFinite(end) || end <= now.getTime()) return null
  const h = Number(hours)
  const asked = Number.isFinite(h) && h > 0 ? now.getTime() + Math.min(h, 72) * 3600 * 1000 : end
  return new Date(Math.min(end, asked))
}

/** A helper's name for themself, as the organizer typed it. */
export function helperLabel(value) {
  const s = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return s.slice(0, HELPER_LABEL_MAX) || null
}

/**
 * May this helper link run check-in for `taskId` right now?
 * → { ok: true } or { ok: false, status, error }.
 */
export function helperLinkProblem(link, taskId, now = new Date()) {
  if (!link) return { ok: false, status: 401, error: 'This check-in link doesn’t work. Ask the organizer for a new one.' }
  if (link.revoked_at) return { ok: false, status: 401, error: 'The organizer turned this check-in link off.' }
  if (new Date(link.expires_at).getTime() <= now.getTime()) return { ok: false, status: 401, error: 'This check-in link has expired.' }
  if (taskId != null && link.task_id !== taskId) return { ok: false, status: 403, error: 'This check-in link is for another event.' }
  if (link.task_status === 'cancelled') return { ok: false, status: 400, error: 'This task was cancelled.' }
  return { ok: true }
}

/** First name + last initial, the most a helper sees of a volunteer. */
export function helperName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Volunteer'
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0]
}

/**
 * The helper's screen: counts, plus only the people whose 4-digit screen code
 * is live this minute (they just scanned and must read it off this screen).
 * No contact details, no emergency contacts, no roster.
 */
export function helperScreen(people) {
  const list = Array.isArray(people) ? people : []
  return {
    expected: list.length,
    checkedIn: list.filter((p) => p.checked_in_at).length,
    checkedOut: list.filter((p) => p.checked_out_at).length,
    waiting: list
      .filter((p) => p.screen_code)
      .map((p) => ({ name: helperName(p.name), code: String(p.screen_code), leaving: Boolean(p.checked_in_at) })),
  }
}

// --- Verified partner nonprofits --------------------------------------------------

export const PARTNER_ROLES = ['volunteer']
export const PARTNER_NOTE_MAX = 500

/** none | requested | verified, from the user row. */
export function partnerState(row) {
  if (!row) return 'none'
  if (row.verified_partner_at) return 'verified'
  if (row.verified_partner_requested_at) return 'requested'
  return 'none'
}

/** The admin's decision. → { ok, verify } or { ok: false, error }. */
export function readPartnerDecision(body) {
  const d = body?.decision
  if (d === 'approve') return { ok: true, verify: true }
  if (d === 'decline' || d === 'remove') return { ok: true, verify: false }
  return { ok: false, error: 'Choose approve, decline or remove.' }
}

/** A request's short "about us" line (optional, plain text, no documents). */
export function partnerNote(value) {
  const s = String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
  return s.slice(0, PARTNER_NOTE_MAX) || null
}

// --- API: per-student approved hours (CSV-like JSON) ------------------------------

export const HOURS_REPORT_COLUMNS = ['studentId', 'schoolId', 'studentIdNumber', 'grade', 'approvedHours', 'approvedEntries']

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100

/**
 * Rows of { student_id, school_id, student_id_number, grade, hours, entries }
 * → { columns, rows, totals } with rows as arrays in column order, like a CSV.
 */
export function hoursReport(rows) {
  const list = Array.isArray(rows) ? rows : []
  const out = list.map((r) => [
    r.student_id, r.school_id, r.student_id_number || null, r.grade || null, round2(r.hours), Number(r.entries) || 0,
  ])
  return {
    columns: HOURS_REPORT_COLUMNS,
    rows: out,
    totals: {
      students: out.length,
      studentsWithHours: out.filter((r) => r[4] > 0).length,
      approvedHours: round2(out.reduce((n, r) => n + r[4], 0)),
      approvedEntries: out.reduce((n, r) => n + r[5], 0),
    },
  }
}
