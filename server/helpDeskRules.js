// Help desk rules (#1132), pure so they can be tested: when the team takes
// new chats, and how long someone in line can expect to wait.

export const DEFAULT_SETTINGS = Object.freeze({
  accepting: true,
  // #1141: new chats only while at least one admin has pressed "I'm on".
  needHelperOn: true,
  hours: { on: false, tz: 'America/Chicago', from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] },
})

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

function validZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false }
}

// The settings the main admin saved, cleaned; anything unusable falls back
// to the default, so a bad value can never close the desk by accident.
export function cleanSettings(input) {
  const src = input && typeof input === 'object' ? input : {}
  const h = src.hours && typeof src.hours === 'object' ? src.hours : {}
  const d = DEFAULT_SETTINGS.hours
  const days = Array.isArray(h.days) ? [...new Set(h.days.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : d.days
  return {
    accepting: src.accepting !== false,
    needHelperOn: src.needHelperOn !== false,
    hours: {
      on: h.on === true,
      tz: typeof h.tz === 'string' && validZone(h.tz) ? h.tz : d.tz,
      from: TIME.test(h.from) ? h.from : d.from,
      to: TIME.test(h.to) ? h.to : d.to,
      days: days.length ? days : d.days,
    },
  }
}

// Weekday (0 = Sunday) and "HH:MM" at `now` in a time zone.
export function localClock(now, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((p) => [p.type, p.value]))
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday)
  return { day, time: `${parts.hour}:${parts.minute}` }
}

// Whether a new chat may start now. People already in line are answered
// whatever this says. `helperOn`: is any admin switched on right now.
export function takingChats(settings, now = new Date(), helperOn = true) {
  const s = cleanSettings(settings)
  if (!s.accepting) return false
  if (s.needHelperOn && !helperOn) return false
  if (!s.hours.on) return true
  const { day, time } = localClock(now, s.hours.tz)
  const { from, to, days } = s.hours
  if (from === to) return days.includes(day)
  if (from < to) return days.includes(day) && time >= from && time < to
  // Overnight, like 20:00–02:00: the late part belongs to the day it began.
  if (time >= from) return days.includes(day)
  if (time < to) return days.includes((day + 6) % 7)
  return false
}

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

// Minutes until someone joins, for the person at `position` in line (1 =
// next), from how long recent chats waited. null when there's no history.
export function estimateMinutes(recentWaitMinutes, position) {
  const m = median(recentWaitMinutes)
  if (m == null || !(position >= 1)) return null
  return Math.min(120, Math.max(1, Math.round(m * position)))
}
