// Booking a call with a VolunTrack admin (server/routes/booking.js).
const apiUrl = import.meta.env.VITE_API_URL || '/api'

export async function bookingApi(path = '', body) {
  const token = localStorage.getItem('voluntrack:auth_token')
  const r = await fetch(`${apiUrl}/booking${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || ''), { status: r.status })
  return d
}

export const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

const pad = (n) => String(n).padStart(2, '0')
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Open times → Map of this device's day (YYYY-MM-DD) → its times, in order. */
export function slotsByDay(slots) {
  const by = new Map()
  for (const s of slots) {
    const k = dayKey(new Date(s.startsAt))
    if (!by.has(k)) by.set(k, [])
    by.get(k).push(s)
  }
  return by
}

/** The weeks of a month (YYYY-MM), Sunday first; null outside it. */
export function monthGrid(month) {
  const [y, m] = month.split('-').map(Number)
  const cells = Array(new Date(y, m - 1, 1).getDay()).fill(null)
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) cells.push(`${month}-${pad(d)}`)
  while (cells.length % 7) cells.push(null)
  return cells
}
