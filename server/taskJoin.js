import { zonedTimeToUtc } from './schoolEvents.js'

// Online tasks (#1075): the organizer's meeting link is private. Approved
// volunteers open /online/:taskId in the app, which counts down and shows
// Join now from JOIN_OPENS_MINUTES before the start; joining checks them in.
// The same idea as our own online events (#1073), for Task Makers.

export const JOIN_OPENS_MINUTES = 10
// A task has no length, so the window stays open this long after the start
// (or after the end of the volunteer's shift, when it has shifts).
export const NO_END_OPEN_HOURS = 3
export const AFTER_END_MINUTES = 30
export const DEFAULT_TIME_ZONE = 'America/Chicago'

export function readMeetingUrl(v) {
  if (v === null || v === undefined || v === '') return { ok: true, value: null }
  if (typeof v !== 'string') return { ok: false, error: 'The meeting link must be text.' }
  const s = v.trim()
  if (!s) return { ok: true, value: null }
  let u
  try { u = new URL(s) } catch { return { ok: false, error: 'The meeting link must be a full https:// address.' } }
  if (u.protocol !== 'https:' || u.username || u.password) return { ok: false, error: 'The meeting link must be a full https:// address.' }
  if (s.length > 500) return { ok: false, error: 'The meeting link is too long.' }
  return { ok: true, value: s }
}

export function readTimeZone(v) {
  if (v === null || v === undefined || v === '') return { ok: true, value: null }
  if (typeof v !== 'string' || v.length > 64 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(v)) return { ok: false, error: 'Invalid time zone.' }
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }) } catch { return { ok: false, error: 'Invalid time zone.' } }
  return { ok: true, value: v }
}

// { startsAt, opensAt, closesAt, state: 'early' | 'open' | 'over' }, or null
// when the task has no start time to count down to.
export function taskJoinWindow({ date, time, timeZone, shiftStart, shiftEnd }, now = new Date()) {
  const tz = timeZone || DEFAULT_TIME_ZONE
  const startTime = shiftStart || time
  if (!startTime) return null
  const start = zonedTimeToUtc(date, startTime, tz)
  if (!start) return null
  let end = shiftEnd ? zonedTimeToUtc(date, shiftEnd, tz) : null
  if (end && end <= start) end = new Date(end.getTime() + 24 * 3600_000) // a shift past midnight
  const closesAt = new Date((end ? end.getTime() : start.getTime() + NO_END_OPEN_HOURS * 3600_000) + AFTER_END_MINUTES * 60_000)
  const opensAt = new Date(start.getTime() - JOIN_OPENS_MINUTES * 60_000)
  const t = now.getTime()
  return { startsAt: start, opensAt, closesAt, state: t < opensAt.getTime() ? 'early' : t > closesAt.getTime() ? 'over' : 'open' }
}
