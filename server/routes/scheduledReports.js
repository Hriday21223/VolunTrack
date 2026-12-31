// Scheduled report emails (#1870): the school's settings, a co-admin's
// opt-in, "Send me a sample now" and the daily cron trigger. Behind the
// `scheduled_reports` switch (server/featureSwitches.js).
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { hasEmail } from '../email.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { requireFeature } from '../featureAccess.js'
import { clubScope } from '../clubScope.js'
import { readSchedule } from '../scheduledReports.js'
import { runScheduledReports, sendSample } from '../scheduledReportsRun.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// A sample is an email to yourself: a few an hour is plenty.
const sampleLimiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const feature = requireFeature('scheduled_reports')

// POST /api/scheduled-reports/internal/run { dryRun? } — counts only.
router.post('/internal/run', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  try {
    const out = await runScheduledReports({ dryRun })
    return res.json({ ok: true, dryRun, ...out, emailConfigured: hasEmail() })
  } catch (error) {
    console.error('scheduled reports run failed:', error)
    return res.status(500).json({ error: 'Could not run the scheduled reports.' })
  }
})

router.get('/settings', limiter, requireDb, requireAuth('school', 'school_staff'), feature, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT u.role, u.scheduled_reports_opt_in, s.report_schedule
         FROM users u JOIN schools s ON s.id = u.school_id WHERE u.id = $1`,
      [req.auth.sub],
    )
    if (!rows[0]) return res.status(404).json({ error: 'School not found.' })
    const { schedule } = readSchedule(rows[0].report_schedule || {})
    const main = rows[0].role === 'school'
    return res.json({
      canEdit: main,
      schedule: schedule || readSchedule({}).schedule,
      optedIn: main || rows[0].scheduled_reports_opt_in,
      scoped: main ? false : Boolean(await clubScope(req.auth.sub)),
    })
  } catch (error) {
    console.error('scheduled reports settings read failed:', error)
    return res.status(500).json({ error: 'Could not load the report settings.' })
  }
})

router.put('/settings', limiter, requireDb, requireAuth('school'), feature, async (req, res) => {
  const { schedule, error } = readSchedule(req.body)
  if (error) return res.status(400).json({ error })
  try {
    const { rowCount } = await query(
      'UPDATE schools SET report_schedule = $1 WHERE id = (SELECT school_id FROM users WHERE id = $2)',
      [JSON.stringify(schedule), req.auth.sub],
    )
    if (rowCount === 0) return res.status(404).json({ error: 'School not found.' })
    return res.json({ schedule })
  } catch (err) {
    console.error('scheduled reports settings save failed:', err)
    return res.status(500).json({ error: 'Could not save the report settings.' })
  }
})

// A co-admin opts themself in or out (only their own students are in it).
router.put('/me', limiter, requireDb, requireAuth('school_staff'), feature, async (req, res) => {
  if (typeof req.body?.optIn !== 'boolean') return res.status(400).json({ error: 'optIn must be true or false.' })
  try {
    await query('UPDATE users SET scheduled_reports_opt_in = $1 WHERE id = $2', [req.body.optIn, req.auth.sub])
    return res.json({ optedIn: req.body.optIn })
  } catch (error) {
    console.error('scheduled reports opt-in failed:', error)
    return res.status(500).json({ error: 'Could not save your choice.' })
  }
})

// Send a sample to the signed-in adviser only.
router.post('/sample', sampleLimiter, requireDb, requireAuth('school', 'school_staff'), feature, async (req, res) => {
  try {
    const out = await sendSample(req.auth.sub)
    if (out.error) return res.status(400).json({ error: out.error })
    return res.json({ sent: true })
  } catch (error) {
    console.error('scheduled report sample failed:', error)
    return res.status(500).json({ error: 'Could not send the email. Please try again later.' })
  }
})

export default router
