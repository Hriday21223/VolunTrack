import { isDatabaseDownError } from './dbDown.js'

// Sets the database up at start-up, and keeps trying by itself if the
// database was down then (Neon's quota, an outage). Before this, a backend
// that started during an outage never created new tables or loaded its email
// keys until someone restarted it by hand.
//
// Only a database-down error is retried; a real bug in the set-up is logged
// once and left alone. While it's waiting there is one failed connection per
// try, at most every 15 minutes, and nothing at all once the set-up worked,
// so it doesn't keep a healthy database awake.
export const INIT_RETRY_MS = [60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 15 * 60_000]

export async function initDatabaseWithRetry({ init, onReady = () => {}, delays = INIT_RETRY_MS, schedule = defaultSchedule, log = console }, attempt = 0) {
  try {
    await init()
    log.log(attempt === 0 ? 'Database ready.' : `Database ready (after ${attempt} ${attempt === 1 ? 'retry' : 'retries'}).`)
    if (attempt > 0) await onReady()
    return true
  } catch (error) {
    log.error('Database init failed:', error?.message || error)
    if (!isDatabaseDownError(error)) return false
    const wait = delays[Math.min(attempt, delays.length - 1)]
    log.log(`The database looks down; trying the set-up again in ${Math.round(wait / 60_000)} min.`)
    schedule(() => initDatabaseWithRetry({ init, onReady, delays, schedule, log }, attempt + 1), wait)
    return false
  }
}

function defaultSchedule(fn, ms) {
  const t = setTimeout(() => { fn().catch((e) => console.error('database init retry failed:', e?.message || e)) }, ms)
  // The server's own listener keeps the process alive.
  t.unref?.()
}
