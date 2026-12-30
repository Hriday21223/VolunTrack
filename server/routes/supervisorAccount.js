// Guest supervisor accounts (#1801), /api/supervisor-account. Optional: a
// supervisor can keep confirming hours from emailed links with no account.
// One who confirms often signs in with a 6-digit code emailed to their address
// (no password) and sees every request sent to that address in one list.
//
// What a supervisor sees is limited to requests whose supervisor_email is
// their proven address: never another supervisor's, never a student's email,
// notes, proof or signature. The session is an opaque random token (only its
// hash is stored, 90 days), sent as X-Supervisor-Token; it is not an app
// session, so it opens nothing else. Signing out ends every device at once.
//
// The decision helpers live in server.js (shared with the emailed links and
// the inbox); server.js hands them over with setSupervisorDeps().
import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { generateNumericCode } from '../ids.js'
import { emailFooterHtml, sendEmail, hasEmail } from '../email.js'
import { et } from '../emailStrings.js'
import { langOfEmail } from '../recipientLang.js'
import { addressKey } from '../addressKey.js'
import {
  supervisorEmail, supervisorCodeHash, newOpaqueToken, tokenHash, looksLikeToken, supervisorRequestOut,
  SUPERVISOR_CODE_MINUTES, SUPERVISOR_CODE_TRIES, SUPERVISOR_CODE_RESEND_SECONDS, SUPERVISOR_SESSION_DAYS, SUPERVISOR_HISTORY_DAYS,
} from '../helperRoles.js'

const router = express.Router()
const isProd = process.env.NODE_ENV === 'production'

let deps = null
/** { pendingForSupervisor, decideVerification, sendSignoffReceipt, linkDays } from server.js. */
export function setSupervisorDeps(d) { deps = d }

const SAME_ANSWER = { ok: true, message: 'If requests were sent to this address, a code is on its way. Check your email.' }

// Guessing codes and asking for emails: small, per address.
const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => `supacct:${addressKey(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many tries. Please wait a few minutes.' },
})
const listLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: (req) => `suplist:${addressKey(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

router.use((req, res, next) => {
  if (!hasDatabase() || !deps) return res.status(404).json({ error: 'Not available.' })
  res.set('Cache-Control', 'no-store')
  next()
})

// POST /send-code { email }: emails a sign-in code, only to an address some
// student has asked to confirm hours (so this can't be used to email anyone).
// The answer is the same either way, so it doesn't say who supervises.
router.post('/send-code', codeLimiter, async (req, res) => {
  const email = supervisorEmail(req.body?.email)
  if (!email) return res.status(400).json({ error: 'Enter your email address.' })
  try {
    const { rows: known } = await query(
      `SELECT (SELECT u.language FROM users u WHERE u.id = v.student_user_id) AS student_language
         FROM supervisor_verifications v WHERE lower(v.supervisor_email) = $1 ORDER BY v.created_at DESC LIMIT 1`,
      [email],
    )
    if (known.length === 0) return res.json(SAME_ANSWER)
    const code = generateNumericCode(6)
    // Once a minute per address: the WHERE refuses a resend inside the minute.
    const { rows } = await query(
      `INSERT INTO supervisor_account_codes (email, code_hash, sent_at, tries) VALUES ($1, $2, now(), 0)
       ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, sent_at = now(), tries = 0
        WHERE supervisor_account_codes.sent_at < now() - make_interval(secs => $3)
       RETURNING email`,
      [email, supervisorCodeHash(email, code), SUPERVISOR_CODE_RESEND_SECONDS],
    )
    if (rows.length === 0) return res.json(SAME_ANSWER)
    if (/@test\.com$/i.test(email) || !hasEmail()) {
      if (!isProd) console.log(`[supervisor account code] ${email}: ${code}`)
      return res.json(SAME_ANSWER)
    }
    // Their own language if they have an account, else their latest student's (#1851).
    const lang = await langOfEmail(email, known[0].student_language)
    const sent = await sendEmail({
      to: email,
      subject: et(lang, '{code} is your VolunTrack code', { code }),
      html: `<p>${et(lang, 'Your code to see the volunteer hours students asked you to confirm is:')}</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
        <p>${et(lang, 'It works for {minutes} minutes. If you didn’t ask for it, ignore this email: nobody can see your requests without it.', { minutes: SUPERVISOR_CODE_MINUTES })}</p>
        ${emailFooterHtml(lang)}`,
    })
    if (!sent.sent) await query('DELETE FROM supervisor_account_codes WHERE email = $1', [email])
    return res.json(SAME_ANSWER)
  } catch (error) {
    console.error('supervisor account code failed:', error)
    return res.status(500).json({ error: 'Could not send the code.' })
  }
})

// POST /verify { email, code } → { token, email, expiresAt }. The code is
// spent in the same DELETE that checks it; wrong tries are counted.
router.post('/verify', codeLimiter, async (req, res) => {
  const email = supervisorEmail(req.body?.email)
  const code = String(req.body?.code ?? '').replace(/\D/g, '')
  if (!email || code.length !== 6) return res.status(400).json({ error: 'Enter the 6-digit code we emailed you.' })
  try {
    const { rows: spent } = await query(
      `DELETE FROM supervisor_account_codes
        WHERE email = $1 AND code_hash = $2 AND tries < $3 AND sent_at > now() - make_interval(mins => $4)
        RETURNING email`,
      [email, supervisorCodeHash(email, code), SUPERVISOR_CODE_TRIES, SUPERVISOR_CODE_MINUTES],
    )
    if (spent.length === 0) {
      await query('UPDATE supervisor_account_codes SET tries = tries + 1 WHERE email = $1', [email])
      return res.status(400).json({ error: 'That code isn’t right or has expired. Send a new one.' })
    }
    const { token, hash } = newOpaqueToken()
    const { rows } = await query(
      `INSERT INTO supervisor_sessions (token_hash, email, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))
       RETURNING expires_at`,
      [hash, email, SUPERVISOR_SESSION_DAYS],
    )
    return res.json({ token, email, expiresAt: rows[0].expires_at })
  } catch (error) {
    console.error('supervisor account verify failed:', error)
    return res.status(500).json({ error: 'Could not sign you in.' })
  }
})

// The signed-in supervisor's proven address, or a 401.
async function supervisorSession(req, res, next) {
  const token = String(req.get('x-supervisor-token') || '')
  if (!looksLikeToken(token)) return res.status(401).json({ error: 'Sign in again.', signedOut: true })
  try {
    const { rows } = await query(
      `UPDATE supervisor_sessions SET last_seen_at = now()
        WHERE token_hash = $1 AND expires_at > now() AND signed_out_at IS NULL
        RETURNING email`,
      [tokenHash(token)],
    )
    if (!rows[0]) return res.status(401).json({ error: 'Sign in again.', signedOut: true })
    req.supervisorEmail = rows[0].email
    return next()
  } catch (error) { return next(error) }
}

// GET /requests → { email, waiting: [...], answered: [...] }: only requests sent to this address.
router.get('/requests', listLimiter, supervisorSession, async (req, res) => {
  try {
    const waiting = await deps.pendingForSupervisor(req.supervisorEmail)
    const { rows: answered } = await query(
      `SELECT id, student_name, activity, hours::float8 AS hours, created_at, status, responded_at
         FROM supervisor_verifications
        WHERE lower(supervisor_email) = $1 AND status <> 'pending'
          AND created_at > now() - make_interval(days => $2)
        ORDER BY COALESCE(responded_at, created_at) DESC
        LIMIT 200`,
      [req.supervisorEmail, SUPERVISOR_HISTORY_DAYS],
    )
    return res.json({
      email: req.supervisorEmail,
      waiting: waiting.map((r) => supervisorRequestOut({ ...r, status: 'pending' })),
      answered: answered.map(supervisorRequestOut),
    })
  } catch (error) {
    console.error('supervisor account list failed:', error)
    return res.status(500).json({ error: 'Could not load the requests.' })
  }
})

// POST /decide { signature, signerName, attest, approve: [ids], reject: [ids] }
// — exactly the inbox's rules; only ids sent to this address count.
router.post('/decide', listLimiter, supervisorSession, async (req, res) => {
  try {
    const approve = Array.isArray(req.body?.approve) ? req.body.approve.map(String).slice(0, 200) : []
    const reject = Array.isArray(req.body?.reject) ? req.body.reject.map(String).slice(0, 200) : []
    if (approve.length + reject.length === 0) return res.status(400).json({ error: 'Choose at least one request.' })
    // The address was proven with the emailed code, like the inbox link.
    const checks = { signerName: req.body?.signerName, attest: req.body?.attest === true, ip: req.ip, agent: req.get('user-agent'), emailProven: true }
    const mine = new Map((await deps.pendingForSupervisor(req.supervisorEmail)).map((r) => [r.id, r.token]))
    const receipts = []
    let approved = 0
    let rejected = 0
    let firstError = null
    for (const id of approve) {
      if (!mine.has(id)) continue
      const out = await deps.decideVerification(mine.get(id), 'approve', req.body?.signature, null, [], null, checks)
      if (out.status === 'approved') approved += 1
      else if (out.error && !firstError) firstError = out
      if (out.receipt) receipts.push({ ...out.receipt, withdrawToken: out.withdrawToken })
    }
    if (firstError && approved === 0) return res.status(firstError.code || 400).json({ error: firstError.error })
    for (const id of reject) {
      if (!mine.has(id) || approve.includes(id)) continue
      const out = await deps.decideVerification(mine.get(id), 'reject', null, null, [], null, checks)
      if (out.status === 'rejected') rejected += 1
    }
    if (receipts.length) deps.sendSignoffReceipt(req.supervisorEmail, receipts)
    return res.json({ ok: true, approved, rejected })
  } catch (error) {
    console.error('supervisor account decide failed:', error)
    return res.status(500).json({ error: 'Could not save your decisions.' })
  }
})

// POST /sign-out — ends every session for this address.
router.post('/sign-out', listLimiter, supervisorSession, async (req, res) => {
  try {
    await query('UPDATE supervisor_sessions SET signed_out_at = now() WHERE email = $1 AND signed_out_at IS NULL', [req.supervisorEmail])
    return res.json({ ok: true })
  } catch (error) {
    console.error('supervisor account sign-out failed:', error)
    return res.status(500).json({ error: 'Could not sign you out.' })
  }
})

export default router
