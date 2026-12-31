// API keys for the public API (#622). A key belongs to a school (its main
// admin makes it), an organization, or an event organizer, and carries
// scopes saying what it may read.
//
// The key looks like vt_live_<prefix>_<secret> (vt_test_… for test mode). We
// store the prefix (to find the row and to show which key is which) and a
// SHA-256 of the whole key; the key itself is shown once, at creation. The
// secret is 32 random bytes, so a plain hash is enough (no need for a slow
// password hash): it can't be guessed, only leaked.
//
// authenticateApiKey() is the only way into /api/v1. It is separate from the
// app's session auth: a key never works on the app's own routes, and a
// session token never works on /api/v1.
import crypto from 'node:crypto'
import { query } from './db.js'
import { uid } from './ids.js'
import { schoolIsActive, schoolActiveCols } from './plans.js'
import {
  statusClass, pathPattern, usageDay, fillDays, summarizeCodes, limitStatus,
  USAGE_DAYS, USAGE_KEEP_DAYS, RECENT_ERRORS, USAGE_TZ,
} from './apiUsage.js'

export const MAX_KEYS_PER_OWNER = 10
// The per-key limit on /api/v1 (server/routes/apiV1.js), also read by the usage page.
export const KEY_LIMIT_PER_WINDOW = 600
export const KEY_LIMIT_WINDOW_MINUTES = 15
export const OWNER_TYPES = ['school', 'organization', 'organizer']

// What each kind of owner may give a key. hours:write (#1382) approves, sends
// back and adds hours; everything else reads.
export const SCOPES_BY_OWNER = {
  school: ['students:read', 'hours:read', 'progress:read', 'reports:read', 'hours:write'],
  organization: ['students:read', 'hours:read', 'progress:read', 'reports:read', 'hours:write'],
  organizer: ['events:read'],
}
export const ALL_SCOPES = [...new Set(Object.values(SCOPES_BY_OWNER).flat())]

const KEY_RE = /^vt_(live|test)_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$/

export class ApiKeyError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')

/** A new key: { prefix, key, hash }. The key is returned once and never stored. */
export function generateKey(mode = 'live') {
  const prefix = crypto.randomBytes(8).toString('hex').slice(0, 8)
  const secret = crypto.randomBytes(32).toString('base64url')
  const key = `vt_${mode}_${prefix}_${secret}`
  return { prefix, key, hash: sha256(key) }
}

/**
 * Who the signed-in account can make keys for, from its role:
 * { ownerType, ownerId } or null.
 */
export async function keyOwnerFor(auth) {
  if (!auth?.sub) return null
  if (auth.role === 'school') {
    const { rows } = await query('SELECT school_id FROM users WHERE id = $1', [auth.sub])
    return rows[0]?.school_id ? { ownerType: 'school', ownerId: rows[0].school_id } : null
  }
  if (auth.role === 'org') {
    const { rows } = await query('SELECT organization_id FROM users WHERE id = $1', [auth.sub])
    return rows[0]?.organization_id ? { ownerType: 'organization', ownerId: rows[0].organization_id } : null
  }
  if (auth.role === 'volunteer') return { ownerType: 'organizer', ownerId: auth.sub }
  return null
}

const toApi = (r) => ({
  id: r.id,
  name: r.name,
  prefix: `vt_${r.mode}_${r.prefix}`,
  mode: r.mode,
  scopes: r.scopes,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  revokedAt: r.revoked_at,
})

export async function listKeys({ ownerType, ownerId }) {
  const { rows } = await query(
    `SELECT * FROM api_keys WHERE owner_type = $1 AND owner_id = $2
      ORDER BY revoked_at IS NOT NULL, created_at DESC LIMIT 50`,
    [ownerType, ownerId],
  )
  return rows.map(toApi)
}

export async function createKey({ ownerType, ownerId }, createdBy, { name, scopes, mode = 'live' } = {}) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!clean) throw new ApiKeyError('Give the key a name, like "PowerSchool sync".')
  if (!['live', 'test'].includes(mode)) throw new ApiKeyError('mode must be live or test.')
  const allowed = SCOPES_BY_OWNER[ownerType] || []
  const picked = [...new Set(Array.isArray(scopes) ? scopes : [])]
  if (picked.length === 0) throw new ApiKeyError('Pick at least one permission.')
  const bad = picked.filter((s) => !allowed.includes(s))
  if (bad.length) throw new ApiKeyError(`This account can’t give a key: ${bad.join(', ')}.`)
  const { rows: count } = await query(
    'SELECT COUNT(*)::int AS n FROM api_keys WHERE owner_type = $1 AND owner_id = $2 AND revoked_at IS NULL',
    [ownerType, ownerId],
  )
  if (count[0].n >= MAX_KEYS_PER_OWNER) throw new ApiKeyError(`You can have up to ${MAX_KEYS_PER_OWNER} active keys. Revoke one first.`)
  const { prefix, key, hash } = generateKey(mode)
  const { rows } = await query(
    `INSERT INTO api_keys (id, owner_type, owner_id, name, prefix, secret_hash, scopes, mode, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [uid('apik'), ownerType, ownerId, clean, prefix, hash, picked, mode, createdBy],
  )
  return { key, apiKey: toApi(rows[0]) }
}

export async function revokeKey({ ownerType, ownerId }, id) {
  const { rows } = await query(
    `UPDATE api_keys SET revoked_at = now()
      WHERE id = $1 AND owner_type = $2 AND owner_id = $3 AND revoked_at IS NULL RETURNING *`,
    [id, ownerType, ownerId],
  )
  if (!rows[0]) throw new ApiKeyError('Key not found, or already revoked.', 404)
  return toApi(rows[0])
}

/** The v1 error shape: { error: { code, message } }. */
export function apiError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

/**
 * Middleware for /api/v1: reads `Authorization: Bearer vt_…`, checks the key,
 * and sets req.apiKey = { id, ownerType, ownerId, scopes, mode }. Every check
 * reads the database, so a revoked key or a lapsed school stops at once.
 */
export async function authenticateApiKey(req, res, next) {
  const header = String(req.headers.authorization || '')
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  const m = KEY_RE.exec(key)
  if (!m) return apiError(res, 401, 'invalid_key', 'Send an API key as "Authorization: Bearer vt_live_…". Make one in your VolunTrack settings.')
  try {
    const { rows } = await query('SELECT * FROM api_keys WHERE prefix = $1 AND mode = $2', [m[2], m[1]])
    const row = rows[0]
    const given = Buffer.from(sha256(key), 'hex')
    const stored = Buffer.from(row?.secret_hash || '0'.repeat(64), 'hex')
    if (!row || given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
      return apiError(res, 401, 'invalid_key', 'That API key is not valid.')
    }
    trackKeyUsage(req, res, row.id)
    if (row.revoked_at) return apiError(res, 401, 'revoked_key', 'That API key was revoked.')
    if (row.owner_type === 'school' && row.mode === 'live') {
      const { rows: s } = await query(`SELECT ${schoolActiveCols('schools')} FROM schools WHERE id = $1`, [row.owner_id])
      if (!s[0]) return apiError(res, 401, 'invalid_key', 'That API key is not valid.')
      if (!schoolIsActive(s[0])) return apiError(res, 402, 'payment_required', 'This school’s account isn’t active, so its API keys are paused until payment is verified.')
    }
    req.apiKey = { id: row.id, ownerType: row.owner_type, ownerId: row.owner_id, scopes: row.scopes, mode: row.mode, name: row.name }
    // For the audit trail: reads through a key are recorded against the person
    // who made it, with the role 'api_key' (the key id goes in meta).
    req.auth = { sub: row.created_by || null, role: 'api_key' }
    // At most one write a minute per key, so a busy integration doesn't hammer the row.
    query(`UPDATE api_keys SET last_used_at = now() WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`, [row.id])
      .catch(() => {})
    next()
  } catch (error) {
    console.error('api key check failed:', error)
    return apiError(res, 500, 'server_error', 'Could not check the API key.')
  }
}

/** Middleware: the key must carry `scope`. */
export function requireScope(scope) {
  return (req, res, next) => {
    if (!req.apiKey?.scopes?.includes(scope)) return apiError(res, 403, 'missing_scope', `This key needs the "${scope}" permission.`)
    next()
  }
}

// ---- Usage (#1857) ----

let lastPrune = 0
function pruneUsage() {
  if (Date.now() - lastPrune < 60 * 60 * 1000) return
  lastPrune = Date.now()
  query(`DELETE FROM api_key_usage WHERE day < (now() AT TIME ZONE '${USAGE_TZ}')::date - $1::int`, [USAGE_KEEP_DAYS]).catch(() => {})
  query(`DELETE FROM api_key_errors WHERE at < now() - make_interval(days => $1::int)`, [USAGE_KEEP_DAYS]).catch(() => {})
}

/**
 * Counts this request against the key once the answer is sent: one upsert per
 * request, plus one insert for an error. Fire-and-forget: never awaited, never
 * fails or slows the request. `req.keyRateLimit` is set by the per-key limiter.
 */
export function trackKeyUsage(req, res, keyId) {
  res.on('finish', () => {
    const status = res.statusCode
    const code = String(status)
    const peak = Math.max(0, Number(req.keyRateLimit?.used) || 0)
    query(
      `INSERT INTO api_key_usage (key_id, day, total, codes, peak)
       VALUES ($1, (now() AT TIME ZONE '${USAGE_TZ}')::date, 1, jsonb_build_object($2::text, 1), $3)
       ON CONFLICT (key_id, day) DO UPDATE SET
         total = api_key_usage.total + 1,
         codes = api_key_usage.codes || jsonb_build_object($2::text, COALESCE((api_key_usage.codes->>$2::text)::int, 0) + 1),
         peak = GREATEST(api_key_usage.peak, EXCLUDED.peak)`,
      [keyId, code, peak],
    ).catch((e) => console.error('api key usage count failed:', e.message))
    if (statusClass(status) === '4xx' || statusClass(status) === '5xx') {
      const method = String(req.method || 'GET').toUpperCase().slice(0, 7)
      query('INSERT INTO api_key_errors (key_id, method, path, status) VALUES ($1, $2, $3, $4)', [keyId, method, pathPattern(req.originalUrl), status])
        .then(() => {
          // Keep only the newest few per key; trimmed now and then, read with LIMIT.
          if (Math.random() < 0.2) {
            return query(
              `DELETE FROM api_key_errors WHERE key_id = $1 AND id < (
                 SELECT id FROM api_key_errors WHERE key_id = $1 ORDER BY id DESC OFFSET $2 LIMIT 1)`,
              [keyId, RECENT_ERRORS - 1],
            )
          }
        })
        .catch((e) => console.error('api key error log failed:', e.message))
    }
    pruneUsage()
  })
}

/** Usage for every key of an owner: { [keyId]: { days, lastUsedAt, errors, limit, totals } }. */
export async function keyUsageFor({ ownerType, ownerId }) {
  const { rows: keys } = await query(
    'SELECT id, last_used_at FROM api_keys WHERE owner_type = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 50',
    [ownerType, ownerId],
  )
  if (keys.length === 0) return {}
  const ids = keys.map((k) => k.id)
  const [{ rows: days }, { rows: errors }] = await Promise.all([
    query(
      `SELECT key_id, to_char(day, 'YYYY-MM-DD') AS day, total, codes, peak FROM api_key_usage
        WHERE key_id = ANY($1) AND day > (now() AT TIME ZONE '${USAGE_TZ}')::date - $2::int`,
      [ids, USAGE_DAYS],
    ),
    query(
      `SELECT key_id, at, method, path, status FROM (
         SELECT *, row_number() OVER (PARTITION BY key_id ORDER BY id DESC) AS n FROM api_key_errors WHERE key_id = ANY($1)
       ) e WHERE n <= $2 ORDER BY id DESC`,
      [ids, RECENT_ERRORS],
    ),
  ])
  const today = usageDay()
  const yesterday = fillDays([], today, 2)[0].date
  const out = {}
  for (const k of keys) {
    const mine = days.filter((d) => d.key_id === k.id)
    const recent = mine.filter((d) => d.day === today || d.day === yesterday)
    const peak = Math.max(0, ...recent.map((d) => Number(d.peak) || 0))
    const rateLimited = recent.reduce((n, d) => n + summarizeCodes(d.codes).rateLimited, 0)
    const series = fillDays(mine, today)
    out[k.id] = {
      days: series,
      total: series.reduce((n, d) => n + d.total, 0),
      lastUsedAt: k.last_used_at,
      errors: errors.filter((e) => e.key_id === k.id).map((e) => ({ at: e.at, method: e.method, path: e.path, status: e.status })),
      limit: limitStatus({ peak, rateLimited, limit: KEY_LIMIT_PER_WINDOW, windowMinutes: KEY_LIMIT_WINDOW_MINUTES }),
    }
  }
  return out
}
