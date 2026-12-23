// Phone sign-in approval (Dec 22, 2026), mounted at /api/auth/phone-approval
// ahead of /api/auth. After a correct password, a person whose phone app is
// signed in can pick "Approve on my phone": the computer shows a number, the
// app asks "Is this you signing in?" with three numbers and "No, it's not me",
// and the right tap lets the computer in. A wrong number or No blocks that
// sign-in and the app takes them to change their password.
import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { signToken, verifyTempToken, requireAuth, refusePaused } from '../auth.js'
import { publicUser, accountLockGate, emailOtpAllowed } from './auth.js'
import { noteSignIn, sessionClaims, deviceLabel, hasSignedInApp } from '../signInAlerts.js'
import { signupPlatform } from '../platform.js'
import { notify } from '../notifications.js'
import { makeChoices, judgeAnswer, tokenCanUsePhone, sha256, APPROVAL_SECONDS, STARTS_PER_15_MIN } from '../phoneApproval.js'

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300, // status is polled every 2 s for up to 2 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Accounts are not available right now.' })
  return next()
}

const EXPIRED = 'Session expired. Please sign in again.'

function signInPayload(req) {
  const payload = verifyTempToken(req.body?.tempToken)
  return tokenCanUsePhone(payload) ? payload : null
}

// POST /start { tempToken }: sends the request to the phone, answers the number.
router.post('/start', limiter, requireDb, async (req, res) => {
  const payload = signInPayload(req)
  if (!payload) return res.status(401).json({ error: EXPIRED })
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    const row = rows[0]
    if (!row) return res.status(401).json({ error: EXPIRED })
    if (!emailOtpAllowed(row) || !(await hasSignedInApp(row.id))) {
      return res.status(400).json({ error: 'Your phone app isn\u2019t signed in. Use another way to sign in.' })
    }
    const { rows: recent } = await query(
      `SELECT count(*)::int AS n FROM signin_approvals WHERE user_id = $1 AND created_at > now() - interval '15 minutes'`,
      [row.id],
    )
    if (recent[0].n >= STARTS_PER_15_MIN) {
      return res.status(429).json({ error: 'Too many requests to your phone. Wait a few minutes or use another way to sign in.' })
    }
    // Only the newest request can be answered.
    await query(`UPDATE signin_approvals SET status = 'cancelled' WHERE user_id = $1 AND status = 'pending'`, [row.id])
    await query(`DELETE FROM signin_approvals WHERE created_at < now() - interval '1 day'`)
    const { number, choices } = makeChoices()
    const id = uid('sap')
    const label = deviceLabel(req.get('user-agent'))
    const { rows: made } = await query(
      `INSERT INTO signin_approvals (id, user_id, temp_hash, number, choices, device_label, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7)) RETURNING expires_at`,
      [id, row.id, sha256(req.body?.tempToken), number, choices, label, APPROVAL_SECONDS],
    )
    notify(row.id, {
      kind: 'signin_request',
      title: 'Is this you signing in?',
      body: `${label}. Open VolunTrack and tap the number on your screen.`,
      link: '/',
    })
    return res.json({ id, number, expiresAt: made[0].expires_at })
  } catch (error) {
    console.error('phone approval start failed:', error)
    return res.status(500).json({ error: 'Could not reach your phone.' })
  }
})

async function ownRequest(req) {
  const payload = signInPayload(req)
  if (!payload) return null
  const { rows } = await query(
    `SELECT id, user_id, status, (expires_at < now()) AS expired FROM signin_approvals
      WHERE id = $1 AND user_id = $2 AND temp_hash = $3`,
    [String(req.params.id), payload.sub, sha256(req.body?.tempToken)],
  )
  return rows[0] || null
}

// POST /:id/status { tempToken }: pending | approved | denied | expired | cancelled.
router.post('/:id/status', limiter, requireDb, async (req, res) => {
  try {
    const r = await ownRequest(req)
    if (!r) return res.status(401).json({ error: EXPIRED })
    const status = r.status === 'pending' && r.expired ? 'expired' : r.status
    return res.json({ status })
  } catch (error) {
    console.error('phone approval status failed:', error)
    return res.status(500).json({ error: 'Could not check your phone.' })
  }
})

// POST /:id/complete { tempToken }: an approved request becomes a session, once.
router.post('/:id/complete', limiter, requireDb, async (req, res) => {
  const payload = signInPayload(req)
  if (!payload) return res.status(401).json({ error: EXPIRED })
  try {
    const { rowCount } = await query(
      `UPDATE signin_approvals SET status = 'used'
        WHERE id = $1 AND user_id = $2 AND temp_hash = $3 AND status = 'approved'`,
      [String(req.params.id), payload.sub, sha256(req.body?.tempToken)],
    )
    if (rowCount === 0) return res.status(409).json({ error: 'Your phone hasn\u2019t approved this sign-in.' })
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    if (!rows[0]) return res.status(404).json({ error: 'Account not found.' })
    if (refusePaused(rows[0], res)) return
    const locked = await accountLockGate(rows[0])
    if (locked) return res.status(locked.status).json(locked.body)
    const user = publicUser(rows[0])
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('phone approval complete failed:', error)
    return res.status(500).json({ error: 'Could not sign you in.' })
  }
})

function fromApp(req, res, next) {
  if (signupPlatform(req) === 'web') return res.status(403).json({ error: 'Approve sign-ins in the VolunTrack phone app.' })
  if (req.auth?.testBy) return res.status(403).json({ error: 'Not in a test session.' })
  return next()
}

// GET /pending (phone app, signed in): the request waiting, without its number.
// Also marks this app as signed in, so it's offered at sign-in.
router.get('/pending', limiter, requireDb, requireAuth(), fromApp, async (req, res) => {
  try {
    if (typeof req.auth.dk === 'string') {
      query(`UPDATE known_devices SET last_seen = now(), is_app = true WHERE user_id = $1 AND device_key = $2 AND signed_out_at IS NULL`, [req.auth.sub, req.auth.dk])
        .catch((e) => console.error('app check-in failed:', e.message))
    }
    const { rows } = await query(
      `SELECT id, choices, device_label, created_at, expires_at FROM signin_approvals
        WHERE user_id = $1 AND status = 'pending' AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1`,
      [req.auth.sub],
    )
    const r = rows[0]
    return res.json({ request: r ? { id: r.id, choices: r.choices, device: r.device_label, createdAt: r.created_at, expiresAt: r.expires_at } : null })
  } catch (error) {
    console.error('phone approval pending failed:', error)
    return res.status(500).json({ error: 'Could not check for sign-in requests.' })
  }
})

// POST /:id/answer { number } or { deny: true } (phone app, signed in).
router.post('/:id/answer', limiter, requireDb, requireAuth(), fromApp, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT number FROM signin_approvals WHERE id = $1 AND user_id = $2 AND status = 'pending' AND expires_at > now()`,
      [String(req.params.id), req.auth.sub],
    )
    if (!rows[0]) return res.status(410).json({ error: 'That sign-in request has ended.' })
    const verdict = judgeAnswer(req.body || {}, rows[0].number)
    if (!verdict) return res.status(400).json({ error: 'Tap one of the numbers.' })
    const { rowCount } = await query(
      `UPDATE signin_approvals SET status = $3, decided_at = now()
        WHERE id = $1 AND user_id = $2 AND status = 'pending' AND expires_at > now()`,
      [String(req.params.id), req.auth.sub, verdict],
    )
    if (rowCount === 0) return res.status(410).json({ error: 'That sign-in request has ended.' })
    return res.json({ status: verdict, changePassword: verdict === 'denied' })
  } catch (error) {
    console.error('phone approval answer failed:', error)
    return res.status(500).json({ error: 'Could not send your answer.' })
  }
})

export default router
