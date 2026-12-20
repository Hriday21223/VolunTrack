import express from 'express'
import { hasDatabase } from '../db.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { runAppNudges } from '../appNudges.js'

// VolunTrack's own tips, welcome steps and come-back notices (#1694,
// server/appNudges.js): the daily cron trigger.
const router = express.Router()

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// POST /api/nudges/internal/run  { dryRun?: boolean, only?: string[] }
// Driven by .github/workflows/app-nudges.yml. Answers counts only. `only`
// limits a run to those account ids (a test send); the schedule never passes it.
router.post('/internal/run', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  let only = null
  if (req.body?.only !== undefined) {
    const ids = req.body.only
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every((x) => typeof x === 'string' && x.length <= 100)) {
      return res.status(400).json({ error: 'only must be a list of up to 100 account ids.' })
    }
    only = ids
  }
  try {
    const counts = await runAppNudges({ dryRun, only })
    return res.json({ ok: true, dryRun, ...counts })
  } catch (error) {
    console.error('app nudge run failed:', error)
    return res.status(500).json({ error: 'Could not send the notices.' })
  }
})

export default router
