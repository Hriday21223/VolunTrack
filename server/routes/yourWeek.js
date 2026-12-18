// "Your week" Monday note (#1561, server/yourWeek.js): the cron trigger and
// the student's or event host's switch in Settings. It's a bell note (and a
// push), not an email, so there is no unsubscribe link to handle.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { runYourWeek } from '../yourWeek.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// POST /api/your-week/internal/run { dryRun?, only? } — counts only.
router.post('/internal/run', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  let only = null
  if (req.body?.only !== undefined) {
    const ids = req.body.only
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every((x) => typeof x === 'string' && x.length <= 100)) {
      return res.status(400).json({ error: 'only must be a list of up to 100 user ids.' })
    }
    only = ids
  }
  try {
    const out = await runYourWeek({ dryRun, only })
    return res.json({ ok: true, dryRun, ...out })
  } catch (error) {
    console.error('your week run failed:', error)
    return res.status(500).json({ error: 'Could not send the weekly notes.' })
  }
})

router.get('/preference', limiter, requireDb, requireAuth('student', 'volunteer'), async (req, res) => {
  try {
    const { rows } = await query('SELECT your_week_opt_out FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ enabled: !rows[0].your_week_opt_out })
  } catch (error) {
    console.error('your week preference read failed:', error)
    return res.status(500).json({ error: 'Could not read your notification preference.' })
  }
})

router.patch('/preference', limiter, requireDb, requireAuth('student', 'volunteer'), async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' })
  try {
    await query('UPDATE users SET your_week_opt_out = $1 WHERE id = $2', [!req.body.enabled, req.auth.sub])
    return res.json({ enabled: req.body.enabled })
  } catch (error) {
    console.error('your week preference update failed:', error)
    return res.status(500).json({ error: 'Could not save your notification preference.' })
  }
})

export default router
