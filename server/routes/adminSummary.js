import express from 'express'
import { query, hasDatabase } from '../db.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { sendEmail } from '../email.js'
import { weeklySummary, weeklySummaryEmail } from '../weeklySummary.js'
import { languageForEmail } from '../adminEmailLang.js'
import { runInactiveAccounts } from '../inactiveAccounts.js'
import { runLifecycleEmails } from '../lifecycleEmails.js'

const router = express.Router()
const requireDb = (req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))

// POST /api/admin/summary/internal/weekly { dryRun? } (x-cron-key), from
// .github/workflows/admin-weekly-summary.yml on Mondays (#1160): emails the
// main admin (ADMIN_EMAIL) the past week's numbers. The week is claimed in
// site_settings first, so a re-run sends nothing, and handed back if the
// send fails. Answers whether it sent, never the numbers: Actions logs are
// public.
const WEEK_KEY = 'admin_weekly_summary_week'
router.post('/internal/weekly', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const dryRun = req.body?.dryRun === true
  const to = String(process.env.ADMIN_EMAIL || '').trim()
  try {
    if (!to || to.toLowerCase().endsWith('@test.com')) return res.json({ ok: true, sent: 0, reason: 'no main admin email' })
    const summary = await weeklySummary()
    if (dryRun) return res.json({ ok: true, dryRun, sent: 0 })
    const { rows: [{ week }] } = await query(
      `SELECT to_char(date_trunc('week', now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS week`,
    )
    const claim = await query(
      `INSERT INTO site_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now() WHERE site_settings.value <> $2`,
      [WEEK_KEY, week],
    )
    if (!claim.rowCount) return res.json({ ok: true, sent: 0, reason: 'already sent this week' })
    const r = await sendEmail({ to, ...weeklySummaryEmail(summary, undefined, await languageForEmail(to)) }).catch((e) => { console.error('weekly summary email failed:', e.message); return null })
    if (!r?.sent) {
      await query('DELETE FROM site_settings WHERE key = $1 AND value = $2', [WEEK_KEY, week]).catch(() => {})
      return res.json({ ok: true, sent: 0, reason: 'email not sent' })
    }
    return res.json({ ok: true, sent: 1 })
  } catch (error) {
    console.error('weekly summary run failed:', error.message)
    return res.status(500).json({ error: 'Could not send the weekly summary.' })
  }
})

// POST /api/admin/summary/internal/inactive-accounts { dryRun? } (x-cron-key),
// daily from .github/workflows/inactive-accounts.yml (#1170): warns accounts
// unused for almost 18 months and marks inactive the ones warned twice.
// Answers counts only (the Actions log is public).
router.post('/internal/inactive-accounts', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  try {
    return res.json({ ok: true, ...(await runInactiveAccounts({ dryRun: req.body?.dryRun === true })) })
  } catch (error) {
    console.error('inactive accounts run failed:', error.message)
    return res.status(500).json({ error: 'Could not run the inactive accounts check.' })
  }
})

// POST /api/admin/summary/internal/lifecycle-emails { dryRun? } (x-cron-key),
// daily from .github/workflows/lifecycle-emails.yml (#1404): the unfinished
// sign-up reminder and the getting-started email for schools with no
// students. Answers counts only (the Actions log is public).
router.post('/internal/lifecycle-emails', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  try {
    return res.json({ ok: true, ...(await runLifecycleEmails({ dryRun: req.body?.dryRun === true })) })
  } catch (error) {
    console.error('lifecycle emails run failed:', error.message)
    return res.status(500).json({ error: 'Could not run the lifecycle emails.' })
  }
})

export default router
