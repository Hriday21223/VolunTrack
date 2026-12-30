// Event extras from the #1805 wish list (#1839): background-check status,
// the carpool board, postponing / rescheduling events and the school-level
// switch check they share. The read*() checkers are pure (tests/eventExtras.test.js);
// featureOnForSchool() reads the database.

import { query, hasDatabase } from './db.js'
import { isFeatureOn } from './featureSwitches.js'
import { adminOffList } from './featureAccess.js'

// ── Shared ────────────────────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
// Five or more digits in a row looks like an ID, licence or Social Security
// number. We never want those typed into a name or a note.
const LONG_NUMBER = /\d[\d\s-]{3,}\d/

function text(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function realDate(s) {
  if (!DATE_RE.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function looksLikeIdNumber(value) {
  const digits = String(value ?? '').match(LONG_NUMBER)
  return Boolean(digits && digits[0].replace(/\D/g, '').length >= 5)
}

// ── Background checks ─────────────────────────────────────────────────────

export const CHECK_STATUSES = ['cleared', 'pending', 'not_cleared', 'expired']
export const CHECK_ROLES = ['task_maker', 'supervisor', 'chaperone', 'other']
export const MAX_CHECKS_PER_SCHOOL = 500

// What a school may record about one adult: their name, what they do, the
// status, the date and who checked. Returns { value } or { error }.
export function readBackgroundCheck(body, { today } = {}) {
  const b = body && typeof body === 'object' ? body : {}
  const personName = text(b.personName, 120)
  if (!personName) return { error: 'Enter the person’s name.' }
  const role = CHECK_ROLES.includes(b.role) ? b.role : 'other'
  if (!CHECK_STATUSES.includes(b.status)) return { error: 'Pick a status.' }
  const checkedOn = b.checkedOn ? String(b.checkedOn) : null
  if (checkedOn && !realDate(checkedOn)) return { error: 'Enter the date as YYYY-MM-DD.' }
  if (checkedOn && today && checkedOn > today) return { error: 'The date checked can’t be in the future.' }
  if (b.status !== 'pending' && !checkedOn) return { error: 'Enter the date it was checked.' }
  const checkedBy = text(b.checkedBy, 120)
  if (b.status !== 'pending' && !checkedBy) return { error: 'Enter who checked it.' }
  for (const v of [personName, checkedBy]) {
    if (looksLikeIdNumber(v)) return { error: 'Don’t type ID, licence or Social Security numbers. Only the name, status, date and who checked are kept.' }
  }
  return { value: { personName, role, status: b.status, checkedOn, checkedBy: checkedBy || null } }
}

// ── Carpool board ─────────────────────────────────────────────────────────

export const CARPOOL_KINDS = ['offer', 'need']
export const CARPOOL_NOTE_MAX = 300
export const MAX_OPEN_POSTS_PER_PARENT = 5

const PHONE_OR_EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+|\+?\d[\d\s().-]{6,}\d/

// A parent's carpool post. The note may not carry a phone number or email:
// parents choose to show their own email with `shareEmail` instead, so no one
// pastes a child's number into a public note. Returns { value } or { error }.
export function readCarpoolPost(body) {
  const b = body && typeof body === 'object' ? body : {}
  if (!CARPOOL_KINDS.includes(b.kind)) return { error: 'Pick offering a ride or needing one.' }
  const seats = Number(b.seats)
  if (!Number.isInteger(seats) || seats < 1 || seats > 8) return { error: 'Seats must be between 1 and 8.' }
  const note = text(b.note, CARPOOL_NOTE_MAX)
  if (PHONE_OR_EMAIL.test(note)) return { error: 'Leave phone numbers and emails out of the note. Tick “Show my email” instead.' }
  if (!b.taskId || typeof b.taskId !== 'string') return { error: 'Pick an event.' }
  if (!b.childId || typeof b.childId !== 'string') return { error: 'Pick your child.' }
  return { value: { kind: b.kind, seats, note, shareEmail: b.shareEmail === true, taskId: b.taskId, childId: b.childId } }
}

// How a parent is named on the board: first name and last initial.
export function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'A parent'
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0]}.`
}

// ── Postpone / reschedule ─────────────────────────────────────────────────

export const RESCHEDULE_NOTE_MAX = 300

// { mode: 'postponed' } or { mode: 'rescheduled', date, time? }, plus an
// optional note. Returns { value } or { error }.
export function readReschedule(body, { today, currentDate, currentTime = null, hasShifts = false } = {}) {
  const b = body && typeof body === 'object' ? body : {}
  const note = text(b.note, RESCHEDULE_NOTE_MAX)
  if (b.mode === 'postponed') return { value: { mode: 'postponed', note } }
  if (b.mode !== 'rescheduled') return { error: 'Pick postponed or a new date.' }
  if (hasShifts) return { error: 'This event has shifts: change the shift times with Edit instead.' }
  const date = String(b.date || '')
  if (!realDate(date)) return { error: 'Enter the new date as YYYY-MM-DD.' }
  if (today && date < today) return { error: 'The new date can’t be in the past.' }
  const time = b.time == null || b.time === '' ? null : String(b.time).trim().slice(0, 40)
  if (date === currentDate && (time == null || time === (currentTime || null))) return { error: 'Pick a different date or time.' }
  return { value: { mode: 'rescheduled', date, time, note } }
}

// ── Switches for things that belong to a school ───────────────────────────

// Is `key` on for this school (its own choice, then its organization's)?
// Used where the person asking isn't in the school themself: a parent, or an
// organizer looking at a student's emergency contact. Fails closed.
export async function featureOnForSchool(schoolId, key) {
  try {
    const adminOff = await adminOffList()
    if (!schoolId || !hasDatabase()) return isFeatureOn(key, { adminOff })
    const { rows: [row] } = await query(
      `SELECT s.feature_switches AS school, o.feature_switches AS org
         FROM schools s LEFT JOIN organizations o ON o.id = s.organization_id WHERE s.id = $1`,
      [schoolId],
    )
    return isFeatureOn(key, { adminOff, schoolSwitches: row?.school || null, orgSwitches: row?.org || null })
  } catch (error) {
    console.error('school feature check failed:', error.message)
    return false
  }
}

// The user ids (of `userIds`) whose own school has `key` on. Someone with no
// school falls back to the feature's default.
export async function usersWithSchoolFeature(userIds, key) {
  const out = new Set()
  if (!userIds?.length) return out
  try {
    const adminOff = await adminOffList()
    const { rows } = await query(
      `SELECT u.id, s.feature_switches AS school, o.feature_switches AS org
         FROM users u LEFT JOIN schools s ON s.id = u.school_id
         LEFT JOIN organizations o ON o.id = s.organization_id
        WHERE u.id = ANY($1::text[])`,
      [userIds],
    )
    for (const r of rows) {
      if (isFeatureOn(key, { adminOff, schoolSwitches: r.school || null, orgSwitches: r.org || null })) out.add(r.id)
    }
  } catch (error) {
    console.error('school feature check failed:', error.message)
  }
  return out
}
