// express-rate-limit with VolunTrack's defaults (#1400). Every server file
// imports rateLimit from here instead of from the package.
//   - the default key is the caller's address, with IPv6 grouped by its /64
//     (server/addressKey.js), so one phone or home network is one count
//   - the small limits that stop guessing (max 300 or fewer per window: sign-in,
//     codes, PINs, public forms) keep their counts in Postgres, so a restart or
//     a deploy doesn't hand out fresh tries; the big everyday limits stay in
//     memory, since they only stop runaway loops and run on every request
// If the database can't be reached, a limit falls back to counting in memory.
import crypto from 'node:crypto'
import baseRateLimit, { MemoryStore } from 'express-rate-limit'
import { query, hasDatabase } from './db.js'
import { addressKey } from './addressKey.js'

export const PERSIST_MAX = 300

export const addressOnlyKey = (req) => `ip:${addressKey(req.ip)}`

let pruneCountdown = 0

class PostgresStore {
  constructor(prefix) {
    this.prefix = prefix
    this.localKeys = false
    this.memory = new MemoryStore()
  }

  init(options) {
    this.windowMs = options.windowMs
    this.memory.init(options)
  }

  id(key) {
    return crypto.createHash('sha256').update(`${this.prefix}|${key}`).digest('hex')
  }

  async increment(key) {
    if (!hasDatabase()) return this.memory.increment(key)
    try {
      const { rows } = await query(
        `INSERT INTO rate_limit_hits (key, hits, reset_at)
         VALUES ($1, 1, now() + ($2::int * interval '1 millisecond'))
         ON CONFLICT (key) DO UPDATE SET
           hits = CASE WHEN rate_limit_hits.reset_at <= now() THEN 1 ELSE rate_limit_hits.hits + 1 END,
           reset_at = CASE WHEN rate_limit_hits.reset_at <= now() THEN EXCLUDED.reset_at ELSE rate_limit_hits.reset_at END
         RETURNING hits, reset_at`,
        [this.id(key), this.windowMs],
      )
      if (--pruneCountdown <= 0) {
        pruneCountdown = 500
        query("DELETE FROM rate_limit_hits WHERE reset_at < now() - interval '1 hour'").catch(() => {})
      }
      return { totalHits: rows[0].hits, resetTime: new Date(rows[0].reset_at) }
    } catch (error) {
      console.error('rate limit store failed, counting in memory:', error.message)
      return this.memory.increment(key)
    }
  }

  async decrement(key) {
    if (!hasDatabase()) return this.memory.decrement(key)
    await query('UPDATE rate_limit_hits SET hits = GREATEST(hits - 1, 0) WHERE key = $1', [this.id(key)]).catch(() => this.memory.decrement(key))
  }

  async resetKey(key) {
    if (!hasDatabase()) return this.memory.resetKey(key)
    await query('DELETE FROM rate_limit_hits WHERE key = $1', [this.id(key)]).catch(() => this.memory.resetKey(key))
  }
}

// Where in the code this limit was made, so each limit keeps its own counts.
function callSite() {
  const line = new Error().stack.split('\n')[3] || ''
  const m = /([^/\\(]+\.js):(\d+)/.exec(line)
  return m ? `${m[1]}:${m[2]}` : 'unknown'
}

export default function rateLimit(options = {}) {
  const max = typeof options.max === 'number' ? options.max : (typeof options.limit === 'number' ? options.limit : 5)
  const persist = !options.store && max <= PERSIST_MAX && process.env.NODE_ENV !== 'test'
  const { name, ...rest } = options
  return baseRateLimit({
    keyGenerator: addressOnlyKey,
    ...(persist ? { store: new PostgresStore(name || callSite()) } : {}),
    ...rest,
  })
}
