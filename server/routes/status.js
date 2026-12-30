import express from 'express'
import rateLimit from '../limiter.js'
import { createHmac, timingSafeEqual } from 'crypto'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { requireCronKey, cronLimiter } from '../cronAuth.js'
import { uid, generateToken } from '../ids.js'
import { sendEmail, emailFooterHtml, hasEmail, emailHealthSnapshot, refreshEmailHealth } from '../email.js'
import { languageForEmail } from '../adminEmailLang.js'
import { escapeHtml } from '../html.js'
import { et, emailLang, requestAppLang } from '../emailStrings.js'
import { hasIssueFiling, createIncidentIssue, closeIncidentIssue, parseIncidentMarker, parseFeedbackMarker } from '../github.js'
import authRouter from './auth.js'
import phoneApprovalRouter from './phoneApproval.js'
import schoolRouter from './school.js'
import embedRouter from './embed.js'
import walletRouter from './wallet.js'
import ogRouter from './og.js'
import organizationRouter from './organization.js'
import logsRouter from './logs.js'
import parentRouter from './parent.js'
import contactRouter from './contact.js'
import customerEmailsRouter from './customerEmails.js'
import reviewsRouter from './reviews.js'
import invoicesRouter from './invoices.js'
import couponsRouter from './coupons.js'
import settingsRouter from './settings.js'
import featuresRouter, { adminRouter as adminFeaturesRouter } from './features.js'
import engagementRouter from './engagement.js'
import eventExtrasRouter from './eventExtras.js'
import safetyRouter from './safety.js'
import waitlistRouter, { adminRouter as adminWaitlistRouter } from './waitlist.js'
import growthRouter from './growth.js'
import statsRouter from './stats.js'
import registrationCodesRouter from './registrationCodes.js'
import announcementsRouter from './announcements.js'
import schoolEventsRouter from './schoolEvents.js'
import emailSignupsRouter from './emailSignups.js'
import goalsRouter from './goals.js'
import reportsRouter from './reports.js'
import clientErrorsRouter from './clientErrors.js'
import siteInsightsRouter from './siteInsights.js'
import helpFeedbackRouter from './helpFeedback.js'
import geoRouter from './geo.js'
import notificationsRouter from './notifications.js'
import portfolioRouter from './portfolio.js'
import yearShareRouter from './yearShare.js'
import comebackRouter from './comeback.js'
import appNudgesRouter from './appNudges.js'
import progressRouter from './progress.js'
import adviserDigestRouter from './adviserDigest.js'
import yourWeekRouter from './yourWeek.js'
import widgetRouter from './widget.js'
import interestsRouter from './interests.js'
import handoverRouter from './handover.js'
import shiftsRouter from './shifts.js'
import taskPhotosRouter from './taskPhotos.js'
import extrasRouter from './extras.js'
import organizerProfileRouter from './organizerProfile.js'
import organizerExtrasRouter from './organizerExtras.js'
import weatherRouter from './weather.js'
import pushRouter from './push.js'
import rosterSyncRouter from './rosterSync.js'
import apiKeysRouter from './apiKeys.js'
import supervisorAccountRouter from './supervisorAccount.js'
import checkinHelpersRouter from './checkinHelpers.js'
import partnerVerificationRouter from './partnerVerification.js'
import webhooksRouter from './webhooks.js'
import apiV1Router from './apiV1.js'
import testAccountsRouter, { returnRouter as testReturnRouter } from './testAccounts.js'
import adminTeamRouter from './adminTeam.js'
import adminChatRouter from './adminChat.js'
import adminDeskRouter from './adminDesk.js'
import adminMeetingsRouter from './adminMeetings.js'
import adminTodayRouter from './adminToday.js'
import adminLaunchRouter from './adminLaunch.js'
import adminPayRouter from './adminPay.js'
import adminTasksRouter from './adminTasks.js'
import adminRosterRouter from './adminRoster.js'
import adminCustomersRouter from './adminCustomers.js'
import adminUsersRouter from './adminUsers.js'
import adminSummaryRouter from './adminSummary.js'
import adminApprovalsRouter from './adminApprovals.js'
import emailEventsRouter from './emailEvents.js'
import helpDeskRouter from './helpDesk.js'
import schoolChatRouter from './schoolChat.js'
import eventChatRouter from './eventChat.js'
import liveLocationRouter from './liveLocation.js'

function frontendUrl() {
  return process.env.FRONTEND_URL || 'http://localhost:5173'
}

// Notified when a real incident is detected/logged — falls back to
// EMAIL_USER (the sending mailbox) if ADMIN_EMAIL isn't set, so this never
// silently no-ops when SMTP is otherwise configured.
function notifyRecipient() {
  return process.env.ADMIN_EMAIL || process.env.EMAIL_USER || null
}

// Fires once per incident (on creation only, not on every health poll) —
// unlike the old system, which emailed on every visitor's browser quirk.
// Notifies both the admin and every visitor who opted in on /status.
// `published: false` (#940) emails only the admin, saying the incident is
// private until they make it public; subscribers hear when it's published.
async function notifyIncident({ service, detail, source, skipAdmin = false, published = true }) {
  const when = new Date().toLocaleString()
  const safeService = escapeHtml(service)
  const bodyHtml = `<p><strong>${safeService}</strong> was flagged ${source === 'admin' ? 'by an admin' : 'automatically'} at ${when}.</p>`
    + (detail ? `<p>${escapeHtml(detail)}</p>` : '')

  const admin = skipAdmin ? null : notifyRecipient()
  if (admin) {
    // The admin's copy is in their own language; subscribers get bodyHtml.
    languageForEmail(admin).then((lang) => {
      const adminHtml = `<p>${et(lang, source === 'admin' ? '{service} was flagged by an admin at {when}.' : '{service} was flagged automatically at {when}.', { service: `<strong>${safeService}</strong>`, when })}</p>`
        + (detail ? `<p>${escapeHtml(detail)}</p>` : '')
        + (published ? '' : `<p>${et(lang, '{label} only admins can see it. If people should know, make it public in {link}; that also emails the status subscribers.', { label: `<strong>${et(lang, 'It’s private:')}</strong>`, link: `<a href="${frontendUrl()}/admin/incidents">${et(lang, 'System → Incidents')}</a>` })}</p>`)
      return sendEmail({ to: admin, subject: et(lang, published ? 'VolunTrack incident: {service}' : 'VolunTrack incident (private): {service}', { service }), html: adminHtml + emailFooterHtml(lang) })
    }).catch(() => {})
  }

  if (!hasDatabase() || !published) return
  const detailHtml = detail ? `<p>${escapeHtml(detail)}</p>` : ''
  await notifySubscribers({
    service,
    bodyFor: (lang) => `<p>${source === 'admin'
      ? et(lang, '{service} was flagged by an admin at {when}.', { service: `<strong>${safeService}</strong>`, when })
      : et(lang, '{service} was flagged automatically at {when}.', { service: `<strong>${safeService}</strong>`, when })}</p>${detailHtml}`,
  })
}

// Each subscriber in the language they subscribed in (#1851).
async function notifySubscribers({ service, bodyFor }) {
  try {
    const { rows } = await query('SELECT email, token, language FROM status_subscribers WHERE confirmed = true')
    rows.forEach((sub) => {
      const lang = emailLang(sub.language)
      const unsubscribeUrl = `${frontendUrl()}/status?unsubscribe=${sub.token}`
      sendEmail({
        to: sub.email,
        subject: et(lang, 'VolunTrack incident: {service}', { service }),
        html: `${bodyFor(lang)}<p style="margin-top:16px;font-size:12px;color:#888"><a href="${unsubscribeUrl}">${et(lang, 'Unsubscribe from status updates')}</a></p>${emailFooterHtml(lang)}`,
      }).catch(() => {})
    })
  } catch (error) {
    console.error('notify subscribers failed:', error)
  }
}

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// /health and /incidents are polled on a timer by the public /status page, so
// they can't share the write endpoints' budget: at one poll a minute each,
// a single open tab spends 30 of the 60 requests in a 15-minute window, and a
// second tab (or anyone else behind the same NAT) starts collecting 429s —
// which the page used to render as "Backend API — unreachable", a false
// outage reported by the very server answering the request. This allows ~10
// simultaneous pollers per IP. Rate-limiting these two reads harder buys
// nothing anyway: both are cheap, the SMTP probe behind /health is throttled
// separately in server/email.js, and neither writes anything.
const pollLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// Auto-logs/resolves an incident for `service` as a side effect of the health
// check itself — this app has no background job runner, so "detect on the
// next request" is the simple, honest option rather than a fake cron.
async function syncAutoIncident(service, serviceOk, detail) {
  try {
    if (!serviceOk) {
      // The SELECT still short-circuits the common "incident already open"
      // case (and is the only guard if the unique index failed to create on
      // an older database), but it is no longer what makes this safe.
      const { rows } = await query(
        `SELECT id FROM incidents
          WHERE service = $1 AND status = 'detected' AND source = 'auto' LIMIT 1`,
        [service],
      )
      if (rows.length > 0) return

      // Let the database arbitrate the rest. /health is public and
      // unauthenticated, so several checks can run concurrently while the
      // database is degraded; a SELECT-then-INSERT would let each of them
      // see "no open incident" and open its own, double-sending the email.
      // idx_incidents_one_open_auto (server/db.js) makes at most one of them
      // insert a row, and only that one notifies.
      const incidentId = uid('inc')
      const { rowCount } = await query(
        `INSERT INTO incidents (id, service, detail, status, source, published)
         VALUES ($1, $2, $3, 'detected', 'auto', false)
         ON CONFLICT DO NOTHING`,
        [incidentId, service, detail],
      )
      if (rowCount > 0) {
        await notifyIncident({ service, detail, source: 'auto', published: false })
        // The Email incident is raised precisely when email is broken, so the
        // notification above cannot arrive — the issue is the channel that
        // still works. Fire-and-forget; see fileIncidentIssue.
        fileIncidentIssue({ incidentId, service, detail })
      }
    } else {
      // Resolves every open auto incident for the service, not just the first
      // — any duplicates predating the unique index get cleared out too.
      // RETURNING hands back the issues to close without a second read.
      const { rows } = await query(
        `UPDATE incidents SET status = 'resolved', resolved_at = now()
          WHERE service = $1 AND status = 'detected' AND source = 'auto'
          RETURNING issue_url`,
        [service],
      )
      // Closing the issue is the other half of filing it. Fire-and-forget for
      // the same reason as filing, and closeIncidentIssue ignores any URL that
      // isn't an issue on our own repo.
      for (const row of rows) {
        if (row.issue_url) {
          closeIncidentIssue(row.issue_url, `${service} is healthy again — closing automatically.`)
            .catch(() => {})
        }
      }
    }
  } catch (error) {
    console.error(`syncAutoIncident(${service}) failed:`, error)
  }
}

// Files a GitHub issue for an auto-detected incident and records the link.
// Deliberately not awaited: /health is polled on a timer by the public /status
// page, and a GitHub round trip has no business sitting inside that response.
// The incident row is already written; the link is backfilled when the call
// returns. No-op without GITHUB_ISSUE_TOKEN/GITHUB_ISSUE_REPO.
function fileIncidentIssue({ incidentId, service, detail }) {
  if (!hasIssueFiling()) return
  createIncidentIssue({ service, detail, incidentId })
    .then(async (issueUrl) => {
      if (!issueUrl) return
      // COALESCE: the webhook for this very issue can land before this UPDATE
      // and record the URL already — first writer wins, either way it's the same URL.
      const { rows } = await query(
        'UPDATE incidents SET issue_url = COALESCE(issue_url, $2) WHERE id = $1 RETURNING status',
        [incidentId, issueUrl],
      )
      // The service can recover while the issue is still being filed, and the
      // resolve path can only close issues it can already see a URL for — so
      // close it here rather than leave an issue open for a passing check.
      if (rows[0]?.status === 'resolved') {
        await closeIncidentIssue(issueUrl, `${service} recovered while this issue was being filed.`)
      }
    })
    .catch((error) => console.error('file incident issue failed:', error))
}

// One failed SMTP handshake is usually a blip, and an incident emails every
// subscriber — so require this many probes in a row (probes are at least
// EMAIL_CHECK_INTERVAL_MS apart) before opening one. The notification itself
// goes out over the same SMTP that just failed, so it may well not arrive;
// the incident still shows on /status and in the Admin Incidents tab.
const EMAIL_FAILURES_BEFORE_INCIDENT = 2

// Not awaited by /health: an SMTP handshake can take seconds, and the probe is
// throttled in server/email.js, so most calls just report the last result.
function checkEmailInBackground() {
  const probe = refreshEmailHealth()
  if (!probe || !hasDatabase()) return
  probe.then((health) => {
    if (health.ok) return syncAutoIncident('Email', true)
    if (health.consecutiveFailures < EMAIL_FAILURES_BEFORE_INCIDENT) return
    const code = health.errorCode ? ` (${health.errorCode})` : ''
    return syncAutoIncident('Email', false, `Email (SMTP) connection check failed${code}.`)
  }).catch((error) => console.error('email health check failed:', error))
}

// Public: the cheapest possible "you are still receiving traffic" endpoint,
// pinged on a timer by server/keepAwake.js to stop Render's free tier spinning
// the service down. It deliberately does NOT touch the database: /health opens
// a Database incident on a single failed `SELECT 1` (no failure threshold) and
// every new incident emails the admin and all confirmed status subscribers, so
// polling /health on a timer would turn one transient Neon blip into a
// broadcast. Keeping the service awake and adding real periodic health
// monitoring are separate changes; this is only the first.
router.get('/ping', pollLimiter, (_req, res) => {
  res.status(204).end()
})

// Public: /status polls this to render real backend/DB health instead of
// per-browser feature checks.
router.get('/health', pollLimiter, async (_req, res) => {
  const emailConfigured = hasEmail()
  if (emailConfigured) checkEmailInBackground()
  let databaseOk = false

  if (hasDatabase()) {
    try {
      await query('SELECT 1')
      databaseOk = true
    } catch (error) {
      console.error('health check: database query failed:', error)
      databaseOk = false
    }
    await syncAutoIncident('Database', databaseOk, 'Database health check failed.')
  }

  const ok = (!hasDatabase() || databaseOk)
  res.json({
    ok,
    checks: {
      database: { ok: hasDatabase() ? databaseOk : null },
      // ok reflects the last real SMTP probe; until the first one finishes it
      // falls back to "configured", which is all this field used to mean.
      email: { configured: emailConfigured, ok: emailConfigured && emailHealthSnapshot().ok !== false },
    },
    timestamp: new Date().toISOString(),
  })
})

// Every router mounted under /api/* in server.js, paired with its mount
// prefix — kept in sync with server.js by hand since Express doesn't expose
// a mount's literal prefix string at runtime, only a compiled regexp.
const MOUNTED_ROUTERS = [
  ['auth', '/api/auth/phone-approval', phoneApprovalRouter],
  ['auth', '/api/auth', authRouter],
  ['admin', '/api/admin/test-accounts', testAccountsRouter],
  ['admin', '/api/test-return', testReturnRouter],
  ['admin', '/api/admin/team', adminTeamRouter],
  ['admin', '/api/admin/chat', adminChatRouter],
  ['admin', '/api/admin/desk', adminDeskRouter],
  ['admin', '/api/admin/meetings', adminMeetingsRouter],
  ['admin', '/api/admin/today', adminTodayRouter],
  ['admin', '/api/admin/launch', adminLaunchRouter],
  ['admin', '/api/admin/pay', adminPayRouter],
  ['admin', '/api/admin/tasks', adminTasksRouter],
  ['admin', '/api/admin/roster', adminRosterRouter],
  ['admin', '/api/admin/customers', adminCustomersRouter],
  ['admin', '/api/admin/users', adminUsersRouter],
  ['admin', '/api/admin/summary', adminSummaryRouter],
  ['admin', '/api/admin/approvals', adminApprovalsRouter],
  ['email-events', '/api/email-events', emailEventsRouter],
  ['admin', '/api/help-desk', helpDeskRouter],
  ['school', '/api/school-chat', schoolChatRouter],
  ['events', '/api/event-chat', eventChatRouter],
  ['events', '/api/live-location', liveLocationRouter],
  ['school', '/api/school', schoolRouter],
  ['embed', '/api/embed', embedRouter],
  ['wallet', '/api/wallet', walletRouter],
  ['og', '/api/og', ogRouter],
  ['organization', '/api/organization', organizationRouter],
  ['logs', '/api/logs', logsRouter],
  ['parent', '/api/parent', parentRouter],
  ['contact', '/api/contact', contactRouter],
  ['customer-emails', '/api/customer-emails', customerEmailsRouter],
  ['reviews', '/api/reviews', reviewsRouter],
  ['invoices', '/api/invoices', invoicesRouter],
  ['coupons', '/api/coupons', couponsRouter],
  ['settings', '/api/settings', settingsRouter],
  ['features', '/api/features', featuresRouter],
  ['admin', '/api/admin/features', adminFeaturesRouter],
  ['engagement', '/api/engagement', engagementRouter],
  ['events', '/api/event-extras', eventExtrasRouter],
  ['school', '/api/safety', safetyRouter],
  ['waitlist', '/api/waitlist', waitlistRouter],
  ['admin', '/api/admin/waitlist', adminWaitlistRouter],
  ['growth', '/api/growth', growthRouter],
  ['stats', '/api/stats', statsRouter],
  ['registration-codes', '/api/registration-codes', registrationCodesRouter],
  ['announcements', '/api/announcements', announcementsRouter],
  ['events', '/api/events', schoolEventsRouter],
  ['events', '/api/email-signups', emailSignupsRouter],
  ['goals', '/api/goals', goalsRouter],
  ['reports', '/api/reports', reportsRouter],
  ['client-errors', '/api/client-errors', clientErrorsRouter],
  ['site-insights', '/api/insights', siteInsightsRouter],
  ['help-feedback', '/api/help-feedback', helpFeedbackRouter],
  ['geo', '/api/geo', geoRouter],
  ['notifications', '/api/notifications', notificationsRouter],
  ['portfolio', '/api/portfolio', portfolioRouter],
  ['year-share', '/api/year-share', yearShareRouter],
  ['comeback', '/api/comeback', comebackRouter],
  ['nudges', '/api/nudges', appNudgesRouter],
  ['progress', '/api/progress', progressRouter],
  ['adviser-digest', '/api/adviser-digest', adviserDigestRouter],
  ['your-week', '/api/your-week', yourWeekRouter],
  ['widget', '/api/widget', widgetRouter],
  ['interests', '/api/interests', interestsRouter],
  ['handover', '/api/handover', handoverRouter],
  ['shifts', '/api/shifts', shiftsRouter],
  ['task-photos', '/api/task-photos', taskPhotosRouter],
  ['extras', '/api/extras', extrasRouter],
  ['organizer-profiles', '/api/school/organizers', organizerProfileRouter],
  ['organizer-extras', '/api/organizer-extras', organizerExtrasRouter],
  ['weather', '/api/weather', weatherRouter],
  ['push', '/api/push', pushRouter],
  ['roster-sync', '/api/roster-sync', rosterSyncRouter],
  ['api-keys', '/api/api-keys', apiKeysRouter],
  ['supervisor-account', '/api/supervisor-account', supervisorAccountRouter],
  ['events', '/api/checkin-helpers', checkinHelpersRouter],
  ['partner-verification', '/api/partner-verification', partnerVerificationRouter],
  ['webhooks', '/api/webhooks', webhooksRouter],
  ['api-v1', '/api/v1', apiV1Router],
  ['status', '/api/status', router],
]

// A handful of routes are registered directly on `app` in server.js rather
// than through a sub-router (webhooks needing a raw body ahead of
// express.json, and a few legacy endpoints) — listed by hand since they
// aren't reachable from a router's own .stack.
const APP_LEVEL_ROUTES = [
  ['app', 'POST', '/api/contact/inbound'],
  ['app', 'GET', '/api/recovery-status'],
  ['app', 'POST', '/api/auth/reset-password'],
  ['app', 'POST', '/api/send-reset-email'],
  ['app', 'GET', '/api/dev-recovery-code'],
  ['app', 'POST', '/api/notify-supervisor'],
  ['app', 'GET', '/api/verify-hours/:token'],
  ['app', 'POST', '/api/verify-hours/:token/:action'],
  ['app', 'POST', '/api/status/github-webhook'],
]

// Admin-only: every backend route, read live off the actual mounted
// Express routers rather than a hand-copied list, so it can't silently
// drift out of date as routes are added or removed.
router.get('/routes', limiter, requireDb, requireAuth('admin'), (_req, res) => {
  const routes = []
  const seen = new Set()

  for (const [group, prefix, mountedRouter] of MOUNTED_ROUTERS) {
    for (const layer of mountedRouter.stack) {
      // A path list is a guard in front of real routes (school.js's
      // closed-out check), not an endpoint of its own (#1358).
      if (!layer.route || Array.isArray(layer.route.path)) continue
      const methods = Object.keys(layer.route.methods)
        .filter((m) => layer.route.methods[m])
        .map((m) => m.toUpperCase())
      const path = prefix + (layer.route.path === '/' ? '' : layer.route.path)
      for (const method of methods) {
        // The same method and path twice is a guard plus its route (#1358):
        // list it once.
        if (seen.has(`${method} ${path}`)) continue
        seen.add(`${method} ${path}`)
        routes.push({ group, method, path })
      }
    }
  }

  for (const [group, method, path] of APP_LEVEL_ROUTES) {
    routes.push({ group, method, path })
  }

  routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method))
  res.json({ count: routes.length, routes })
})

// ---------------------------------------------------------------------------
// Live-site test robot (#315)
// ---------------------------------------------------------------------------
// scripts/live-check.mjs runs from GitHub Actions every few hours, tests the
// live site in a headless browser, and posts its results here. Unlike the
// incidents above these stay admin-only: a check's detail names internals
// (a blocked script, a failing route) that don't belong on the public page.

// A check must fail this many runs in a row before the admin is emailed, so
// one flaky page load doesn't send mail. Recovery is announced on the first
// passing run after an alert.
const LIVE_CHECK_FAILURES_BEFORE_ALERT = 2
const LIVE_CHECK_RUNS_KEPT = 200

function cleanLiveResults(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 100) return null
  const results = []
  for (const r of input) {
    const name = String(r?.name || '').trim().slice(0, 80)
    if (!name || typeof r.ok !== 'boolean') return null
    results.push({ name, ok: r.ok, detail: r.detail ? String(r.detail).slice(0, 500) : null })
  }
  return results
}

// For each check, how many of the newest runs (this one included) it failed
// in a row. `runs` is newest first.
function failureStreaks(runs) {
  const streaks = new Map()
  const names = new Set(runs.flatMap((run) => run.results.map((r) => r.name)))
  for (const name of names) {
    let streak = 0
    for (const run of runs) {
      const r = run.results.find((x) => x.name === name)
      if (!r || r.ok) break
      streak += 1
    }
    streaks.set(name, streak)
  }
  return streaks
}

async function alertLiveChecks({ broken, fixed, runUrl, summary, kind = 'site' }) {
  const admin = notifyRecipient()
  if (!admin || (broken.length === 0 && fixed.length === 0)) return
  const list = (items) => `<ul>${items.map((r) => `<li><strong>${escapeHtml(r.name)}</strong>${r.detail ? ` — ${escapeHtml(r.detail)}` : ''}</li>`).join('')}</ul>`
  // In the main admin's own language (users.language, English if unset).
  const lang = await languageForEmail(admin)
  const what = et(lang, kind === 'app' ? 'app check' : 'live check')
  const subject = broken.length > 0
    ? et(lang, 'VolunTrack {what} failing: {names}', { what, names: broken.map((r) => r.name).join(', ') })
    : et(lang, 'VolunTrack {what} fixed: {names}', { what, names: fixed.map((r) => r.name).join(', ') })
  const html = (broken.length > 0
    ? `<p>${et(lang, kind === 'app'
      ? (broken.length === 1 ? 'The phone-app test robot found a check failing {n} runs in a row:' : 'The phone-app test robot found checks failing {n} runs in a row:')
      : (broken.length === 1 ? 'The live-site test robot found a check failing {n} runs in a row:' : 'The live-site test robot found checks failing {n} runs in a row:'), { n: LIVE_CHECK_FAILURES_BEFORE_ALERT })}</p>${list(broken)}`
      + (summary ? `<p>${et(lang, '{what} (written by AI — check before acting):', { what: `<strong>${et(lang, 'What probably happened')}</strong>` })}<br>${escapeHtml(summary)}</p>` : '')
    : '')
    + (fixed.length > 0 ? `<p>${et(lang, 'Passing again:')}</p>${list(fixed)}` : '')
    + `<p><a href="${frontendUrl()}/admin/incidents">${et(lang, 'Open System → Incidents')}</a>${runUrl ? ` · <a href="${escapeHtml(runUrl)}">${et(lang, 'GitHub run')}</a>` : ''}</p>${emailFooterHtml(lang)}`
  await sendEmail({ to: admin, subject, html })
}

// What a failing live check means to a visitor (#324). Each maps to a public
// service on /status with one plain sentence — the technical detail stays in
// Admin → Live checks. null keeps a check admin-only: security headers aren't
// an outage anyone notices, the /health SMTP probe already opens "Email", and
// TEST checks are drills. Names differ from the /health incidents ("Database",
// "Email") so the robot never resolves an incident it didn't open.
const PUBLIC_LIVE_SERVICES = {
  'Backend API': 'The VolunTrack server is not responding as it should. Some actions may fail.',
  'Sign-in': 'Signing in may not be working.',
  'Website pages': 'Some public pages are not loading correctly.',
  'App pages': 'Some pages inside the app are not loading correctly after signing in.',
  'Maps & forms': 'The map on Log Hours or embedded forms may not be working.',
  'Phone apps': 'The VolunTrack iPhone or Android app may not be working as it should.',
}

function publicServiceFor(checkName) {
  if (checkName.startsWith('TEST')) return null
  if (checkName === 'Backend health' || checkName === 'API routes respond') return 'Backend API'
  if (checkName === 'Sign-in CAPTCHA' || checkName === 'Robot sign-in') return 'Sign-in'
  if (checkName.startsWith('Page ')) return 'Website pages'
  if (checkName.startsWith('Signed in ')) return 'App pages'
  if (checkName === 'Map & Google Form allowed' || checkName === 'Log Hours place search & map') return 'Maps & forms'
  // The apps' server checks and the phone-app robot (#1581).
  if (checkName.startsWith('App ')) return 'Phone apps'
  return null
}

// Opens a public incident for each service with a check that just reached the
// alert threshold, and resolves the robot's open incidents for services whose
// checks all passed this run. New ones are private until an admin makes them
// public (#940), which is when subscribers hear about them.
async function syncLiveCheckIncidents({ results, broken }) {
  const services = new Map()
  for (const r of results) {
    const service = publicServiceFor(r.name)
    if (!service) continue
    if (!services.has(service)) services.set(service, { allOk: true, newlyBroken: false })
    const entry = services.get(service)
    if (!r.ok) entry.allOk = false
    if (broken.some((b) => b.name === r.name)) entry.newlyBroken = true
  }
  for (const [service, { allOk, newlyBroken }] of services) {
    const detail = `${PUBLIC_LIVE_SERVICES[service]} Automated monitoring found the problem and we're looking into it.`
    if (newlyBroken) {
      // idx_incidents_one_open_auto keeps this to one open incident per service.
      const { rowCount } = await query(
        `INSERT INTO incidents (id, service, detail, status, source, published) VALUES ($1, $2, $3, 'detected', 'auto', false)
         ON CONFLICT DO NOTHING`,
        [uid('inc'), service, detail],
      )
      // Private until an admin publishes it (#940), so the admin gets this
      // email too, beside the live-check alert, to decide.
      if (rowCount > 0) await notifyIncident({ service, detail, source: 'auto', published: false })
    } else if (allOk) {
      await query(
        `UPDATE incidents SET status = 'resolved', resolved_at = now()
          WHERE service = $1 AND status = 'detected' AND source = 'auto'`,
        [service],
      )
    }
  }
}

router.post('/live-checks', cronLimiter(), requireCronKey, requireDb, async (req, res) => {
  const results = cleanLiveResults(req.body?.results)
  if (!results) return res.status(400).json({ error: 'results must be a list of { name, ok, detail }.' })
  const runUrl = /^https:\/\/github\.com\//.test(String(req.body?.runUrl || '')) ? String(req.body.runUrl).slice(0, 300) : null
  const ok = results.every((r) => r.ok)
  // Only a failing run gets one (see scripts/live-check.mjs).
  const summary = !ok && req.body?.summary ? String(req.body.summary).trim().slice(0, 1500) || null : null
  const kind = req.body?.kind === 'app' ? 'app' : 'site'

  try {
    await query(
      'INSERT INTO live_check_runs (id, ok, results, run_url, summary, kind) VALUES ($1, $2, $3, $4, $5, $6)',
      [uid('lcr'), ok, JSON.stringify(results), runUrl, summary, kind],
    )
    // This run plus enough history to tell a new streak from an old one,
    // from the same robot only (#1581).
    const { rows } = await query(
      `SELECT results FROM live_check_runs WHERE kind = $1 ORDER BY ran_at DESC LIMIT ${LIVE_CHECK_FAILURES_BEFORE_ALERT + 1}`,
      [kind],
    )
    const now = failureStreaks(rows)
    const before = failureStreaks(rows.slice(1))
    // Alert exactly when a streak reaches the threshold; announce a fix when
    // a check that had reached it passes.
    const broken = results.filter((r) => !r.ok && now.get(r.name) === LIVE_CHECK_FAILURES_BEFORE_ALERT)
    const fixed = results.filter((r) => r.ok && (before.get(r.name) || 0) >= LIVE_CHECK_FAILURES_BEFORE_ALERT)
    await alertLiveChecks({ broken, fixed, runUrl, summary, kind })
    await syncLiveCheckIncidents({ results, broken })
      .catch((error) => console.error('live check incidents failed:', error))

    await query(
      `DELETE FROM live_check_runs WHERE kind = $1 AND id NOT IN (SELECT id FROM live_check_runs WHERE kind = $1 ORDER BY ran_at DESC LIMIT ${LIVE_CHECK_RUNS_KEPT})`,
      [kind],
    ).catch((e) => console.error('live check prune failed:', e.message))

    return res.json({ ok, alerted: broken.map((r) => r.name), fixed: fixed.map((r) => r.name) })
  } catch (error) {
    console.error('record live checks failed:', error)
    return res.status(500).json({ error: 'Could not record the live checks.' })
  }
})

// Admin-only: the newest runs, for the "Live checks" card in Admin → Incidents.
router.get('/live-checks', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const kind = req.query.kind === 'app' ? 'app' : 'site'
  try {
    const { rows } = await query('SELECT ran_at, ok, results, run_url, summary FROM live_check_runs WHERE kind = $1 ORDER BY ran_at DESC LIMIT 20', [kind])
    return res.json(rows.map((r) => ({ ranAt: r.ran_at, ok: r.ok, results: r.results, runUrl: r.run_url, summary: r.summary })))
  } catch (error) {
    console.error('list live checks failed:', error)
    return res.status(500).json({ error: 'Could not load the live checks.' })
  }
})

// Public: real, shared incident history (not per-browser localStorage).
// ?all=1 from an admin also lists private incidents (#940), with `published`;
// everyone else, the /status page included, sees only public ones.
router.get('/incidents', pollLimiter, requireDb, async (req, res) => {
  const all = req.query.all === '1' && req.auth?.role === 'admin'
  try {
    const { rows } = await query(
      `SELECT * FROM incidents ${all ? '' : 'WHERE published'} ORDER BY detected_at DESC LIMIT ${all ? 100 : 50}`,
    )
    return res.json(rows.map((r) => ({
      id: r.id,
      service: r.service,
      // Issue bodies are never served. Nothing writes them any more, but rows
      // created before the label gate hold up to 1000 characters of one — and
      // this endpoint is public and unauthenticated, so suppressing them here
      // unpublishes the backlog without touching the table. Titles and the
      // issue link still come through, which is what a status reader needs.
      // 'auto' and 'admin' details are written to be read on /status, so they
      // are unaffected.
      detail: r.source === 'github' ? null : r.detail,
      status: r.status,
      source: r.source,
      detectedAt: r.detected_at,
      resolvedAt: r.resolved_at,
      issueUrl: r.issue_url,
      ...(all ? { published: r.published } : {}),
    })))
  } catch (error) {
    console.error('list incidents failed:', error)
    return res.status(500).json({ error: 'Could not fetch incidents.' })
  }
})

// Admin-only: manually log a real incident (e.g. planned maintenance,
// a third-party outage) that isn't caught by the automated DB check.
router.post('/incidents', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const service = String(req.body.service || '').trim()
  const detail = String(req.body.detail || '').trim()
  const issueUrl = String(req.body.issueUrl || '').trim()
  const published = req.body.published !== false

  if (!service || service.length > 200) return res.status(400).json({ error: 'Invalid service.' })
  if (detail.length > 1000) return res.status(400).json({ error: 'Invalid detail.' })
  if (issueUrl && (issueUrl.length > 500 || !/^https:\/\/github\.com\//.test(issueUrl))) {
    return res.status(400).json({ error: 'Issue link must be an https://github.com/... URL.' })
  }

  try {
    const id = uid('inc')
    await query(
      `INSERT INTO incidents (id, service, detail, status, source, issue_url, published, subscribers_notified_at)
       VALUES ($1, $2, $3, 'detected', 'admin', $4, $5, ${published ? 'now()' : 'NULL'})`,
      [id, service, detail || null, issueUrl || null, published],
    )
    await notifyIncident({ service, detail, source: 'admin', published })
    return res.status(201).json({ id })
  } catch (error) {
    console.error('create incident failed:', error)
    return res.status(500).json({ error: 'Could not create incident.' })
  }
})

// Admin-only: resolve or reopen an incident.
router.patch('/incidents/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { id } = req.params
  const status = String(req.body.status || '')
  if (status !== 'resolved' && status !== 'detected') {
    return res.status(400).json({ error: 'Invalid status.' })
  }

  try {
    const { rowCount } = status === 'resolved'
      ? await query(`UPDATE incidents SET status = $1, resolved_at = now() WHERE id = $2`, [status, id])
      : await query(`UPDATE incidents SET status = $1, resolved_at = NULL WHERE id = $2`, [status, id])
    if (rowCount === 0) return res.status(404).json({ error: 'Incident not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('update incident failed:', error)
    return res.status(500).json({ error: 'Could not update incident.' })
  }
})

// Admin-only (#940): make an incident public (shown on /status) or private
// again. Subscribers are emailed the first time an open incident goes public,
// claimed by subscribers_notified_at so flipping it back and forth sends once.
router.patch('/incidents/:id/visibility', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  if (typeof req.body?.published !== 'boolean') return res.status(400).json({ error: 'Say whether it should be public.' })
  const published = req.body.published
  try {
    const { rows } = await query(
      'UPDATE incidents SET published = $1 WHERE id = $2 RETURNING service, detail, source, status, subscribers_notified_at',
      [published, req.params.id],
    )
    if (!rows.length) return res.status(404).json({ error: 'Incident not found.' })
    const inc = rows[0]
    if (published && inc.status === 'detected' && !inc.subscribers_notified_at) {
      const { rowCount } = await query(
        'UPDATE incidents SET subscribers_notified_at = now() WHERE id = $1 AND subscribers_notified_at IS NULL',
        [req.params.id],
      )
      if (rowCount) {
        const detailHtml = inc.source !== 'github' && inc.detail ? `<p>${escapeHtml(inc.detail)}</p>` : ''
        notifySubscribers({
          service: inc.service,
          bodyFor: (lang) => `<p>${et(lang, '{service} is having problems, and we’re looking into it.', { service: `<strong>${escapeHtml(inc.service)}</strong>` })}</p>${detailHtml}`,
        }).catch(() => {})
      }
    }
    return res.json({ ok: true, published })
  } catch (error) {
    console.error('incident visibility failed:', error)
    return res.status(500).json({ error: 'Could not change the incident.' })
  }
})

// Admin-only: delete an incident outright. Resolving is not enough to unpublish
// one — GET /incidents serves the 50 most recent rows whatever their status — so
// this exists to purge entries that should never have been public.
// Bulk unpublish of the resolved history — the Admin "Delete all" button.
// Scoped to resolved rows by an explicit query param rather than defaulting
// to it, so a bare DELETE /incidents can never be read as "delete everything"
// and an open incident can't be swept off /status while it's still happening.
router.delete('/incidents', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  if (req.query.status !== 'resolved') {
    return res.status(400).json({ error: 'Only resolved incidents can be deleted in bulk.' })
  }
  try {
    const { rowCount } = await query("DELETE FROM incidents WHERE status = 'resolved'")
    return res.json({ ok: true, deleted: rowCount })
  } catch (error) {
    console.error('delete resolved incidents failed:', error)
    return res.status(500).json({ error: 'Could not delete resolved incidents.' })
  }
})

router.delete('/incidents/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM incidents WHERE id = $1', [req.params.id])
    if (rowCount === 0) return res.status(404).json({ error: 'Incident not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('delete incident failed:', error)
    return res.status(500).json({ error: 'Could not delete incident.' })
  }
})

// Public: opt in to incident emails. Double opt-in — the row starts
// unconfirmed and a confirmation link is emailed, so this endpoint can't be
// used to spam-subscribe someone else's address.
router.post('/subscribe', limiter, requireDb, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase()
  if (!email || !email.includes('@') || email.length > 254) {
    return res.status(400).json({ error: 'Invalid email.' })
  }

  try {
    const { rows } = await query('SELECT id, token, confirmed FROM status_subscribers WHERE email = $1', [email])
    let token = rows[0]?.token
    const lang = requestAppLang(req) // kept, so their updates come in it (#1851)

    if (rows.length === 0) {
      token = generateToken()
      await query(
        'INSERT INTO status_subscribers (id, email, token, confirmed, language) VALUES ($1, $2, $3, false, $4)',
        [uid('sub'), email, token, lang],
      )
    } else if (!rows[0].confirmed) {
      await query('UPDATE status_subscribers SET language = $2 WHERE id = $1', [rows[0].id, lang])
    } else if (rows[0].confirmed) {
      // Already subscribed — no-op, and don't re-send an email.
      return res.json({ ok: true, alreadySubscribed: true })
    }

    const confirmUrl = `${frontendUrl()}/status?confirm=${token}`
    await sendEmail({
      to: email,
      subject: et(lang, 'Confirm your VolunTrack status subscription'),
      html: `<p>${et(lang, 'Click below to confirm you want email updates when VolunTrack has an incident.')}</p>`
        + `<p><a href="${confirmUrl}">${et(lang, 'Confirm subscription')}</a></p>`
        + `<p style="font-size:12px;color:#888">${et(lang, 'If you didn’t request this, you can ignore this email.')}</p>`
        + emailFooterHtml(lang),
    })
    return res.json({ ok: true })
  } catch (error) {
    console.error('subscribe failed:', error)
    return res.status(500).json({ error: 'Could not subscribe.' })
  }
})

// POST, not GET: both links below are emailed, and link-prescanning mail
// gateways (Outlook Safe Links and friends) fetch every URL they find. The
// emailed link points at the SPA (/status?confirm=…), which only renders a
// button — the state change lives here, behind a POST the scanner won't make.
// Same two-step shape as the parent digest unsubscribe in parent.js.
router.post('/subscribe/confirm/:token', limiter, requireDb, async (req, res) => {
  try {
    const { rowCount } = await query(
      'UPDATE status_subscribers SET confirmed = true WHERE token = $1',
      [req.params.token],
    )
    if (rowCount === 0) return res.status(404).json({ error: 'Invalid or expired confirmation link.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('confirm subscription failed:', error)
    return res.status(500).json({ error: 'Could not confirm subscription.' })
  }
})

router.post('/subscribe/unsubscribe/:token', limiter, requireDb, async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM status_subscribers WHERE token = $1', [req.params.token])
    if (rowCount === 0) return res.status(404).json({ error: 'Invalid or expired unsubscribe link.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('unsubscribe failed:', error)
    return res.status(500).json({ error: 'Could not unsubscribe.' })
  }
})

// Only a labelled issue becomes an incident. Without this gate every issue
// opened in the repo — feature work, design discussion — was published on the
// public /status page as though it were an outage, body text and all.
// `outage` is what keep-warm.yml applies; `incident` is for labelling by hand.
const INCIDENT_LABELS = new Set(['outage', 'incident'])

function hasIncidentLabel(issue) {
  return Array.isArray(issue.labels)
    && issue.labels.some((l) => INCIDENT_LABELS.has(String(l?.name || '').trim().toLowerCase()))
}

// Real sync with GitHub Issues: opening a labelled issue creates an incident,
// closing it resolves that incident, reopening it reopens that incident.
// Disabled until GITHUB_WEBHOOK_SECRET is set (the webhook is registered
// on the repo separately, pointed at this endpoint).
//
// NOT mounted on this router: it needs the raw request body for HMAC
// signature verification, so it's registered directly on the app in
// server.js, ahead of the global express.json() parser — same pattern as
// the Resend inbound webhook in server/routes/contact.js.
export async function handleGithubWebhook(req, res) {
  if (!hasDatabase()) return res.status(200).send('OK')

  const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET
  if (!webhookSecret) {
    console.log('[dev] GitHub webhook hit but GITHUB_WEBHOOK_SECRET not set — ignoring.')
    return res.status(200).send('OK')
  }

  const signature = req.headers['x-hub-signature-256']
  if (typeof signature !== 'string' || !signature.startsWith('sha256=')) {
    return res.status(401).send('Missing signature')
  }
  const expected = `sha256=${createHmac('sha256', webhookSecret).update(req.body).digest('hex')}`
  const sigBuf = Buffer.from(signature)
  const expectedBuf = Buffer.from(expected)
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return res.status(401).send('Invalid signature')
  }

  if (req.headers['x-github-event'] !== 'issues') return res.status(200).send('OK')

  let payload
  try {
    payload = JSON.parse(req.body.toString())
  } catch {
    return res.status(400).send('Bad payload')
  }

  const { action, issue } = payload || {}
  if (!issue?.html_url) return res.status(200).send('OK')

  try {
    // A bug report or feature request we filed (#1065): closing the issue marks
    // it fixed on /status, reopening it marks it open again. Matched by its
    // marker or its URL, and never treated as an incident.
    const feedbackId = parseFeedbackMarker(issue.body)
    const { rows: feedbackRows } = await query(
      'SELECT id FROM feedback_items WHERE id = $1 OR issue_url = $2 LIMIT 1',
      [feedbackId, issue.html_url],
    )
    if (feedbackRows.length > 0) {
      const id = feedbackRows[0].id
      if (action === 'closed') {
        await query(
          `UPDATE feedback_items SET status = 'fixed', fixed_at = now(), issue_url = COALESCE(issue_url, $2) WHERE id = $1 AND status = 'approved'`,
          [id, issue.html_url],
        )
      } else if (action === 'reopened') {
        await query(`UPDATE feedback_items SET status = 'approved', fixed_at = NULL WHERE id = $1 AND status = 'fixed'`, [id])
      } else if (action === 'opened') {
        await query('UPDATE feedback_items SET issue_url = COALESCE(issue_url, $2) WHERE id = $1', [id, issue.html_url])
      }
      return res.status(200).send('OK')
    }

    // An issue we filed ourselves carries the id of the incident that filed it.
    // Checked before the action split, because this delivery routinely beats the
    // POST that created the issue back to us: on `opened` the URL alone would
    // look like a brand new incident and duplicate the row, and a `closed` whose
    // URL never reached the row would resolve nothing at all, leaving the
    // incident open forever. Matching on the id makes every ordering equivalent.
    const markedId = parseIncidentMarker(issue.body)
    if (markedId) {
      if (action === 'opened' || action === 'labeled') {
        const { rowCount } = await query(
          'UPDATE incidents SET issue_url = COALESCE(issue_url, $2) WHERE id = $1',
          [markedId, issue.html_url],
        )
        if (rowCount > 0) return res.status(200).send('OK')
      } else if (action === 'closed') {
        const { rowCount } = await query(
          `UPDATE incidents SET status = 'resolved', resolved_at = now(), issue_url = COALESCE(issue_url, $2)
            WHERE id = $1 AND status = 'detected'`,
          [markedId, issue.html_url],
        )
        if (rowCount > 0) return res.status(200).send('OK')
      } else if (action === 'reopened') {
        const { rowCount } = await query(
          `UPDATE incidents SET status = 'detected', resolved_at = NULL WHERE id = $1 AND status = 'resolved'`,
          [markedId],
        )
        if (rowCount > 0) return res.status(200).send('OK')
      }
    }

    // `labeled` counts too, so labelling an existing issue opens an incident —
    // otherwise only issues created with the label ever could.
    if (action === 'opened' || action === 'labeled') {
      if (!hasIncidentLabel(issue)) return res.status(200).send('OK')
      const { rows } = await query(
        `SELECT id FROM incidents WHERE issue_url = $1 AND status = 'detected' LIMIT 1`,
        [issue.html_url],
      )
      if (rows.length === 0) {
        const service = String(issue.title || 'GitHub issue').slice(0, 200)
        await query(
          `INSERT INTO incidents (id, service, status, source, issue_url, published) VALUES ($1, $2, 'detected', 'github', $3, false)`,
          [uid('inc'), service, issue.html_url],
        )
        await notifyIncident({ service, source: 'github', published: false })
      }
    } else if (action === 'closed') {
      const { rowCount } = await query(
        `UPDATE incidents SET status = 'resolved', resolved_at = now() WHERE issue_url = $1 AND status = 'detected'`,
        [issue.html_url],
      )
      // keep-warm.yml opens an `outage` issue exactly when the backend is
      // unreachable — so the `opened` delivery to this endpoint fails, and
      // GitHub doesn't retry it. By the time the workflow closes the issue the
      // backend is answering again, so record the outage as resolved history.
      if (rowCount === 0 && hasIncidentLabel(issue)) {
        const { rows } = await query('SELECT 1 FROM incidents WHERE issue_url = $1 LIMIT 1', [issue.html_url])
        if (rows.length === 0) {
          const validTime = (value) => (value && !Number.isNaN(Date.parse(value)) ? value : null)
          await query(
            `INSERT INTO incidents (id, service, status, source, issue_url, detected_at, resolved_at, published)
             VALUES ($1, $2, 'resolved', 'github', $3, COALESCE($4::timestamptz, now()), COALESCE($5::timestamptz, now()), false)`,
            [
              uid('inc'),
              String(issue.title || 'Outage').slice(0, 200),
              issue.html_url,
              validTime(issue.created_at),
              validTime(issue.closed_at),
            ],
          )
        }
      }
    } else if (action === 'reopened') {
      await query(
        `UPDATE incidents SET status = 'detected', resolved_at = NULL WHERE issue_url = $1 AND status = 'resolved'`,
        [issue.html_url],
      )
    }
    return res.status(200).send('OK')
  } catch (error) {
    console.error('github webhook failed:', error)
    return res.status(500).send('Error')
  }
}

export default router
