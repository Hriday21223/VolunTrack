import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { escapeHtml } from '../html.js'
import { setupHash } from '../setupLink.js'
import { sendWelcomeEmail, sendParentAccountEmail, emailApiBase } from '../email.js'
import { emailAccountId } from '../accountIdEmail.js'
import { hashPassword } from '../auth.js'
import { uid, generateToken } from '../ids.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE } from '../validate.js'
import { cronLimiter, requireCronKey } from '../cronAuth.js'
import { runParentConsentReminders } from '../parentConsentReminders.js'
import { PARENT_CONSENT_TTL_DAYS } from './auth.js'

// Parental approval for an under-13 sign-up. POST /api/auth/register creates
// the account locked and emails the parent a link here; the 64-hex token in
// that link is the credential (the parent has no account). Two-step on
// purpose, like the digest unsubscribe in parent.js: the GET only renders the
// choice, so an email-security scanner or link prefetch can never approve a
// child's account — the POST does the state change. The page itself is the
// app's /parent-approval (#1376).

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
})

const STYLE = 'font-family:system-ui,-apple-system,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1rem;line-height:1.5'

function page(bodyHtml) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VolunTrack</title><body style="${STYLE}">${bodyHtml}</body></html>`
}

function message(text) {
  return page(`<p>${escapeHtml(text)}</p>`)
}

function validToken(token) {
  return /^[a-f0-9]{64}$/.test(token)
}

function requireDb(req, res, next) {
  if (!hasDatabase()) return reply(req, res, 503, { error: 'This service is temporarily unavailable.' })
  return next()
}

// The app page posts JSON and gets JSON; an old plain form post still gets a page.
function reply(req, res, status, body) {
  if (req.is('application/json')) return res.status(status).json(body)
  return res.status(status).type('html').send(message(body.error || body.message))
}

// The page is the app's /parent-approval?token= (ParentApproval.jsx, #1376),
// so a parent sees our own site and look. It reads this, and the buttons post
// to /approve and /decline below with JSON.
// POST /api/auth/parent-consent/internal/reminders { dryRun? } (x-cron-key),
// daily from .github/workflows/parent-consent-reminders.yml (#1402): reminds
// parents who haven't answered an under-13 sign-up. Counts only (the Actions
// log is public).
router.post('/internal/reminders', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  try {
    return res.json({ ok: true, ...(await runParentConsentReminders({ ttlDays: PARENT_CONSENT_TTL_DAYS, dryRun: req.body?.dryRun === true })) })
  } catch (error) {
    console.error('parent consent reminders failed:', error.message)
    return res.status(500).json({ error: 'Could not send the parent reminders.' })
  }
})

router.get('/info/:token', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return res.status(400).json({ error: 'This link is not valid.', invalid: true })
  try {
    const { rows } = await query(
      'SELECT name, email, parental_consent_status FROM users WHERE parent_consent_token = $1',
      [token],
    )
    if (!rows[0]) return res.status(404).json({ error: 'This link is invalid or has expired.', gone: true })
    res.set('Cache-Control', 'no-store')
    return res.json({ name: rows[0].name, email: rows[0].email, status: rows[0].parental_consent_status === 'approved' ? 'approved' : 'pending' })
  } catch (error) {
    console.error('parent consent (info) failed:', error)
    return res.status(500).json({ error: 'Something went wrong. Please try again later.' })
  }
})

// Links in emails sent before #1376 pointed here: send them to the app page.
router.get('/:token', limiter, (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return res.status(400).type('html').send(message('This link is not valid.'))
  return res.redirect(302, `${emailApiBase()}/parent-approval?token=${token}`)
})

// On approval the parent gets a parent account linked to the child (#1097).
// No account with that email yet: one is made with no password and a
// one-time set-up link (#1099; the token's SHA-256 is stored, it expires in
// SETUP_DAYS). The account has accepted no Terms yet, so the app asks at the
// first sign-in. An existing parent account is linked. Any other kind of
// account is left alone: it can't be a parent.
const SETUP_DAYS = 14
async function linkParentAccount(child) {
  const email = String(child.parent_consent_email || '').trim().toLowerCase()
  if (!email || email === String(child.email || '').toLowerCase()) return
  const { rows } = await query('SELECT id, role, language FROM users WHERE LOWER(email) = $1', [email])
  let parentId = rows[0]?.id
  let setupToken = null
  if (!rows[0]) {
    setupToken = generateToken()
    parentId = uid('usr')
    const first = String(child.name || '').trim().split(/\s+/)[0] || 'Student'
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, setup_token_hash, setup_expires_at, language)
       VALUES ($1, 'parent', $2, $3, NULL, $4, now() + make_interval(days => $5), $6)`,
      // Starts in the child's language (#1851); they can change it in Settings.
      [parentId, `${first}'s parent`, email, setupHash(setupToken), SETUP_DAYS, child.language || null],
    )
  } else if (rows[0].role !== 'parent') {
    return
  }
  await query('INSERT INTO parent_child_links (parent_id, child_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [parentId, child.id])
  if (!email.endsWith('@test.com')) {
    await sendParentAccountEmail({ to: email, childName: child.name, setupToken, days: SETUP_DAYS, language: rows[0]?.language || child.language }).catch((e) => console.error('parent account email failed:', e.message))
  }
}

// The set-up link's page (/parent-setup?token=, or /account-setup for a school or
// organization made after a call; ParentSetup.jsx): GET says
// whose account it is; POST { password } sets the password once.
const SETUP_GONE = 'This link has expired or was already used. Use Forgot password on the sign-in page to choose a password.'
router.get('/setup/:token', limiter, requireDb, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT email, role FROM users WHERE setup_token_hash = $1 AND setup_expires_at > now()',
      [setupHash(String(req.params.token))],
    )
    if (!rows[0]) return res.status(410).json({ error: SETUP_GONE })
    return res.json({ email: rows[0].email, parent: rows[0].role === 'parent' })
  } catch (error) {
    console.error('parent setup open failed:', error)
    return res.status(500).json({ error: 'Could not open the link.' })
  }
})

router.post('/setup/:token', limiter, requireDb, async (req, res) => {
  const password = String(req.body?.password || '')
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Your password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  try {
    // Claimed in one UPDATE, so the link works once.
    const { rows } = await query(
      `UPDATE users SET password_hash = $2, setup_token_hash = NULL, setup_expires_at = NULL
        WHERE setup_token_hash = $1 AND setup_expires_at > now()
        RETURNING id, email`,
      [setupHash(String(req.params.token)), await hashPassword(password)],
    )
    if (!rows[0]) return res.status(410).json({ error: SETUP_GONE })
    emailAccountId(rows[0].id) // #1502: the parent account is theirs now; not awaited
    return res.json({ ok: true, email: rows[0].email })
  } catch (error) {
    console.error('parent setup failed:', error)
    return res.status(500).json({ error: 'Could not set your password.' })
  }
})

// Idempotent: a second click on Approve still matches the row.
router.post('/:token/approve', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return reply(req, res, 400, { error: 'This link is not valid.' })
  try {
    const { rows } = await query(
      `WITH prev AS (
         SELECT id, parental_consent_status AS was FROM users WHERE parent_consent_token = $1 FOR UPDATE
       )
       UPDATE users u
          SET parental_consent_status = 'approved', parental_consent_at = COALESCE(u.parental_consent_at, now())
         FROM prev
        WHERE u.id = prev.id
        RETURNING u.id, u.name, u.email, u.language, u.parent_consent_email, prev.was`,
      [token],
    )
    const child = rows[0]
    if (!child) return reply(req, res, 404, { error: 'This link is invalid or has expired.', gone: true })
    // The welcome email was held back at sign-up; it goes out once, on the
    // approval that actually unlocked the account.
    if (child.was === 'pending') {
      sendWelcomeEmail({ to: child.email, name: child.name, role: 'student', language: child.language }).catch((e) => console.error('welcome email failed:', e.message))
      emailAccountId(child.id, child.language) // #1502, held back like the welcome email
      try { await linkParentAccount(child) } catch (e) { console.error('parent account link failed:', e.message) }
    }
    return reply(req, res, 200, { ok: true, name: child.name, message: `Thank you. ${child.name} can now sign in to VolunTrack. We've emailed you a link to your parent account, which is linked to theirs.` })
  } catch (error) {
    console.error('parent consent (approve) failed:', error)
    return reply(req, res, 500, { error: 'Something went wrong. Please try again later.' })
  }
})

// Declining deletes the account outright — only one still waiting, so a link
// kept from an old email can never delete an account a parent later approved.
router.post('/:token/decline', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return reply(req, res, 400, { error: 'This link is not valid.' })
  try {
    const { rowCount } = await query(
      `DELETE FROM users WHERE parent_consent_token = $1 AND parental_consent_status = 'pending'`,
      [token],
    )
    if (rowCount === 0) {
      return reply(req, res, 404, { error: 'This link is invalid, has expired, or the account was already approved. To remove an approved account, contact us.', gone: true })
    }
    return reply(req, res, 200, { ok: true, message: 'The request was declined and the account has been deleted.' })
  } catch (error) {
    console.error('parent consent (decline) failed:', error)
    return reply(req, res, 500, { error: 'Something went wrong. Please try again later.' })
  }
})

export default router
