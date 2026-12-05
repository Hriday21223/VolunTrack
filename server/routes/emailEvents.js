import express from 'express'
import rateLimit from 'express-rate-limit'
import { timingSafeEqual } from 'crypto'
import { hasDatabase } from '../db.js'
import { applyBrevoEvent } from '../emailLog.js'

// POST /api/email-events/brevo (#1162): Brevo's transactional webhook tells us
// when an email was delivered, bounced, blocked or marked as spam, and the
// email check (Admin → Users → Find a user) shows it. Off (503) until
// BREVO_WEBHOOK_SECRET is set; Brevo sends it as "Authorization: Bearer
// <secret>" (the webhook's token authentication). Brevo may send one event or
// a list.
const router = express.Router()
const limiter = rateLimit({ windowMs: 60 * 1000, max: 600, standardHeaders: true, legacyHeaders: false })

function keyMatches(req) {
  const secret = String(process.env.BREVO_WEBHOOK_SECRET || '')
  const given = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '')
  const a = Buffer.from(given)
  const b = Buffer.from(secret)
  return secret.length >= 16 && a.length === b.length && timingSafeEqual(a, b)
}

router.post('/brevo', limiter, async (req, res) => {
  if (!process.env.BREVO_WEBHOOK_SECRET || !hasDatabase()) return res.status(503).json({ error: 'Email events are not set up.' })
  if (!keyMatches(req)) return res.status(401).json({ error: 'Not allowed.' })
  const events = (Array.isArray(req.body) ? req.body : [req.body]).slice(0, 100)
  let updated = 0
  for (const evt of events) {
    if (await applyBrevoEvent(evt).catch((e) => { console.error('email event failed:', e.message); return false })) updated += 1
  }
  return res.json({ ok: true, updated })
})

export default router
