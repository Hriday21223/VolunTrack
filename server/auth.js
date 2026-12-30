import bcrypt from './bcrypt.js'
import jwt from 'jsonwebtoken'
import { query, hasDatabase } from './db.js'

// Only the algorithm we sign with (#1398): a token naming another (none,
// RS256 with our secret as a 'public key') is refused outright.
const VERIFY = { algorithms: ['HS256'] }

const SALT_ROUNDS = 10
const TOKEN_TTL = '30d'

function secret() {
  const s = process.env.JWT_SECRET
  if (!s) {
    // Refuse to mint tokens with a default secret in production.
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET is required in production.')
    }
    return 'dev-insecure-secret'
  }
  return s
}

// A short JWT_SECRET can be brute-forced from any token, which would let
// someone mint tokens for any account. Warn rather than refuse so a weak
// secret already in use doesn't take the site down; server.js calls this
// once at startup.
export const MIN_JWT_SECRET_LENGTH = 32
export function warnIfWeakJwtSecret() {
  const s = process.env.JWT_SECRET
  if (s && s.length < MIN_JWT_SECRET_LENGTH) {
    console.warn(`WARNING: JWT_SECRET is shorter than ${MIN_JWT_SECRET_LENGTH} characters. Generate a new one with: openssl rand -base64 48`)
  }
}

export async function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS)
}

// With no hash (no such account, or an SSO-only one) it still does one
// bcrypt compare, against a throwaway hash, so the answer takes as long as a
// wrong password. A fast "no" told anyone timing the login which emails have
// accounts.
let dummyHash = null
export async function verifyPassword(password, hash) {
  if (!hash) {
    dummyHash ||= await bcrypt.hash('not-a-real-password', SALT_ROUNDS)
    await bcrypt.compare(String(password), dummyHash)
    return false
  }
  return bcrypt.compare(password, hash)
}

export function signToken(user, { expiresIn = TOKEN_TTL, extra = null } = {}) {
  return jwt.sign(
    { ...(extra || {}), sub: user.id, role: user.role, email: user.email },
    secret(),
    { expiresIn },
  )
}

// `extra` adds claims, e.g. { syncEmail: true } for a sync-PIN sign-in whose
// second step is an emailed code even though the account hasn't turned one on.
export function signTempToken(user, extra = null) {
  return jwt.sign(
    { ...(extra || {}), sub: user.id, role: user.role, email: user.email, purpose: 'totp' },
    secret(),
    { expiresIn: '5m' },
  )
}

// Parent helping a locked-out child (#1370): the parent's second step,
// started with signTempToken(parent, { forAction: 'parent-help' }), ends in
// this 5-minute token instead of a session. authenticate() ignores it (it has
// a purpose); only the parent help routes accept it, for that parent only.
export function signParentHelpToken(userId) {
  return jwt.sign({ sub: userId, purpose: 'parent-help' }, secret(), { expiresIn: '5m' })
}
export function verifyParentHelpToken(token, userId) {
  try {
    const payload = jwt.verify(String(token || ''), secret(), VERIFY)
    return payload.purpose === 'parent-help' && payload.sub === userId ? payload : null
  } catch {
    return null
  }
}

export function verifyTempToken(token) {
  try {
    const payload = jwt.verify(token, secret(), VERIFY)
    if (payload.purpose !== 'totp') return null
    return payload
  } catch {
    return null
  }
}

// An inactive student (#1170) can't sign in, but can still message their
// school to get it made active (#1174). Handed out only by refusePaused(),
// i.e. after the password checked out. Not a session: authenticate() ignores
// any token with a `purpose`; only the school chat routes accept it.
export function signSchoolChatToken(user) {
  return jwt.sign({ sub: user.id, role: 'student', purpose: 'school-chat' }, secret(), { expiresIn: '2h' })
}

export function verifySchoolChatToken(token) {
  try {
    const payload = jwt.verify(String(token || ''), secret(), VERIFY)
    return payload.purpose === 'school-chat' ? payload : null
  } catch {
    return null
  }
}

// Kiosk on another device (#1197): the organizer's QR code carries this, so a
// tablet runs the check-in kiosk for one task without signing in. Not a
// session: authenticate() ignores tokens with a `purpose`; only the kiosk
// routes accept it, for that task, while its version matches
// public_tasks.kiosk_device_version (Stop the other devices raises it).
export function signKioskDeviceToken({ userId, role, taskId, version }, expiresInSeconds) {
  return jwt.sign({ sub: userId, role, purpose: 'task-kiosk', task: taskId, v: version }, secret(), { expiresIn: expiresInSeconds })
}

export function verifyKioskDeviceToken(token) {
  try {
    const payload = jwt.verify(String(token || ''), secret(), VERIFY)
    return payload.purpose === 'task-kiosk' && payload.task && payload.sub ? payload : null
  } catch {
    return null
  }
}

// Issued when a privileged account is past its MFA deadline but has no TOTP
// configured. It is deliberately NOT a session: authenticate() rejects any
// token carrying a `purpose`, so this only opens the two enrolment routes
// that explicitly opt in via requireEnrollmentToken().
export function signEnrollmentToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email, purpose: 'mfa_enroll' },
    secret(),
    { expiresIn: '20m' },
  )
}

export function verifyEnrollmentToken(token) {
  try {
    const payload = jwt.verify(token, secret(), VERIFY)
    if (payload.purpose !== 'mfa_enroll') return null
    return payload
  } catch {
    return null
  }
}

// Accepts either a normal session (already on req.auth) or an enrolment
// token. Only the TOTP setup routes may use this — anything else must stay
// behind requireAuth, or the enrolment token would become a full session.
export function requireAuthOrEnrollment(req, res, next) {
  if (req.auth) return next()
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')
  const payload = scheme === 'Bearer' && token ? verifyEnrollmentToken(token) : null
  if (!payload) return res.status(401).json({ error: 'Authentication required.' })
  req.auth = { sub: payload.sub, role: payload.role, email: payload.email }
  req.enrolling = true
  next()
}

// Roles whose access is broad enough that a phished password alone is not an
// acceptable control: admin reaches every tenant, school/org can read student
// documents and repoint where proof files are stored.
export const MFA_REQUIRED_ROLES = ['admin', 'school', 'school_staff', 'org']

export function mfaRequiredForRole(role) {
  return MFA_REQUIRED_ROLES.includes(role)
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, secret(), VERIFY)
  } catch {
    return null
  }
}

function bearer(req) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')
  return scheme === 'Bearer' && token ? token : null
}

// A JWT cannot be recalled once issued, so each account carries a cutoff:
// tokens older than it are refused. Cached briefly so a normal request costs
// no extra query; endSessions() updates the cache in the same step it writes.
const CUTOFF_TTL_MS = 60 * 1000
const cutoffCache = new Map()

// The cutoff and whether an admin paused the account (#1152), read together.
async function sessionState(userId) {
  const hit = cutoffCache.get(userId)
  if (hit && Date.now() - hit.at < CUTOFF_TTL_MS) return hit
  const { rows } = await query(
    `SELECT EXTRACT(EPOCH FROM sessions_valid_after) AS cutoff, paused_at IS NOT NULL AS paused, inactive_at IS NOT NULL AS inactive,
            access_level, graduated_at IS NOT NULL AS graduated,
            (SELECT json_object_agg(d.device_key, EXTRACT(EPOCH FROM d.signed_out_at)) FROM known_devices d
              WHERE d.user_id = users.id AND d.signed_out_at IS NOT NULL) AS devices_out
     FROM users WHERE id = $1`,
    [userId],
  )
  const state = { seconds: rows[0]?.cutoff ? Math.floor(Number(rows[0].cutoff)) : 0, paused: !!rows[0]?.paused, inactive: !!rows[0]?.inactive, devicesOut: rows[0]?.devices_out || null, accessLevel: rows[0]?.access_level || null, graduated: !!rows[0]?.graduated, at: Date.now() }
  cutoffCache.set(userId, state)
  return state
}

// Signs every existing session for this account out. Call it before issuing
// the replacement token: `iat` is whole seconds, so a token minted in the same
// second as the cutoff still passes.
export async function endSessions(userId) {
  const { rows } = await query(
    `UPDATE users SET sessions_valid_after = date_trunc('second', now()) WHERE id = $1
     RETURNING EXTRACT(EPOCH FROM sessions_valid_after) AS cutoff, paused_at IS NOT NULL AS paused, inactive_at IS NOT NULL AS inactive`,
    [userId],
  )
  if (rows[0]) cutoffCache.delete(userId)
}

// After pausing or un-pausing, so the next request reads the new state.
export function forgetSessionState(userId) {
  cutoffCache.delete(userId)
}

// What a paused account is told, at sign-in and on any request.
export const ACCOUNT_PAUSED_MESSAGE = 'This account is paused, so it can’t sign in right now. If you think this is a mistake, contact us from the Contact page.'

// For sign-in routes: refuse a paused account before handing out a token.
// Call it only after the password (or other proof) checked out, so it can't
// be used to find out which addresses are paused.
export function refusePaused(row, res) {
  if (row?.paused_at) {
    res.status(403).json({ error: ACCOUNT_PAUSED_MESSAGE, accountPaused: true })
    return true
  }
  // Inactive (#1170): only our team makes it active again.
  if (row?.inactive_at) {
    // A student at a school can message it from the sign-in page (#1174).
    const schoolChat = row.role === 'student' && row.school_id ? { schoolChatToken: signSchoolChatToken(row) } : {}
    res.status(403).json({ error: ACCOUNT_INACTIVE_MESSAGE, accountInactive: true, ...schoolChat })
    return true
  }
  return false
}

// What an inactive account is told (#1170), at sign-in and on any request.
export const ACCOUNT_INACTIVE_MESSAGE = 'This account is inactive because nobody signed in to it for 18 months. Nothing in it was deleted. To use it again, contact us from the Contact page, or your school if you’re linked to one, and we’ll make it active.'

// Signed-in use counts as activity for inactive accounts (#1170). Written at
// most every 6 hours per account (here and in the WHERE, so several server
// instances don't each write), and it clears any warning on the way.
const TOUCH_EVERY_MS = 6 * 60 * 60 * 1000
const touched = new Map()
export function noteActivity(userId) {
  if (!userId || !hasDatabase()) return
  const last = touched.get(userId)
  if (last && Date.now() - last < TOUCH_EVERY_MS) return
  if (touched.size > 50_000) touched.clear()
  touched.set(userId, Date.now())
  query(
    `UPDATE users SET last_active_at = now(), inactive_warning_stage = NULL, inactive_deadline = NULL
      WHERE id = $1 AND inactive_at IS NULL
        AND (last_active_at IS NULL OR last_active_at < now() - interval '6 hours' OR inactive_warning_stage IS NOT NULL)`,
    [userId],
  ).catch((error) => console.error('activity note failed:', error.message))
}

// Attaches req.auth = { sub, role, email } when a valid token is present.
// Rejects temp tokens (purpose: 'totp') — those are only for TOTP challenge.
export async function authenticate(req, _res, next) {
  const token = bearer(req)
  if (!token) { req.auth = null; return next() }
  const payload = verifyToken(token)
  if (payload && payload.purpose) { req.auth = null; return next() }
  let limits = null
  if (payload && hasDatabase()) {
    try {
      const state = await sessionState(payload.sub)
      // Read-only and limited logins (#1833): limitedAccessGuard reads these.
      limits = { accessLevel: state.accessLevel, graduated: state.graduated }
      if (state.paused) { req.auth = null; req.authPaused = true; return next() }
      if (state.inactive) { req.auth = null; req.authInactive = true; return next() }
      if ((payload.iat || 0) < state.seconds) { req.auth = null; return next() }
      // One device signed out from "Your devices": its tokens carry its key,
      // and every one issued up to that second stops working.
      const deviceOut = payload.dk && state.devicesOut ? Number(state.devicesOut[payload.dk]) : 0
      if (deviceOut && (payload.iat || 0) <= Math.floor(deviceOut)) { req.auth = null; return next() }
    } catch (error) {
      // A database blip must not sign everyone out; the token itself is valid.
      console.error('session cutoff check failed:', error.message)
    }
  }
  req.auth = payload && limits ? { ...payload, ...limits } : payload
  if (payload) noteActivity(payload.sub)
  next()
}

// Gate a route behind a valid token, optionally restricted to roles.
export function requireAuth(...roles) {
  return (req, res, next) => {
    if (!req.auth && req.authPaused) return res.status(401).json({ error: ACCOUNT_PAUSED_MESSAGE, accountPaused: true })
    if (!req.auth && req.authInactive) return res.status(401).json({ error: ACCOUNT_INACTIVE_MESSAGE, accountInactive: true })
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' })
    if (roles.length && !roles.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Not allowed.' })
    }
    next()
  }
}
