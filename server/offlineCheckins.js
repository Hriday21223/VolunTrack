// Offline badge check-in (#1842, part of #1805). Pure: no database, so the
// rules are tested in tests/offlineCheckins.test.js.
//
// A Task Maker's kiosk scans volunteers' badge QR codes (`/badge/<code>`)
// even with no signal. Each scan waits on the device as
// { id, code, at } and is sent later to
// POST /api/school/public-tasks/:id/offline-checkins. The server keeps every
// scan id it has seen for that task, so a scan sent twice (a retry after a
// lost answer) is only counted once.

export const MAX_SCANS_PER_SYNC = 200
// A device clock a little ahead is fine; further ahead is refused.
export const CLOCK_SKEW_MS = 5 * 60 * 1000
// The same badge scanned again within this long is the same arrival.
export const REPEAT_MS = 2 * 60 * 1000
export const CHECKOUT_AFTER_MS = 10 * 60 * 1000

const ID_RE = /^[A-Za-z0-9-]{8,64}$/
const BADGE_RE = /^[A-Za-z0-9]{12}$/

// The badge code from what the camera read: a `/badge/<code>` link from any
// host, or the bare code. → code or null.
export function badgeCodeFrom(text) {
  const raw = String(text || '').trim()
  if (BADGE_RE.test(raw)) return raw
  try {
    const u = new URL(raw)
    const m = u.pathname.match(/^\/badge\/([A-Za-z0-9]{12})\/?$/)
    if (m) return m[1]
  } catch { /* not a link */ }
  return null
}

// Checks a sync request's scans. `earliest` is the first moment a scan may
// be from (the start of the day before the event). Bad scans are skipped
// and reported, never the whole batch. → { scans, rejected } or { error }.
export function readScans(input, { now = Date.now(), earliest = 0 } = {}) {
  if (!Array.isArray(input)) return { error: 'Send the scans as a list.' }
  if (input.length === 0) return { error: 'There are no scans to send.' }
  if (input.length > MAX_SCANS_PER_SYNC) return { error: `Send at most ${MAX_SCANS_PER_SYNC} scans at a time.` }
  const scans = []
  const rejected = []
  const seen = new Set()
  for (const s of input) {
    const id = typeof s?.id === 'string' ? s.id : ''
    if (!ID_RE.test(id)) { rejected.push({ id: id.slice(0, 64) || null, result: 'bad_scan' }); continue }
    if (seen.has(id)) continue
    seen.add(id)
    const code = badgeCodeFrom(s.code)
    const at = Date.parse(typeof s.at === 'string' ? s.at : '')
    if (!code || !Number.isFinite(at)) { rejected.push({ id, result: 'bad_scan' }); continue }
    if (at > now + CLOCK_SKEW_MS || at < earliest) { rejected.push({ id, result: 'wrong_time' }); continue }
    // Never later than now, whatever the device's clock said.
    scans.push({ id, code, at: new Date(Math.min(at, now)) })
  }
  scans.sort((a, b) => a.at - b.at)
  return { scans, rejected }
}

// What one scan does to a sign-up, given its check-in times so far.
// → 'check_in' | 'check_out' | 'repeat' | 'too_soon' | 'already_done'
export function decideScan(signup, at) {
  const t = new Date(at).getTime()
  const inAt = signup.checked_in_at ? new Date(signup.checked_in_at).getTime() : null
  const outAt = signup.checked_out_at ? new Date(signup.checked_out_at).getTime() : null
  if (inAt == null) return 'check_in'
  if (outAt != null) return Math.abs(t - outAt) < REPEAT_MS ? 'repeat' : 'already_done'
  if (t - inAt < REPEAT_MS) return 'repeat'
  if (t - inAt < CHECKOUT_AFTER_MS) return 'too_soon'
  return 'check_out'
}
