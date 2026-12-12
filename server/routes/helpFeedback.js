import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'

// "Was this helpful?" under each Help answer (src/components/HelpfulVote.jsx):
// a yes or no per FAQ answer, kept as daily counts (help_feedback) for
// KEEP_DAYS days. No account, address or device is stored, so a vote can't be
// traced to anyone. Admin → Help desk shows which answers confuse people.

const router = express.Router()
const KEEP_DAYS = 365
export const ANSWER_ID = /^faq_[a-f0-9]{8}$/

const voteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests.' },
})
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX, keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// → { id, helpful } or null.
export function readVote(body) {
  const id = String(body?.id || '')
  if (!ANSWER_ID.test(id) || typeof body?.helpful !== 'boolean') return null
  return { id, helpful: body.helpful }
}

let posts = 0
router.post('/', voteLimiter, requireDb, async (req, res) => {
  const vote = readVote(req.body)
  if (!vote) return res.status(400).json({ error: 'Invalid vote.' })
  try {
    await query(
      `INSERT INTO help_feedback (day, answer_id, helpful, unhelpful) VALUES (CURRENT_DATE, $1, $2, $3)
       ON CONFLICT (day, answer_id) DO UPDATE SET helpful = help_feedback.helpful + $2, unhelpful = help_feedback.unhelpful + $3`,
      [vote.id, vote.helpful ? 1 : 0, vote.helpful ? 0 : 1],
    )
    posts += 1
    if (posts % 200 === 0) query(`DELETE FROM help_feedback WHERE day < CURRENT_DATE - ${KEEP_DAYS}`).catch(() => {})
    return res.status(204).end()
  } catch (error) {
    console.error('help feedback failed:', error.message)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// Totals per answer for the last 30/90/365 days, most "no" first.
router.get('/admin', adminLimiter, requireAuth('admin'), requireDb, async (req, res) => {
  const days = [30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 30
  try {
    const { rows } = await query(
      `SELECT answer_id AS id, SUM(helpful)::int AS helpful, SUM(unhelpful)::int AS unhelpful
         FROM help_feedback WHERE day > CURRENT_DATE - $1::int
        GROUP BY answer_id ORDER BY SUM(unhelpful) DESC, SUM(helpful) DESC LIMIT 200`,
      [days],
    )
    return res.json({ days, answers: rows })
  } catch (error) {
    console.error('help feedback admin failed:', error.message)
    return res.status(500).json({ error: 'Could not load the ratings.' })
  }
})

export default router
