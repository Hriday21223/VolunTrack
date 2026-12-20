import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { listApprovals, ownerOkChoices, saveOwnerOkChoices, riskyList } from '../approvals.js'
import { recordAudit, AUDIT } from '../audit.js'
import { notifyAdmins } from '../adminNotify.js'

// The owner's OK for risky actions (#1166, server/approvals.js). Every admin
// can open this (no RULES entry): a co-admin sees and cancels their own
// requests; the main admin sees all of them and declines (approving is the
// original request sent again with x-approval-id).
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

router.get('/', ...admin, async (req, res) => {
  try {
    const { isMain } = await adminAccess(req.auth.sub)
    return res.json({ isMain, approvals: await listApprovals(req.auth.sub, isMain) })
  } catch (error) {
    console.error('list approvals failed:', error.message)
    return res.status(500).json({ error: 'Could not load the approvals.' })
  }
})

// Which actions need the owner's OK (#1168). Every admin can read it (a
// co-admin sees what will wait); only the main admin changes it.
router.get('/settings', ...admin, async (req, res) => {
  try {
    const { isMain } = await adminAccess(req.auth.sub)
    return res.json({ isMain, actions: riskyList(await ownerOkChoices()) })
  } catch (error) {
    console.error('load owner-ok settings failed:', error.message)
    return res.status(500).json({ error: 'Could not load the settings.' })
  }
})

router.put('/settings', ...admin, async (req, res) => {
  try {
    const { isMain } = await adminAccess(req.auth.sub)
    if (!isMain || req.auth?.testBy) return res.status(403).json({ error: 'Only the main admin can choose which actions need their OK.' })
    const choices = req.body?.choices
    if (!choices || typeof choices !== 'object' || Array.isArray(choices)) return res.status(400).json({ error: 'Send the choices.' })
    const saved = await saveOwnerOkChoices(choices)
    recordAudit(req, { action: AUDIT.OWNER_OK_CHANGED, meta: { on: Object.keys(saved).filter((k) => saved[k]) } })
    return res.json({ isMain, actions: riskyList(saved) })
  } catch (error) {
    console.error('save owner-ok settings failed:', error.message)
    return res.status(500).json({ error: 'Could not save the settings.' })
  }
})

router.post('/:id/decline', ...admin, async (req, res) => {
  try {
    const { isMain } = await adminAccess(req.auth.sub)
    if (!isMain || req.auth?.testBy) return res.status(403).json({ error: 'Only the main admin can decline these.' })
    const note = String(req.body?.note || '').trim().slice(0, 300) || null
    const { rows: [declined] } = await query(
      `UPDATE admin_approvals SET status = 'declined', decided_by = $2, decided_at = now(), result = $3 WHERE id = $1 AND status = 'pending'
       RETURNING requested_by, description`,
      [String(req.params.id), req.auth.sub, note],
    )
    if (!declined) return res.status(409).json({ error: 'That request was already handled.' })
    if (declined.requested_by !== req.auth.sub) {
      notifyAdmins([declined.requested_by], {
        kind: 'admin_ok_answer', title: 'The main admin said no', body: note ? `${declined.description} — ${note}` : declined.description, link: '/admin/today',
      })
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('decline approval failed:', error.message)
    return res.status(500).json({ error: 'Could not decline it.' })
  }
})

router.post('/:id/cancel', ...admin, async (req, res) => {
  try {
    const { rowCount } = await query(
      `UPDATE admin_approvals SET status = 'cancelled', decided_at = now() WHERE id = $1 AND status = 'pending' AND requested_by = $2`,
      [String(req.params.id), req.auth.sub],
    )
    if (!rowCount) return res.status(409).json({ error: 'That request was already handled.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('cancel approval failed:', error.message)
    return res.status(500).json({ error: 'Could not cancel it.' })
  }
})

export default router
