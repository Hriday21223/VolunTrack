// Personal challenges (#1490): each student gets an automatic challenge,
// "log N hours by <date>", with a random length (7–21 days) and hours scaled
// to it. Pure, so tests/personalChallenge.test.js can check it; the card
// (src/components/PersonalChallengeCard.jsx) keeps the state on the device.
// "Random" is seeded by the account and the challenge number, so the same
// challenge comes back after a reload or on another device.

const LENGTHS = [7, 10, 14, 21] // days
const RATES = [0.3, 0.4, 0.5, 0.6] // hours a day

function hash(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h >>> 0
}

// Day arithmetic on YYYY-MM-DD strings, in UTC so time zones can't shift it.
const toDay = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000
const fromDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10) // eslint-disable-line no-restricted-syntax -- a UTC day number, not "today"
export const addDays = (iso, days) => fromDay(toDay(iso) + days)

/** Challenge number `n` for this account, starting on `start` (YYYY-MM-DD). */
export function makeChallenge(userId, n, start) {
  const h = hash(`${userId}:${n}`)
  const days = LENGTHS[h % LENGTHS.length]
  const hours = Math.max(2, Math.round(days * RATES[(h >>> 8) % RATES.length]))
  return { n, start, end: addDays(start, days - 1), days, hours }
}

/** How a challenge stands on `today`, from the student's logs. */
export function challengeStatus(challenge, logs, today) {
  const done = (logs || [])
    .filter((l) => (l.verificationStatus || l.verification_status) !== 'rejected')
    .filter((l) => l.date && l.date >= challenge.start && l.date <= challenge.end)
    .reduce((s, l) => s + (Number(l.hours) || 0), 0)
  const hoursDone = Math.round(done * 100) / 100
  const complete = hoursDone >= challenge.hours
  const daysLeft = Math.max(0, toDay(challenge.end) - toDay(today) + 1)
  return {
    hoursDone,
    percent: Math.min(1, hoursDone / challenge.hours),
    complete,
    expired: !complete && today > challenge.end,
    daysLeft,
  }
}

// The device's challenge choices (#1496, #1498): { [userId]: { joined: true, n,
// start } | { off: true, n } }. Shared by the card and the sign-up form.
export const CHALLENGE_KEY = 'voluntrack:challenge'
export function readChallengeChoices() {
  try { return JSON.parse(localStorage.getItem(CHALLENGE_KEY) || '{}') || {} } catch { return {} }
}
export function saveChallengeChoice(userId, value) {
  try { localStorage.setItem(CHALLENGE_KEY, JSON.stringify({ ...readChallengeChoices(), [userId]: value })) } catch { /* storage blocked */ }
}
