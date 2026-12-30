import { query, hasDatabase } from './db.js'
import { forgetSessionState, requireAuth } from './auth.js'
import { limitedKind, limitedRouteAllowed, LIMITED_MESSAGE } from '../src/lib/limitedAccess.js'

// Read-only and limited logins (#1801, #1833). Runs on every request after
// authenticate(): a counselor, billing admin, district viewer or alumni
// account may only reach the routes listed for it in src/lib/limitedAccess.js.
// Everything else answers 403 { limitedAccess: true }, whatever the route's
// own checks would say, so a hidden button can't be reached by typing its
// address. Full accounts (access_level NULL, students not graduated) are
// never touched.
const MAYBE_LIMITED = new Set(['school_staff', 'org', 'student'])

async function lookUp(userId) {
  const { rows } = await query('SELECT access_level, graduated_at IS NOT NULL AS graduated FROM users WHERE id = $1', [userId])
  return { accessLevel: rows[0]?.access_level || null, graduated: !!rows[0]?.graduated }
}

export async function limitedAccessGuard(req, res, next) {
  const auth = req.auth
  if (!auth || !hasDatabase() || !MAYBE_LIMITED.has(auth.role)) return next()
  let limits = auth.accessLevel !== undefined ? { accessLevel: auth.accessLevel, graduated: auth.graduated } : null
  if (!limits) {
    // authenticate() couldn't read the account (a database blip): look again,
    // and fail closed if that fails too.
    try { limits = await lookUp(auth.sub) } catch (error) {
      console.error('limited access check failed:', error.message)
      return res.status(503).json({ error: 'Could not check your access. Try again.' })
    }
  }
  req.authLimits = limits
  const kind = limitedKind({ role: auth.role, ...limits })
  if (!kind) return next()
  req.limitedKind = kind
  const apiPath = String(req.originalUrl || '').split('?')[0].replace(/^\/api/, '')
  if (limitedRouteAllowed(kind, req.method, apiPath)) return next()
  return res.status(403).json({ error: LIMITED_MESSAGE[kind], limitedAccess: true, kind })
}

// After changing someone's access_level or graduated_at, so their next
// request on this server reads it (other servers within a minute).
export function forgetLimits(userId) {
  forgetSessionState(userId)
}

/** The limited kind for a request's account, after limitedAccessGuard ran. */
export function requestLimitedKind(req) {
  return req.limitedKind || null
}

/**
 * requireAuth(...roles), plus a school helper whose login is for billing
 * (#1833). Used only on the invoice and plan routes a billing admin needs;
 * any other school helper is still refused there.
 */
export function requireAuthOrSchoolBilling(...roles) {
  const gate = requireAuth(...roles, 'school_staff')
  return (req, res, next) => gate(req, res, () => {
    if (req.auth.role === 'school_staff' && !roles.includes('school_staff') && req.authLimits?.accessLevel !== 'billing') {
      return res.status(403).json({ error: 'Not allowed.' })
    }
    return next()
  })
}
