// Badge ladders (#1516): badges that never run out. Each ladder has a few
// hand-picked steps and then keeps going by `every` forever, so there is
// always a next badge. Pure numbers (no translations) so it can be tested;
// titles live in achievements.js. A tier's id is `<prefix>-<value>` and must
// never change once shipped. The fixed badges below the first step (1, 10,
// 50, 100 hours; 3 and 7 days …) stay in BADGES with their own ids.

export const LADDERS = [
  { prefix: 'hours',       metric: 'totalHours',     unit: 'h',            steps: [150, 200, 250, 300, 400, 500, 750, 1000], every: 250 },
  { prefix: 'days',        metric: 'distinctDays',   unit: ' days',        steps: [14, 30, 50, 75, 100], every: 50 },
  { prefix: 'months',      metric: 'distinctMonths', unit: ' months',      steps: [3, 6, 12], every: 6 },
  { prefix: 'month-hours', metric: 'bestMonthHours', unit: 'h in a month', steps: [10, 20, 40, 60, 80, 100], every: 25 },
  { prefix: 'invite',      metric: 'friendsInvited', unit: ' friends',     steps: [10, 25, 50], every: 25, inviteOnly: true },
]

// Never more tiers than this per ladder, so a huge number can't hang a page.
const MAX_TIERS = 2000

/** The value of tier `i` (0-based) on a ladder. */
export function tierValue(ladder, i) {
  const { steps, every } = ladder
  if (i < steps.length) return steps[i]
  return steps[steps.length - 1] + every * (i - steps.length + 1)
}

/** Every tier value reached at `current`, plus the next one still to earn. */
export function ladderTiers(ladder, current) {
  const reached = []
  let i = 0
  while (i < MAX_TIERS && tierValue(ladder, i) <= (Number(current) || 0)) {
    reached.push(tierValue(ladder, i))
    i += 1
  }
  return { reached, next: i < MAX_TIERS ? tierValue(ladder, i) : null, index: i }
}

/** The tier index of a value, or -1 when the value isn't a tier. */
export function tierIndex(ladder, value) {
  const v = Number(value)
  const at = ladder.steps.indexOf(v)
  if (at >= 0) return at
  const last = ladder.steps[ladder.steps.length - 1]
  const extra = (v - last) / ladder.every
  return Number.isInteger(extra) && extra > 0 && extra <= MAX_TIERS ? ladder.steps.length - 1 + extra : -1
}

/** `{ ladder, value, index }` for a tier id like `hours-500`, else null. */
export function parseLadderId(id) {
  const m = /^(.+)-(\d+)$/.exec(String(id || ''))
  if (!m) return null
  const ladder = LADDERS.find((l) => l.prefix === m[1])
  if (!ladder) return null
  const index = tierIndex(ladder, m[2])
  return index < 0 ? null : { ladder, value: Number(m[2]), index }
}
