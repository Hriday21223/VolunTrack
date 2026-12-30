// Database side of the optional-feature switches (#1832). The rules live in
// server/featureSwitches.js (pure, shared with the browser); this file loads
// one person's switches and answers "is this feature on for them?".

import { query, hasDatabase } from './db.js'
import { isFeatureOn, resolveFeatures } from './featureSwitches.js'

export const GLOBAL_KEY = 'feature_global'

let globalCache = null
const GLOBAL_TTL_MS = 30 * 1000

// The VolunTrack admin's kill list: { key: true } = off everywhere.
export async function adminOffList() {
  if (globalCache && Date.now() - globalCache.at < GLOBAL_TTL_MS) return globalCache.value
  let value = {}
  if (hasDatabase()) {
    try {
      const { rows } = await query('SELECT value FROM site_settings WHERE key = $1', [GLOBAL_KEY])
      const parsed = rows[0] ? JSON.parse(rows[0].value) : {}
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed
    } catch (error) {
      console.error('feature kill list read failed:', error.message)
    }
  }
  globalCache = { value, at: Date.now() }
  return value
}

export function forgetAdminOffList() {
  globalCache = null
}

// Everything that decides a feature for one account: its school, the school's
// organization (or the org account's own organization) and, for a Task Maker,
// its own switches.
export async function featureContextFor(userId) {
  const adminOff = await adminOffList()
  if (!userId || !hasDatabase()) return { adminOff }
  const { rows: [row] } = await query(
    `SELECT u.role, u.feature_switches AS own, s.feature_switches AS school,
            COALESCE(so.feature_switches, uo.feature_switches) AS org
       FROM users u
       LEFT JOIN schools s ON s.id = u.school_id
       LEFT JOIN organizations so ON so.id = s.organization_id
       LEFT JOIN organizations uo ON uo.id = u.organization_id
      WHERE u.id = $1`,
    [userId],
  )
  if (!row) return { adminOff }
  return {
    adminOff,
    schoolSwitches: row.school || null,
    orgSwitches: row.org || null,
    organizerSwitches: row.role === 'volunteer' ? row.own || null : null,
  }
}

function userIdOf(user) {
  if (!user) return null
  if (typeof user === 'string') return user
  return user.sub || user.id || null
}

// Server check for a feature's routes: `if (!(await featureOnFor(req.auth, 'key'))) …`.
// Accepts req.auth ({ sub }), a user row ({ id }) or a user id. Fails closed.
export async function featureOnFor(user, key) {
  try {
    return isFeatureOn(key, await featureContextFor(userIdOf(user)))
  } catch (error) {
    console.error('feature check failed:', error.message)
    return false
  }
}

export async function featuresForUser(user) {
  return resolveFeatures(await featureContextFor(userIdOf(user)))
}

// Express middleware form: router.get('/x', requireAuth(), requireFeature('key'), …)
export function requireFeature(key) {
  return async (req, res, next) => {
    if (await featureOnFor(req.auth, key)) return next()
    return res.status(403).json({ error: 'This feature is turned off.', featureOff: key })
  }
}

// A feature as one school has it (its own choice, then its organization's),
// for routes where the person isn't the school's own account, e.g. an approved
// adult mentor (#1837). Fails closed.
export async function featureOnForSchool(schoolId, key) {
  try {
    const adminOff = await adminOffList()
    if (!schoolId || !hasDatabase()) return false
    const { rows: [row] } = await query(
      `SELECT s.feature_switches AS school, o.feature_switches AS org
         FROM schools s LEFT JOIN organizations o ON o.id = s.organization_id
        WHERE s.id = $1`,
      [schoolId],
    )
    if (!row) return false
    return isFeatureOn(key, { adminOff, schoolSwitches: row.school || null, orgSwitches: row.org || null })
  } catch (error) {
    console.error('school feature check failed:', error.message)
    return false
  }
}
