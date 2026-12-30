// Email waitlist for launch news (#1805). Mounted at /api/waitlist (public)
// and /api/admin/waitlist (admin, settings area). Gated by the optional
// feature `email_waitlist` (adminOnly: the VolunTrack admin's kill switch).
// Nothing here sends email: the owner sends launch news later, with each
// person's leave link from the download.
import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { uid } from '../ids.js'
import { verifyTurnstile } from '../turnstile.js'
import { asciiAddress } from '../inputSafety.js'
import { featureOnFor } from '../featureAccess.js'
import { recordAudit, AUDIT } from '../audit.js'
import { emailApiBase } from '../email.js'
import { csvCell } from '../../src/lib/csv.js'
import { cleanWaitlistEmail, verifyWaitlistToken, waitlistLeavePath } from '../waitlist.js'

const router = express.Router()
export const adminRouter = express.Router()

// Public and unauthenticated: keyed on the address (guards against filling
// the list), small enough to persist across restarts.
const joinLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})
const readLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const isOpen = () => featureOnFor(null, 'email_waitlist')
const LANGS = /^[a-z]{2}(-[A-Za-z]{2})?$/

// GET /api/waitlist/status → { open }
router.get('/status', readLimiter, async (_req, res) => {
  res.set('Cache-Control', 'no-store')
  return res.json({ open: hasDatabase() && (await isOpen()) })
})

// POST /api/waitlist { email, language?, turnstileToken? } → { ok, leavePath }
// Same answer whether or not the address was already on the list.
router.post('/', joinLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  try {
    if (!(await isOpen())) return res.status(403).json({ error: 'The waitlist is closed right now.' })
    const email = asciiAddress(req.body?.email) ? cleanWaitlistEmail(req.body.email) : null
    if (!email) return res.status(400).json({ error: 'Enter a valid email address.' })
    const lang = typeof req.body?.language === 'string' && LANGS.test(req.body.language) ? req.body.language : null
    await query(
      `INSERT INTO waitlist_signups (id, email, language) VALUES ($1, $2, $3)
       ON CONFLICT (lower(email)) DO NOTHING`,
      [uid('wl'), email, lang],
    )
    const { rows: [row] } = await query('SELECT id FROM waitlist_signups WHERE lower(email) = $1', [email])
    return res.json({ ok: true, leavePath: row ? waitlistLeavePath(row.id) : null })
  } catch (error) {
    console.error('waitlist join failed:', error.message)
    return res.status(500).json({ error: 'Could not add you to the list. Please try again.' })
  }
})

// POST /api/waitlist/leave { id, t } → deletes the row. Works even when the
// feature is off: leaving must always be possible.
router.post('/leave', joinLimiter, requireDb, async (req, res) => {
  try {
    const { id, t } = req.body || {}
    if (!verifyWaitlistToken(id, t)) return res.status(400).json({ error: 'That link is not valid.' })
    await query('DELETE FROM waitlist_signups WHERE id = $1', [id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('waitlist leave failed:', error.message)
    return res.status(500).json({ error: 'Could not remove you. Please try again.' })
  }
})

// ── Admin ────────────────────────────────────────────────────────────────
// GET /api/admin/waitlist → { count, open }
adminRouter.get('/', readLimiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    const { rows: [r] } = await query('SELECT COUNT(*)::int AS n FROM waitlist_signups')
    return res.json({ count: r.n, open: await isOpen() })
  } catch (error) {
    console.error('admin waitlist read failed:', error.message)
    return res.status(500).json({ error: 'Could not load the waitlist.' })
  }
})

// GET /api/admin/waitlist/export → CSV (email, joined, language, leave link)
adminRouter.get('/export', readLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query('SELECT id, email, language, created_at FROM waitlist_signups ORDER BY created_at')
    const base = emailApiBase()
    const lines = [['Email', 'Joined', 'Language', 'Leave link (put in every email)']]
    for (const r of rows) lines.push([r.email, new Date(r.created_at).toISOString(), r.language || '', base + waitlistLeavePath(r.id)])
    recordAudit(req, { action: AUDIT.WAITLIST_EXPORTED, meta: { rows: rows.length } })
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', 'attachment; filename="voluntrack-waitlist.csv"')
    res.set('Cache-Control', 'no-store')
    return res.send('\uFEFF' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n'))
  } catch (error) {
    console.error('admin waitlist export failed:', error.message)
    return res.status(500).json({ error: 'Could not export the waitlist.' })
  }
})

export default router
