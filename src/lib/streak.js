// Weekly streak on the dashboard (#497): weeks in a row (Mon–Sun) with
// hours logged. Rejected hours don't count, the same rule as badges and goals.
// The week in progress keeps the streak alive: until it ends, a streak that
// ran through last week is "at risk", not broken.
//
// Streak freezes (#1559): every FREEZE_EVERY weeks logged in a streak earns a
// freeze (at most MAX_FREEZES saved). One empty week in the middle of a streak
// spends a freeze and the streak carries on; the frozen week doesn't add to
// the count. Two empty weeks in a row still end it. Everything is worked out
// from the logs, so it's the same on every device and nothing is stored.
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns'

export const FREEZE_EVERY = 4
export const MAX_FREEZES = 2

const weekKey = (d) => format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd')

/**
 * @param logs  the student's logs ({ date: 'yyyy-MM-dd', hours, verificationStatus })
 * @param today defaults to now
 * @returns {{ current: number, best: number, thisWeekLogged: boolean, atRisk: boolean,
 *   freezes: number, frozenLastWeek: boolean, nextFreezeIn: number }}
 *   `current` counts this week when it has hours, else runs through last week;
 *   `atRisk` means the streak is alive but this week has nothing yet;
 *   `freezes` is how many are saved for the next empty week;
 *   `frozenLastWeek` means a freeze kept the streak going over last week;
 *   `nextFreezeIn` is how many more logged weeks earn the next one (0 when full).
 */
export function weekStreak(logs, today = new Date()) {
  const todayKey = format(today, 'yyyy-MM-dd')
  const weeks = new Set()
  for (const l of logs || []) {
    if ((l.verificationStatus || l.verification_status) === 'rejected') continue
    if (!(Number(l.hours) > 0) || !l.date || l.date > todayKey) continue
    weeks.add(weekKey(parseISO(l.date)))
  }

  const thisWeek = startOfWeek(today, { weekStartsOn: 1 })
  const thisWeekLogged = weeks.has(weekKey(thisWeek))
  const empty = { current: 0, best: 0, thisWeekLogged, atRisk: false, freezes: 0, frozenLastWeek: false, nextFreezeIn: FREEZE_EVERY }
  if (weeks.size === 0) return empty

  // Walk every week from the first one logged up to the last finished week
  // (or this week, once it has hours). This week, while still empty, can't
  // break anything yet.
  const sorted = [...weeks].sort()
  const end = thisWeekLogged ? thisWeek : addDays(thisWeek, -7)
  let cursor = parseISO(sorted[0])
  let run = 0
  let best = 0
  let freezes = 0
  let earned = 0 // weeks logged towards the next freeze
  let lastFrozen = false
  let frozenLastWeek = false
  const lastWeekKey = weekKey(addDays(thisWeek, -7))
  while (differenceInCalendarDays(end, cursor) >= 0) {
    const key = weekKey(cursor)
    if (weeks.has(key)) {
      run += 1
      lastFrozen = false
      earned += 1
      if (earned >= FREEZE_EVERY) {
        earned = 0
        freezes = Math.min(MAX_FREEZES, freezes + 1)
      }
    } else if (run > 0 && freezes > 0 && !lastFrozen) {
      freezes -= 1
      lastFrozen = true
      if (key === lastWeekKey) frozenLastWeek = true
    } else {
      run = 0
      freezes = 0
      earned = 0
      lastFrozen = false
    }
    best = Math.max(best, run)
    cursor = addDays(cursor, 7)
  }

  const current = run
  return {
    current,
    best,
    thisWeekLogged,
    atRisk: !thisWeekLogged && current > 0,
    freezes: current > 0 ? freezes : 0,
    frozenLastWeek: current > 0 && frozenLastWeek,
    nextFreezeIn: freezes >= MAX_FREEZES ? 0 : FREEZE_EVERY - earned,
  }
}
