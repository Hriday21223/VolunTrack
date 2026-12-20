import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { OPT_OUT_TABLE, verifyOptOut } from '../customerOptOut.js'

// Public: the signed link in a marketing email is the credential (#1641).
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))

function readLink(req) {
  const src = { ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) }
  const kind = String(src.k || '')
  const id = String(src.id || '')
  const t = String(src.t || '')
  return verifyOptOut(kind, id, t) ? { kind, id } : null
}

// GET /api/customer-emails/info?k=&id=&t= — the page's name and current choice.
router.get('/info', limiter, requireDb, async (req, res) => {
  const link = readLink(req)
  if (!link) return res.status(404).json({ error: 'This link doesn’t work. Ask us from the Contact page instead.' })
  try {
    const { rows: [r] } = await query(`SELECT name, marketing_opt_out_at FROM ${OPT_OUT_TABLE[link.kind]} WHERE id = $1`, [link.id])
    if (!r) return res.status(404).json({ error: 'This link doesn’t work. Ask us from the Contact page instead.' })
    return res.json({ name: r.name, kind: link.kind, unsubscribed: Boolean(r.marketing_opt_out_at) })
  } catch (error) {
    console.error('customer email info failed:', error.message)
    return res.status(500).json({ error: 'Could not load that.' })
  }
})

// POST /api/customer-emails/unsubscribe (also the one-click List-Unsubscribe
// target, which sends the link in the query string) and /resubscribe.
async function setChoice(req, res, off) {
  const link = readLink(req)
  if (!link) return res.status(404).json({ error: 'This link doesn’t work. Ask us from the Contact page instead.' })
  try {
    await query(
      `UPDATE ${OPT_OUT_TABLE[link.kind]} SET marketing_opt_out_at = ${off ? 'COALESCE(marketing_opt_out_at, now())' : 'NULL'} WHERE id = $1`,
      [link.id],
    )
    return res.json({ ok: true, unsubscribed: off })
  } catch (error) {
    console.error('customer email choice failed:', error.message)
    return res.status(500).json({ error: 'Could not save that.' })
  }
}
router.post('/unsubscribe', limiter, requireDb, express.urlencoded({ extended: false, limit: '2kb' }), (req, res) => setChoice(req, res, true))
router.post('/resubscribe', limiter, requireDb, (req, res) => setChoice(req, res, false))

export default router
