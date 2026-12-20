import express from 'express'
import rateLimit from '../limiter.js'
import bcrypt from '../bcrypt.js'
import crypto from 'crypto'
import { query, hasDatabase } from '../db.js'
import { requireAuth, signToken, verifyPassword } from '../auth.js'
import { hasPasskeys } from '../passkeys.js'
import { recordAudit, AUDIT } from '../audit.js'
import { ensureLiveTestAccounts, liveTestAccountForRole, LIVE_TEST_ACCOUNTS, LIVE_TEST_ADMINS, liveTestAdminFor, ensureLiveTestAdmins } from '../liveTestAccounts.js'
import { isRealMainEmail } from '../mainAdmin.js'
import { publicUser, USER_WITH_SCHOOL_SELECT } from './auth.js'
import { sessionClaims } from '../signInAlerts.js'
import { sampleNotice } from '../appNudges.js'
import { notify } from '../notifications.js'

// "Sign in as a test account" on the admin page (#890). The admin tries each
// kind of account on the live site without making one.
//
// What keeps this from being a way into anyone's account:
//   - admin only, and only an admin who has two-step sign-in turned on;
//   - a 6-digit PIN the admin sets (stored as a bcrypt hash; setting it needs
//     the admin's password). Five wrong PINs lock it for 15 minutes;
//   - the account is picked by role from LIVE_TEST_ACCOUNTS, never by id or
//     email from the request, so no real account can be reached;
//   - every sign-in is in the audit log, and the session lasts 2 hours;
//   - the admin's own token is NOT kept on the device. Sign-in hands back a
//     one-time return ticket instead, and "Back to admin" trades it, with the
//     same PIN, for a new admin session (returnRouter below), so someone at
//     the computer can't get into admin from a test account.
const router = express.Router()
export const returnRouter = express.Router()

const hashTicket = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')
const TICKET_RE = /^[A-Za-z0-9_-]{43}$/

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many tries. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const PIN_RE = /^[0-9]{6}$/
const MAX_FAILS = 5
const LOCK_MS = 15 * 60 * 1000
const TEST_SESSION_TTL = '2h'
// adminId -> { n, at }: wrong PINs in a row; a run older than LOCK_MS starts over.
const fails = new Map()
function lockedFor(adminId) {
  const f = fails.get(adminId)
  if (!f) return 0
  const left = f.at + LOCK_MS - Date.now()
  if (left <= 0) { fails.delete(adminId); return 0 }
  return f.n >= MAX_FAILS ? left : 0
}
function noteFail(adminId) {
  const f = fails.get(adminId)
  const fresh = !f || Date.now() - f.at > LOCK_MS
  const n = fresh ? 1 : f.n + 1
  fails.set(adminId, { n, at: Date.now() })
  return n
}

// A test session (even the test owner's, #1702) never opens test accounts:
// only a real admin signed in as themselves.
async function adminRow(req) {
  if (req.auth?.testBy) return null
  const { rows } = await query('SELECT id, email, password_hash, totp_enabled, test_login_pin_hash FROM users WHERE id = $1 AND role = $2', [req.auth.sub, 'admin'])
  return rows[0] || null
}

async function hasSecondStep(row) {
  if (row.totp_enabled) return true
  try { return await hasPasskeys(row.id) } catch { return false }
}

router.use(limiter, requireDb, requireAuth('admin'))

router.get('/', async (req, res) => {
  try {
    const row = await adminRow(req)
    if (!row) return res.status(403).json({ error: 'Not allowed.' })
    const { rows } = await query('SELECT email FROM users WHERE email = ANY($1)', [LIVE_TEST_ACCOUNTS.map((a) => a.email)])
    // The test owner and test co-admin (#1702) are for the real owner only.
    const owner = isRealMainEmail(row.email)
    const admins = owner ? LIVE_TEST_ADMINS : []
    const { rows: adminRows } = owner ? await query('SELECT email FROM users WHERE email = ANY($1)', [admins.map((a) => a.email)]) : { rows: [] }
    const have = new Set([...rows, ...adminRows].map((r) => r.email))
    return res.json({
      hasPin: Boolean(row.test_login_pin_hash),
      secondStep: await hasSecondStep(row),
      lockedSeconds: Math.ceil(lockedFor(row.id) / 1000),
      accounts: [...LIVE_TEST_ACCOUNTS, ...admins].map((a) => ({ role: a.key || a.role, name: a.name, email: a.email, admin: a.role === 'admin', exists: have.has(a.email) })),
    })
  } catch (error) {
    console.error('test accounts status failed:', error)
    return res.status(500).json({ error: 'Could not load the test accounts.' })
  }
})

// POST { role, kind } -> { ok, title }: puts one of VolunTrack's own notices
// (#1694: kind tip | welcome_step | come_back) in that role's test account's
// bell, and on its phone if push is on, so the admin can see one arrive. Only
// the fixed test accounts, never an id from the request.
router.post('/notify', async (req, res) => {
  try {
    const account = liveTestAccountForRole(String(req.body?.role || ''))
    if (!account) return res.status(400).json({ error: 'Pick one of the five test accounts.' })
    const kind = String(req.body?.kind || '')
    if (!['tip', 'welcome_step', 'come_back'].includes(kind)) return res.status(400).json({ error: 'Pick a tip, a welcome step or a come-back notice.' })
    const notice = sampleNotice(account.role, kind, 'en')
    if (!notice) return res.status(400).json({ error: 'Students get the weekly "We miss you" notice instead of a come-back notice.' })
    await ensureLiveTestAccounts()
    await notify(account.id, notice)
    return res.json({ ok: true, title: notice.title })
  } catch (error) {
    console.error('test notice failed:', error)
    return res.status(500).json({ error: 'Could not send the test notice.' })
  }
})

// PUT { pin, password }: set or change the PIN.
router.put('/pin', async (req, res) => {
  try {
    const row = await adminRow(req)
    if (!row) return res.status(403).json({ error: 'Not allowed.' })
    const pin = String(req.body?.pin ?? '')
    if (!PIN_RE.test(pin)) return res.status(400).json({ error: 'The PIN must be exactly 6 digits.' })
    if (/^(\d)\1{5}$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
      return res.status(400).json({ error: 'Pick a PIN that is harder to guess than 111111 or 123456.' })
    }
    // Only the password check decides (an empty one simply doesn't match).
    const passwordOk = await verifyPassword(String(req.body?.password || ''), row.password_hash)
    if (!passwordOk) {
      return res.status(401).json({ error: 'Your current password is not right.' })
    }
    await query('UPDATE users SET test_login_pin_hash = $1 WHERE id = $2', [await bcrypt.hash(pin, 10), row.id])
    fails.delete(row.id)
    recordAudit(req, { action: AUDIT.TEST_ACCOUNT_PIN_SET })
    return res.json({ ok: true, hasPin: true })
  } catch (error) {
    console.error('set test account pin failed:', error)
    return res.status(500).json({ error: 'Could not save the PIN.' })
  }
})

// POST { role, pin } -> { token, user } for that role's test account.
router.post('/sign-in', async (req, res) => {
  try {
    const row = await adminRow(req)
    if (!row) return res.status(403).json({ error: 'Not allowed.' })
    if (!(await hasSecondStep(row))) return res.status(403).json({ error: 'Turn on two-step sign-in for your admin account first.' })
    if (!row.test_login_pin_hash) return res.status(400).json({ error: 'Set a PIN first.' })
    const picked = String(req.body?.role || '')
    // The admin test accounts: only for the real owner (#1702).
    const testAdmin = liveTestAdminFor(picked)
    if (testAdmin && !isRealMainEmail(row.email)) return res.status(403).json({ error: 'Only the main admin can open the admin test accounts.' })
    const account = testAdmin || liveTestAccountForRole(picked)
    if (!account) return res.status(400).json({ error: 'Pick one of the test accounts.' })

    const locked = lockedFor(row.id)
    if (locked) return res.status(429).json({ error: 'Too many wrong PINs.', lockedSeconds: Math.ceil(locked / 1000) })
    const pin = String(req.body?.pin ?? '')
    if (!PIN_RE.test(pin) || !(await bcrypt.compare(pin, row.test_login_pin_hash))) {
      const n = noteFail(row.id)
      recordAudit(req, { action: AUDIT.TEST_ACCOUNT_SIGNIN, outcome: 'denied', meta: { role: account.key || account.role } })
      if (n >= MAX_FAILS) return res.status(429).json({ error: 'Too many wrong PINs.', lockedSeconds: LOCK_MS / 1000 })
      return res.status(401).json({ error: 'Wrong PIN.', triesLeft: MAX_FAILS - n })
    }
    fails.delete(row.id)

    if (testAdmin) await ensureLiveTestAdmins()
    else await ensureLiveTestAccounts()
    // By the fixed email from the list: never an id or email from the request.
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.email = $1`, [account.email])
    const target = rows[0]
    if (!target || !target.email.endsWith('@test.com')) return res.status(500).json({ error: 'Could not find the test account.' })
    const user = publicUser(target)
    // One ticket per admin at a time; it lasts as long as the test session.
    const returnTicket = crypto.randomBytes(32).toString('base64url')
    await query('DELETE FROM admin_return_tickets WHERE admin_id = $1 OR expires_at < now()', [row.id])
    await query(
      "INSERT INTO admin_return_tickets (ticket_hash, admin_id, expires_at) VALUES ($1, $2, now() + interval '2 hours')",
      [hashTicket(returnTicket), row.id],
    )
    recordAudit(req, { action: AUDIT.TEST_ACCOUNT_SIGNIN, subjectUserId: target.id, meta: { role: account.key || account.role } })
    return res.json({ token: signToken(user, { expiresIn: TEST_SESSION_TTL, extra: { testBy: row.id } }), user, returnTicket })
  } catch (error) {
    console.error('test account sign-in failed:', error)
    return res.status(500).json({ error: 'Could not sign in as the test account.' })
  }
})

// The admin's test-account PIN, with the 5-try, 15-minute lock shared by
// sign-in, Back to admin and the away lock. Answers the refusal itself and
// returns false; true when the PIN is right.
async function pinChecks(req, res, admin) {
  const locked = lockedFor(admin.id)
  if (locked) { res.status(429).json({ error: 'Too many wrong PINs.', lockedSeconds: Math.ceil(locked / 1000) }); return false }
  const pin = String(req.body?.pin ?? '')
  if (!PIN_RE.test(pin) || !(await bcrypt.compare(pin, admin.test_login_pin_hash))) {
    const n = noteFail(admin.id)
    recordAudit(req, { action: AUDIT.TEST_ACCOUNT_RETURN, outcome: 'denied' })
    if (n >= MAX_FAILS) res.status(429).json({ error: 'Too many wrong PINs.', lockedSeconds: LOCK_MS / 1000 })
    else res.status(401).json({ error: 'Wrong PIN.', triesLeft: MAX_FAILS - n })
    return false
  }
  fails.delete(admin.id)
  return true
}

// POST /api/test-return { ticket, pin }: from a test session back to the
// admin who opened it. Needs the test session's own token (which carries
// testBy), the one-time ticket from sign-in, and the admin's PIN. Wrong PINs
// count toward the same 5-try, 15-minute lock as sign-in.
returnRouter.post('/', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const adminId = req.auth?.testBy
    if (!adminId) return res.status(403).json({ error: 'This is not a test session.' })
    const ticket = String(req.body?.ticket || '')
    if (!TICKET_RE.test(ticket)) return res.status(400).json({ error: 'Your way back has expired. Sign out and sign in again.', expired: true })
    const { rows: tickets } = await query(
      'SELECT admin_id FROM admin_return_tickets WHERE ticket_hash = $1 AND admin_id = $2 AND expires_at > now()',
      [hashTicket(ticket), adminId],
    )
    if (!tickets[0]) return res.status(400).json({ error: 'Your way back has expired. Sign out and sign in again.', expired: true })

    const { rows: admins } = await query('SELECT id, test_login_pin_hash FROM users WHERE id = $1 AND role = $2', [adminId, 'admin'])
    const admin = admins[0]
    if (!admin?.test_login_pin_hash) return res.status(400).json({ error: 'Your way back has expired. Sign out and sign in again.', expired: true })

    if (!(await pinChecks(req, res, admin))) return

    // Spend the ticket first, so it can only ever be used once.
    const spent = await query('DELETE FROM admin_return_tickets WHERE ticket_hash = $1 RETURNING admin_id', [hashTicket(ticket)])
    if (!spent.rows[0]) return res.status(400).json({ error: 'Your way back has expired. Sign out and sign in again.', expired: true })
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [admin.id])
    if (!rows[0]) return res.status(400).json({ error: 'Your way back has expired. Sign out and sign in again.', expired: true })
    const user = publicUser(rows[0])
    recordAudit(req, { action: AUDIT.TEST_ACCOUNT_RETURN })
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('back to admin failed:', error)
    return res.status(500).json({ error: 'Could not go back to admin.' })
  }
})

// POST /api/test-return/unlock { pin }: the away lock (#869) in a test
// session (#1356). The admin doesn't know the test account's password, so
// the lock opens on the admin's own test-account PIN instead. Needs the test
// session's token (testBy); the return ticket isn't touched, and the session
// carries on as the test account.
returnRouter.post('/unlock', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const adminId = req.auth?.testBy
    if (!adminId) return res.status(403).json({ error: 'This is not a test session.' })
    const { rows } = await query('SELECT id, test_login_pin_hash FROM users WHERE id = $1 AND role = $2', [adminId, 'admin'])
    const admin = rows[0]
    if (!admin?.test_login_pin_hash) return res.status(401).json({ error: 'Please sign in again.', signOut: true })
    if (!(await pinChecks(req, res, admin))) return
    return res.json({ ok: true })
  } catch (error) {
    console.error('test session unlock failed:', error)
    return res.status(500).json({ error: 'Could not check your PIN.' })
  }
})

export default router
