// Help desk roster (#1268) and @mentions in Team chat (#1271): the pure parts,
// tested in tests/adminRoster.test.js.
//
// A roster shift is weekly: a weekday (0 = Sunday) and a start and end time
// in the help desk's own time zone (its chat hours' `tz`), same day only.

export const MAX_SHIFTS = 150
export const REMIND_MINUTES = 10 // a shift's reminder goes this long before it starts
export const GAP_WARN_MINUTES = 60 // the main admin hears about a gap this long before it
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/
export const toMin = (t) => { const m = TIME.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
export const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`

/** { weekday, from, to } from a request, or { error }. "24:00" is allowed as an end. */
export function readRosterShift(body) {
  const weekday = Number(body?.weekday)
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return { error: 'Pick a day of the week.' }
  const from = toMin(body?.from)
  const to = String(body?.to) === '24:00' ? 1440 : toMin(body?.to)
  if (from === null || to === null) return { error: 'Pick a start and end time.' }
  if (from % 15 || to % 15) return { error: 'Use times on the quarter hour.' }
  if (to <= from) return { error: 'The shift has to end after it starts, on the same day.' }
  return { weekday, from: fromMin(from), to: to === 1440 ? '24:00' : fromMin(to) }
}

const endMin = (t) => (t === '24:00' ? 1440 : toMin(t))

/** Does a new shift overlap one of the same person's on that day? */
export function overlapsOwn(shift, others) {
  const a = toMin(shift.from); const b = endMin(shift.to)
  return others.some((o) => o.weekday === shift.weekday && toMin(o.from) < b && a < endMin(o.to))
}

/**
 * The open chat hours nobody covers, per weekday: [{ weekday, from, to }].
 * Only when chat hours are on and same-day (from < to); otherwise null
 * (open all day, or overnight hours we don't check).
 */
export function rosterGaps(shifts, hours) {
  if (!hours?.on) return null
  const open = toMin(hours.from); const close = toMin(hours.to)
  if (open === null || close === null || close <= open) return null
  const out = []
  for (const day of [...(hours.days || [])].sort((x, y) => x - y)) {
    const spans = shifts.filter((s) => s.weekday === day).map((s) => [toMin(s.from), endMin(s.to)]).sort((x, y) => x[0] - y[0])
    let at = open
    for (const [a, b] of spans) {
      if (b <= at) continue
      if (a > at) out.push({ weekday: day, from: fromMin(at), to: fromMin(Math.min(a, close)) })
      at = Math.max(at, b)
      if (at >= close) break
    }
    if (at < close) out.push({ weekday: day, from: fromMin(at), to: fromMin(close) })
  }
  return out.filter((g) => toMin(g.from) < toMin(g.to))
}

/** Minutes from `nowTime` ("HH:MM") until `t` on the same day (negative = past). */
export const minutesUntil = (t, nowTime) => toMin(t) - toMin(nowTime)

/** "2:30 PM" for "14:30". */
export function clockText(t) {
  const n = endMin(t)
  if (n === 1440 || n === 0) return t === '24:00' ? 'midnight' : '12:00 AM'
  const h = Math.floor(n / 60); const m = n % 60
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

// ---- @mentions ----

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The admins a message mentions, from `people` ([{ id, name }], the room's
 * members). "@Casey" matches a first name only when no one else shares it;
 * "@Casey Co" matches the full name. Case-insensitive; the name must end at a
 * non-letter. Never the sender.
 */
export function findMentions(body, people, senderId) {
  const text = norm(body)
  if (!text.includes('@')) return []
  const firstCount = new Map()
  for (const p of people) { const f = norm(p.name).split(' ')[0]; if (f) firstCount.set(f, (firstCount.get(f) || 0) + 1) }
  const found = new Set()
  const at = (needle) => {
    let i = text.indexOf(`@${needle}`)
    while (i !== -1) {
      const after = text[i + 1 + needle.length]
      if (!after || !/[\p{L}\p{N}]/u.test(after)) return true
      i = text.indexOf(`@${needle}`, i + 1)
    }
    return false
  }
  for (const p of people) {
    if (!p.id || p.id === senderId) continue
    const full = norm(p.name)
    if (!full) continue
    const first = full.split(' ')[0]
    if (at(full) || (firstCount.get(first) === 1 && at(first))) found.add(p.id)
  }
  return [...found]
}
