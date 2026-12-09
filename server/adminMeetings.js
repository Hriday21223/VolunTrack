// Admin calendar (#1249): meetings admins book with each other, a school or
// an organization. No admin can be in two meetings at once, or in a meeting
// on a day of their approved time off (#1243). The pure helpers here are
// shared by the routes (server/routes/adminMeetings.js) and the tests.
import { zonedTimeToUtc } from './schoolEvents.js'

export const KINDS = { team: 'Team meeting', school: 'School meeting', org: 'Organization meeting', other: 'Other' }
export const MAX_TITLE = 120
export const MAX_NOTES = 1000
export const MAX_WITH = 120
export const MAX_ATTENDEES = 20
export const MIN_MINUTES = 5
export const MAX_MINUTES = 8 * 60
export const MAX_AHEAD_DAYS = 366
export const OFFICE_TZ = 'America/Chicago'

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/**
 * Checks a meeting from the form. `now` is a ms timestamp. Attendees are
 * checked against the real admins by the route. → fields or { error }.
 */
export function readMeeting(body, now = Date.now()) {
  const title = clean(body?.title, MAX_TITLE + 1)
  if (!title) return { error: 'Give the meeting a title.' }
  if (title.length > MAX_TITLE) return { error: `Keep the title under ${MAX_TITLE} characters.` }
  const kind = String(body?.kind || 'team')
  if (!KINDS[kind]) return { error: 'Pick what kind of meeting it is.' }
  const start = Date.parse(body?.startsAt)
  const end = Date.parse(body?.endsAt)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { error: 'Pick a day and time.' }
  const minutes = Math.round((end - start) / 60000)
  if (minutes < MIN_MINUTES) return { error: 'The meeting has to end after it starts.' }
  if (minutes > MAX_MINUTES) return { error: 'A meeting can be at most 8 hours.' }
  if (start < now - 5 * 60000) return { error: 'That time has already passed.' }
  if (start > now + MAX_AHEAD_DAYS * 864e5) return { error: 'Book at most a year ahead.' }
  const withName = kind === 'team' ? '' : clean(body?.withName, MAX_WITH)
  if ((kind === 'school' || kind === 'org') && !withName) return { error: kind === 'school' ? 'Which school is it with?' : 'Which organization is it with?' }
  const link = String(body?.link || '').trim()
  if (link && (!/^https:\/\/[^\s]+$/i.test(link) || link.length > 500)) return { error: 'The meeting link must start with https://.' }
  const notes = String(body?.notes || '').trim()
  if (notes.length > MAX_NOTES) return { error: `Keep the notes under ${MAX_NOTES} characters.` }
  const attendees = [...new Set((Array.isArray(body?.attendees) ? body.attendees : []).map(String))]
  if (attendees.length > MAX_ATTENDEES) return { error: `At most ${MAX_ATTENDEES} people in one meeting.` }
  return { title, kind, withName: withName || null, startsAt: new Date(start), endsAt: new Date(end), link: link || null, notes: notes || null, attendees }
}

/** Do two [start, end) spans overlap? Back-to-back meetings don't. */
export const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd

/** The calendar day (YYYY-MM-DD) a moment falls on in a time zone. */
export function dayIn(ms, timeZone = OFFICE_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms))
}

export function validTimeZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false }
}

const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10)

/**
 * Free times for everyone picked: steps through each day's working hours in
 * the asker's time zone and keeps the starts where nobody is busy and nobody
 * is on time off. busy: [{ start, end }] in ms; offDays: Set of Chicago dates.
 */
export function freeSlots({ busy, offDays = new Set(), from, days = 5, minutes = 30, timeZone = OFFICE_TZ, dayStart = '09:00', dayEnd = '17:00', weekends = false, step = 30, now = Date.now(), limit = 12 }) {
  const out = []
  const len = minutes * 60000
  for (let i = 0; i < days && out.length < limit; i++) {
    const ymd = addDays(from, i)
    const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay()
    if (!weekends && (dow === 0 || dow === 6)) continue
    const open = zonedTimeToUtc(ymd, dayStart, timeZone)?.getTime()
    const close = zonedTimeToUtc(ymd, dayEnd, timeZone)?.getTime()
    if (!open || !close) continue
    for (let t = open; t + len <= close && out.length < limit; t += step * 60000) {
      if (t < now + 10 * 60000) continue
      if (offDays.has(dayIn(t)) || offDays.has(dayIn(t + len - 1))) continue
      if (busy.some((b) => overlaps(t, t + len, b.start, b.end))) continue
      out.push({ startsAt: new Date(t).toISOString(), endsAt: new Date(t + len).toISOString() })
    }
  }
  return out
}
