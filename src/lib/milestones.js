// Hour milestones worth a Story (#1443): 10, 25, 50, 75, 100, then every 50
// to 300, every 100 to 1,000. `milestoneToShare()` offers the newest one
// reached once per account per device. The first time it runs for an account
// on a device it only records where they are, so people who passed 100 hours
// before this existed aren't offered an old milestone.

export const MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000]

const KEY = 'voluntrack:milestone-seen'

/** The highest milestone at or below `hours`, or 0. */
export function latestMilestone(hours) {
  const h = Number(hours) || 0
  let best = 0
  for (const m of MILESTONES) if (h >= m) best = m
  return best
}

function readAll(storage) {
  try {
    const v = JSON.parse(storage.getItem(KEY) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

function writeSeen(storage, userId, value) {
  try {
    const all = readAll(storage)
    all[userId] = value
    storage.setItem(KEY, JSON.stringify(all))
  } catch { /* storage blocked: it may be offered again, which is harmless */ }
}

/**
 * The milestone to offer now, or null. Records a baseline on first use.
 * @param {{ userId: string, hours: number, storage?: Storage }} args
 */
export function milestoneToShare({ userId, hours, storage = globalThis.localStorage }) {
  if (!userId || !storage) return null
  const latest = latestMilestone(hours)
  const all = readAll(storage)
  if (!(userId in all)) {
    writeSeen(storage, userId, latest)
    return null
  }
  const seen = Number(all[userId]) || 0
  return latest > seen ? latest : null
}

/** Don't offer this milestone (or any below it) again on this device. */
export function markMilestoneSeen({ userId, milestone, storage = globalThis.localStorage }) {
  if (!userId || !storage) return
  const seen = Number(readAll(storage)[userId]) || 0
  if (milestone > seen) writeSeen(storage, userId, milestone)
}
