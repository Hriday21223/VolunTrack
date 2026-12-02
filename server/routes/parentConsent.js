import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { escapeHtml } from '../html.js'
import { createHash } from 'crypto'
import { sendWelcomeEmail, sendParentAccountEmail } from '../email.js'
import { hashPassword } from '../auth.js'
import { uid, generateToken } from '../ids.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE } from '../validate.js'

// Parental approval for an under-13 sign-up. POST /api/auth/register creates
// the account locked and emails the parent a link here; the 64-hex token in
// that link is the credential (the parent has no account). Two-step on
// purpose, like the digest unsubscribe in parent.js: the GET only renders the
// choice, so an email-security scanner or link prefetch can never approve a
// child's account — the POST does the state change. Renders its own pages;
// there is no frontend route for this.

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
})

const STYLE = 'font-family:system-ui,-apple-system,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1rem;line-height:1.5'
const BUTTON = 'font-size:1rem;padding:0.6rem 1.1rem;margin:0 0.5rem 0.5rem 0;cursor:pointer'

function page(bodyHtml) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>VolunTrack</title><body style="${STYLE}">${bodyHtml}</body></html>`
}

function message(text) {
  return page(`<p>${escapeHtml(text)}</p>`)
}

function validToken(token) {
  return /^[a-f0-9]{64}$/.test(token)
}

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).type('html').send(message('This service is temporarily unavailable.'))
  return next()
}

router.get('/:token', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return res.status(400).type('html').send(message('This link is not valid.'))
  try {
    const { rows } = await query(
      'SELECT name, email, parental_consent_status FROM users WHERE parent_consent_token = $1',
      [token],
    )
    const child = rows[0]
    if (!child) {
      return res.status(404).type('html').send(message('This link is invalid or has expired. If the request was declined or left unanswered for 14 days, the account was deleted.'))
    }
    if (child.parental_consent_status === 'approved') {
      return res.status(200).type('html').send(message(`You have already approved ${child.name}'s VolunTrack account.`))
    }
    const action = `/api/auth/parent-consent/${escapeHtml(token)}`
    return res.status(200).type('html').send(page(
      `<h1 style="font-size:1.3rem">Approve a VolunTrack account?</h1>
<p><strong>${escapeHtml(child.name)}</strong> (${escapeHtml(child.email)}) signed up for VolunTrack and told us they are under 13. They named you as their parent or guardian.</p>
<p>If you approve, your child can sign in and log volunteer hours. VolunTrack stores the name, email, grade and hours they enter, and shares those hours with their school if they link one. No ads, and nothing is sold.</p>
<p>If you decline, the account and everything in it is deleted now.</p>
<form method="post" action="${action}/approve" style="display:inline"><button type="submit" style="${BUTTON}">Approve</button></form>
<form method="post" action="${action}/decline" style="display:inline"><button type="submit" style="${BUTTON}">Decline and delete</button></form>`,
    ))
  } catch (error) {
    console.error('parent consent (GET) failed:', error)
    return res.status(500).type('html').send(message('Something went wrong. Please try again later.'))
  }
})

// On approval the parent gets a parent account linked to the child (#1097).
// No account with that email yet: one is made with no password and a
// one-time set-up link (#1099; the token's SHA-256 is stored, it expires in
// SETUP_DAYS). The account has accepted no Terms yet, so the app asks at the
// first sign-in. An existing parent account is linked. Any other kind of
// account is left alone: it can't be a parent.
const SETUP_DAYS = 14
const setupHash = (t) => createHash('sha256').update(`voluntrack-parent-setup:${t}`).digest('hex')
async function linkParentAccount(child) {
  const email = String(child.parent_consent_email || '').trim().toLowerCase()
  if (!email || email === String(child.email || '').toLowerCase()) return
  const { rows } = await query('SELECT id, role FROM users WHERE LOWER(email) = $1', [email])
  let parentId = rows[0]?.id
  let setupToken = null
  if (!rows[0]) {
    setupToken = generateToken()
    parentId = uid('usr')
    const first = String(child.name || '').trim().split(/\s+/)[0] || 'Student'
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, setup_token_hash, setup_expires_at)
       VALUES ($1, 'parent', $2, $3, NULL, $4, now() + make_interval(days => $5))`,
      [parentId, `${first}'s parent`, email, setupHash(setupToken), SETUP_DAYS],
    )
  } else if (rows[0].role !== 'parent') {
    return
  }
  await query('INSERT INTO parent_child_links (parent_id, child_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [parentId, child.id])
  if (!email.endsWith('@test.com')) {
    await sendParentAccountEmail({ to: email, childName: child.name, setupToken, days: SETUP_DAYS }).catch((e) => console.error('parent account email failed:', e.message))
  }
}

// The set-up link's page (/parent-setup?token=, ParentSetup.jsx): GET says
// whose account it is; POST { password } sets the password once.
const SETUP_GONE = 'This link has expired or was already used. Use Forgot password on the sign-in page to choose a password.'
router.get('/setup/:token', limiter, requireDb, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT email FROM users WHERE setup_token_hash = $1 AND setup_expires_at > now()',
      [setupHash(String(req.params.token))],
    )
    if (!rows[0]) return res.status(410).json({ error: SETUP_GONE })
    return res.json({ email: rows[0].email })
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
        RETURNING email`,
      [setupHash(String(req.params.token)), await hashPassword(password)],
    )
    if (!rows[0]) return res.status(410).json({ error: SETUP_GONE })
    return res.json({ ok: true, email: rows[0].email })
  } catch (error) {
    console.error('parent setup failed:', error)
    return res.status(500).json({ error: 'Could not set your password.' })
  }
})

// Idempotent: a second click on Approve still matches the row.
router.post('/:token/approve', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return res.status(400).type('html').send(message('This link is not valid.'))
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
    if (!child) return res.status(404).type('html').send(message('This link is invalid or has expired.'))
    // The welcome email was held back at sign-up; it goes out once, on the
    // approval that actually unlocked the account.
    if (child.was === 'pending') {
      sendWelcomeEmail({ to: child.email, name: child.name, role: 'student', language: child.language }).catch((e) => console.error('welcome email failed:', e.message))
      try { await linkParentAccount(child) } catch (e) { console.error('parent account link failed:', e.message) }
    }
    return res.status(200).type('html').send(message(`Thank you. ${child.name} can now sign in to VolunTrack. We've emailed you a link to your parent account, which is linked to theirs.`))
  } catch (error) {
    console.error('parent consent (approve) failed:', error)
    return res.status(500).type('html').send(message('Something went wrong. Please try again later.'))
  }
})

// Declining deletes the account outright — only one still waiting, so a link
// kept from an old email can never delete an account a parent later approved.
router.post('/:token/decline', limiter, requireDb, async (req, res) => {
  const token = String(req.params.token || '')
  if (!validToken(token)) return res.status(400).type('html').send(message('This link is not valid.'))
  try {
    const { rowCount } = await query(
      `DELETE FROM users WHERE parent_consent_token = $1 AND parental_consent_status = 'pending'`,
      [token],
    )
    if (rowCount === 0) {
      return res.status(404).type('html').send(message('This link is invalid, has expired, or the account was already approved. To remove an approved account, contact us.'))
    }
    return res.status(200).type('html').send(message('The request was declined and the account has been deleted.'))
  } catch (error) {
    console.error('parent consent (decline) failed:', error)
    return res.status(500).type('html').send(message('Something went wrong. Please try again later.'))
  }
})

export default router
