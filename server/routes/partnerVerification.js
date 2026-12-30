// Verified partner nonprofits (#1801), /api/partner-verification. A Task
// Maker (role volunteer) asks to be verified; a VolunTrack admin (Users area)
// approves, declines or later removes it. Only the decision, who made it and
// when are kept (users.verified_partner_at / _by), plus the request time and
// an optional short note from the Task Maker. No documents are uploaded or kept.
// The badge shows on their tasks (organizerVerified) and profile (verified).
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { recordAudit, AUDIT } from '../audit.js'
import { partnerState, readPartnerDecision, partnerNote, PARTNER_ROLES } from '../helperRoles.js'

const router = express.Router()
const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false })
// Asking is rare: a small limit keeps the admin's list clean.
const askLimiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Try again later.' } })

router.use((req, res, next) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Not available.' })
  res.set('Cache-Control', 'no-store')
  next()
})

const meOut = (row) => ({
  state: partnerState(row),
  requestedAt: row?.verified_partner_requested_at || null,
  verifiedAt: row?.verified_partner_at || null,
  note: row?.verified_partner_note || null,
})

// GET /me — the Task Maker's own state.
router.get('/me', limiter, requireAuth(...PARTNER_ROLES), async (req, res) => {
  try {
    const { rows } = await query('SELECT verified_partner_at, verified_partner_requested_at, verified_partner_note FROM users WHERE id = $1', [req.auth.sub])
    return res.json(meOut(rows[0]))
  } catch (error) {
    console.error('partner state failed:', error)
    return res.status(500).json({ error: 'Could not load this.' })
  }
})

// POST /me { note } — ask to be verified. Suspended accounts can't.
router.post('/me', askLimiter, requireAuth(...PARTNER_ROLES), async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE users SET verified_partner_requested_at = now(), verified_partner_note = $2
        WHERE id = $1 AND role = 'volunteer' AND verified_partner_at IS NULL AND posting_suspended_at IS NULL
        RETURNING verified_partner_at, verified_partner_requested_at, verified_partner_note`,
      [req.auth.sub, partnerNote(req.body?.note)],
    )
    if (!rows[0]) return res.status(409).json({ error: 'This account can’t ask to be verified right now.' })
    return res.json(meOut(rows[0]))
  } catch (error) {
    console.error('partner request failed:', error)
    return res.status(500).json({ error: 'Could not send the request.' })
  }
})

// DELETE /me — withdraw a request that hasn't been decided.
router.delete('/me', limiter, requireAuth(...PARTNER_ROLES), async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE users SET verified_partner_requested_at = NULL, verified_partner_note = NULL
        WHERE id = $1 AND verified_partner_at IS NULL
        RETURNING verified_partner_at, verified_partner_requested_at, verified_partner_note`,
      [req.auth.sub],
    )
    if (!rows[0]) return res.status(409).json({ error: 'Already verified. Ask us to remove it from the Contact page.' })
    return res.json(meOut(rows[0]))
  } catch (error) {
    console.error('partner withdraw failed:', error)
    return res.status(500).json({ error: 'Could not withdraw the request.' })
  }
})

// GET /admin — waiting requests and verified partners.
router.get('/admin', limiter, requireAuth('admin'), async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.organizer_website, u.verified_partner_requested_at, u.verified_partner_note,
              u.verified_partner_at, b.name AS verified_by_name,
              (SELECT COUNT(*)::int FROM public_tasks t WHERE t.created_by = u.id) AS tasks
         FROM users u LEFT JOIN users b ON b.id = u.verified_partner_by
        WHERE u.role = 'volunteer' AND (u.verified_partner_at IS NOT NULL OR u.verified_partner_requested_at IS NOT NULL)
        ORDER BY u.verified_partner_at IS NOT NULL, COALESCE(u.verified_partner_requested_at, u.verified_partner_at) DESC
        LIMIT 500`,
    )
    const out = (r) => ({
      id: r.id, name: r.name, email: r.email, website: r.organizer_website || null, tasks: r.tasks,
      requestedAt: r.verified_partner_requested_at, note: r.verified_partner_note,
      verifiedAt: r.verified_partner_at, verifiedBy: r.verified_by_name || null,
    })
    return res.json({
      waiting: rows.filter((r) => !r.verified_partner_at).map(out),
      verified: rows.filter((r) => r.verified_partner_at).map(out),
    })
  } catch (error) {
    console.error('partner admin list failed:', error)
    return res.status(500).json({ error: 'Could not load the list.' })
  }
})

// POST /admin/:userId { decision: approve | decline | remove }
router.post('/admin/:userId', limiter, requireAuth('admin'), async (req, res) => {
  const d = readPartnerDecision(req.body)
  if (!d.ok) return res.status(400).json({ error: d.error })
  try {
    const { rows } = d.verify
      ? await query(
        `UPDATE users SET verified_partner_at = now(), verified_partner_by = $2
          WHERE id = $1 AND role = 'volunteer' RETURNING id`,
        [req.params.userId, req.auth.sub],
      )
      : await query(
        `UPDATE users SET verified_partner_at = NULL, verified_partner_by = $2, verified_partner_requested_at = NULL, verified_partner_note = NULL
          WHERE id = $1 AND role = 'volunteer' RETURNING id`,
        [req.params.userId, req.auth.sub],
      )
    if (!rows[0]) return res.status(404).json({ error: 'No such Task Maker.' })
    recordAudit(req, {
      action: d.verify ? AUDIT.PARTNER_VERIFIED : AUDIT.PARTNER_UNVERIFIED,
      subjectUserId: req.params.userId, objectType: 'user', objectId: req.params.userId,
      meta: { decision: req.body.decision },
    })
    return res.json({ ok: true })
  } catch (error) {
    console.error('partner decision failed:', error)
    return res.status(500).json({ error: 'Could not save the decision.' })
  }
})

export default router
