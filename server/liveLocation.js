// Live location at events (#1629): the pure rules and the in-memory store.
//
// A volunteer may share where they are with the event's organizer, co-hosts
// and their own linked parents, only while they are checked in. The rules:
//   1. Off unless the volunteer turns it on for that event (per sign-up).
//   2. An under-13 also needs a linked parent's OK (once, on the child).
//   3. It stops at check-out, or MAX_SHARE_HOURS after check-in at the latest.
//   4. No history: only the newest point is kept, in this server's memory,
//      never in the database, and it is forgotten after POINT_TTL_MS.
//   5. The phone asks for location only on the tap that turns it on, and the
//      page says why.

export const POINT_TTL_MS = 2 * 60 * 1000
export const MAX_SHARE_HOURS = 12
export const SEND_EVERY_MS = 30 * 1000

// The newest point per task and volunteer. Never written anywhere else.
const points = new Map()
const keyOf = (taskId, userId) => `${taskId}\u0000${userId}`

// A point from the phone, or null when it isn't a real position.
export function readPoint(body) {
  const lat = Number(body?.lat)
  const lng = Number(body?.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (lat === 0 && lng === 0) return null
  const acc = Number(body?.accuracy)
  // Six decimals is about 10 cm; more is noise.
  const round = (n) => Math.round(n * 1e6) / 1e6
  return {
    lat: round(lat),
    lng: round(lng),
    accuracy: Number.isFinite(acc) && acc >= 0 ? Math.min(Math.round(acc), 100000) : null,
  }
}

// Whether this sign-up may share right now. `now` is a Date.
export function sharingState({ approved, checkedInAt, checkedOutAt, optedIn, under13, parentOk, now = new Date() }) {
  if (!approved) return { can: false, reason: 'not_approved' }
  if (under13 && !parentOk) return { can: false, reason: 'needs_parent' }
  if (!checkedInAt) return { can: false, reason: 'not_checked_in' }
  if (checkedOutAt) return { can: false, reason: 'checked_out' }
  const since = now.getTime() - new Date(checkedInAt).getTime()
  if (!(since >= 0) || since > MAX_SHARE_HOURS * 3600 * 1000) return { can: false, reason: 'too_long' }
  if (!optedIn) return { can: false, reason: 'off' }
  return { can: true, reason: null }
}

// Whether someone counts as under 13 today. `today` is YYYY-MM-DD.
export function isUnder13({ under13, turns13On }, today) {
  if (!under13) return false
  if (!turns13On) return true
  return String(turns13On).slice(0, 10) > today
}

export function savePoint(taskId, userId, point, now = Date.now()) {
  points.set(keyOf(taskId, userId), { ...point, at: now })
}

export function forgetPoint(taskId, userId) {
  points.delete(keyOf(taskId, userId))
}

// The newest point, or null when there is none or it's too old (and then it's dropped).
export function pointFor(taskId, userId, now = Date.now()) {
  const k = keyOf(taskId, userId)
  const p = points.get(k)
  if (!p) return null
  if (now - p.at > POINT_TTL_MS) { points.delete(k); return null }
  return p
}

// Drop every point that's too old. Called on each write so memory stays small.
export function pruneOld(now = Date.now()) {
  for (const [k, p] of points) if (now - p.at > POINT_TTL_MS) points.delete(k)
}

// For tests.
export function _clearAll() { points.clear() }
export function _size() { return points.size }
