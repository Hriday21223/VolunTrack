// When the database can't be reached (Neon's free plan ran out of compute on
// Nov 23 and paused it for a week, #1061), every route's own catch answered
// its own vague 500 ("Could not fetch tasks."), and every scheduled job went
// red and emailed the owner on each run. query() in db.js notes whether the
// last attempt reached the database; while it didn't, databaseDownMiddleware
// turns any 5xx answer into one clear 503 the app shows as a banner and the
// scheduled jobs read as "skip this run" (`maintenance: true`, the same flag
// MAINTENANCE_MODE's answer carries).

export const DATABASE_DOWN_MESSAGE = 'VolunTrack is down for maintenance right now. Please try again later.'

// Connection-level failures only: a bad query (syntax, constraint) is a bug
// and keeps its own 500.
const DOWN_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', '57P01', '57P02', '57P03', '53300', '08000', '08001', '08003', '08004', '08006'])
const DOWN_TEXT = /compute time quota|exceeded the .*quota|endpoint .*(disabled|suspended)|connection terminated|timeout exceeded when trying to connect|could not connect|too many connections|the database system is (starting up|shutting down)/i

export function isDatabaseDownError(err) {
  if (!err) return false
  if (DOWN_CODES.has(err.code)) return true
  return DOWN_TEXT.test(String(err.message || ''))
}

let downSince = 0
// A failure counts for this long, so a request that fails for another reason
// a while after the outage ended isn't mislabelled.
const DOWN_FOR_MS = 2 * 60 * 1000
let lastFailureAt = 0

/** Called by query() after every attempt. */
export function noteDatabaseResult(err) {
  if (!err) { downSince = 0; lastFailureAt = 0; return }
  if (!isDatabaseDownError(err)) return
  lastFailureAt = Date.now()
  if (!downSince) downSince = lastFailureAt
}

export function databaseDown(now = Date.now()) {
  return Boolean(downSince) && now - lastFailureAt < DOWN_FOR_MS
}

/** Express middleware: a 5xx while the database is down becomes the 503. */
export function databaseDownMiddleware(_req, res, next) {
  const json = res.json.bind(res)
  res.json = (body) => {
    if (res.statusCode >= 500 && databaseDown()) {
      res.status(503)
      res.set('Retry-After', '300')
      return json({ error: DATABASE_DOWN_MESSAGE, maintenance: true, databaseDown: true })
    }
    return json(body)
  }
  next()
}
