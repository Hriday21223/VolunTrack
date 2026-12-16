import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { requireMainAdmin } from './adminTeam.js'
import { hasEmail, emailStatus, emailHealthSnapshot } from '../email.js'
import { stripeEnabled } from '../stripe.js'
import { readMaintenance } from '../maintenance.js'
import { LIVE_TEST_ACCOUNTS } from '../liveTestAccounts.js'
import { buildChecklist, checklistSummary, daysToLaunch, LAUNCH_DATE } from '../launchChecklist.js'

// Launch checklist (#1492), main admin only. Reads facts, never key values.
const router = express.Router()
const limiter = rateLimit({ windowMs: 60 * 1000, max: 20 })

const site = () => ((process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim()).replace(/\/$/, '')
async function fetchText(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'follow' })
    return r.ok ? await r.text() : null
  } catch { return null }
}
const chicagoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())

router.get('/', limiter, requireAuth('admin'), requireMainAdmin, async (_req, res) => {
  const safe = async (fn, fallback) => { try { return await fn() } catch { return fallback } }
  const db = hasDatabase()
  const [database, openIncidents, live, testAccounts, appReview, maintenance, sitemap, robots] = await Promise.all([
    db ? safe(async () => (await query('SELECT 1')).rowCount === 1, false) : false,
    db ? safe(async () => (await query('SELECT COUNT(*)::int AS n FROM incidents WHERE resolved_at IS NULL')).rows[0].n, 0) : 0,
    db ? safe(async () => (await query('SELECT ok, EXTRACT(EPOCH FROM now() - ran_at) / 3600 AS h FROM live_check_runs ORDER BY ran_at DESC LIMIT 1')).rows[0] || null, null) : null,
    db ? safe(async () => (await query('SELECT COUNT(*)::int AS n FROM users WHERE id = ANY($1)', [LIVE_TEST_ACCOUNTS.map((a) => a.id)])).rows[0].n, 0) : 0,
    db ? safe(async () => (await query("SELECT 1 FROM users WHERE lower(email) = 'appreview@test.com'")).rowCount > 0, false) : false,
    safe(readMaintenance, { on: false }),
    fetchText(`${site()}/sitemap.xml`),
    fetchText(`${site()}/robots.txt`),
  ])
  const health = emailHealthSnapshot()
  const items = buildChecklist({
    database,
    maintenanceOn: Boolean(maintenance?.on || process.env.MAINTENANCE_MODE === '1'),
    openIncidents,
    liveCheck: live ? { ok: live.ok, hoursAgo: Number(live.h) } : null,
    sitemapPages: sitemap ? (sitemap.match(/<loc>/g) || []).length : 0,
    robots: Boolean(robots && /user-agent/i.test(robots)),
    emailConfigured: hasEmail(),
    emailOk: health.ok,
    emailProvider: emailStatus().provider,
    brevoWebhook: Boolean(process.env.BREVO_WEBHOOK_SECRET),
    stripe: stripeEnabled(),
    turnstile: Boolean(process.env.TURNSTILE_SECRET_KEY),
    jwt: Boolean(process.env.JWT_SECRET),
    encryption: Boolean(process.env.APP_ENCRYPTION_KEY),
    transcript: Boolean(process.env.TRANSCRIPT_SIGNING_KEY),
    cron: Boolean(process.env.CRON_SECRET),
    testAccounts,
    testAccountsTotal: LIVE_TEST_ACCOUNTS.length,
    appReview,
  })
  res.set('Cache-Control', 'no-store')
  return res.json({ launchDate: LAUNCH_DATE, daysToLaunch: daysToLaunch(chicagoToday()), summary: checklistSummary(items), items, checkedAt: new Date().toISOString() })
})

export default router
