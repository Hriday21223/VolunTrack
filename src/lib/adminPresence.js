// Team chat presence (#1247): plain words for whether an admin is online,
// when they were last seen, and whether they're away or off. Pure, for tests.
// Dates are Chicago calendar days (YYYY-MM-DD), like admin time off.
const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
const addDays = (s, n) => new Date(Date.parse(`${s}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10) // eslint-disable-line no-restricted-syntax -- a calendar day already, noon UTC

export const chicagoToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(now)

export function lastSeenText(p, now = Date.now()) {
  if (!p) return ''
  if (p.me) return 'You'
  if (p.online) return 'Online'
  if (!p.lastSeen) return 'Not seen yet'
  const mins = Math.round((now - new Date(p.lastSeen).getTime()) / 60000)
  if (mins < 60) return `Last seen ${Math.max(mins, 2)} min ago`
  if (mins < 24 * 60) return `Last seen ${Math.round(mins / 60)} h ago`
  return `Last seen ${new Date(p.lastSeen).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}

/** "Off until Wed, Dec 9", "Away · back Monday", "Off tomorrow", "Off Mon, Dec 21 – Wed, Dec 23", or '' */
export function offText(p, today = chicagoToday()) {
  if (!p) return ''
  const t = p.timeOff
  if (t && t.startsOn <= today) return t.endsOn === today ? 'Off today' : `Off until ${day(t.endsOn)}`
  if (p.away) return p.away.note ? `Away · ${p.away.note}` : 'Away'
  if (t) {
    const span = t.startsOn === t.endsOn ? '' : ` – ${day(t.endsOn)}`
    if (t.startsOn === addDays(today, 1)) return t.startsOn === t.endsOn ? 'Off tomorrow' : `Off from tomorrow until ${day(t.endsOn)}`
    return `Off ${day(t.startsOn)}${span}`
  }
  return ''
}

/** off now (time off today or away mode) vs coming up, for the colour */
export const isOffNow = (p, today = chicagoToday()) => Boolean(p && ((p.timeOff && p.timeOff.startsOn <= today) || p.away))
