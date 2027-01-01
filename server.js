import express from 'express'
import { trustSiteProxy } from './server/siteProxy.js'
import { createHash } from 'crypto'
import { smsConfigured, normalizePhone, sendSms, verificationText } from './server/sms.js'
import { translateErrors, rateLimitWait } from './server/errorStrings.js'
import { databaseDownMiddleware } from './server/dbDown.js'
import { emitHours, startWebhookWorker, refreshWebhookQueue } from './server/webhooks.js'
import { initDatabaseWithRetry } from './server/dbInit.js'
import cors from 'cors'
import helmet from 'helmet'
import rateLimit from './server/limiter.js'
import dotenv from 'dotenv'
import nodemailer from 'nodemailer'
import { initSchema, hasDatabase, query } from './server/db.js'
import { authenticate, requireAuth, hashPassword, verifyPassword, endSessions, warnIfWeakJwtSecret } from './server/auth.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE } from './server/validate.js'
import { uid, generateToken, generateNumericCode } from './server/ids.js'
import authRoutes, { noteSecurityChange } from './server/routes/auth.js'
import testAccountRoutes, { returnRouter as testReturnRoutes } from './server/routes/testAccounts.js'
import adminTeamRoutes from './server/routes/adminTeam.js'
import adminChatRoutes from './server/routes/adminChat.js'
import adminUsersRoutes from './server/routes/adminUsers.js'
import adminSummaryRoutes from './server/routes/adminSummary.js'
import adminWalkInsRoutes from './server/routes/adminWalkIns.js'
import adminSearchRoutes from './server/routes/adminSearch.js'
import adminDeskRoutes from './server/routes/adminDesk.js'
import adminMeetingsRoutes from './server/routes/adminMeetings.js'
import videoCallsRoutes from './server/routes/videoCalls.js'
import bookingRoutes from './server/routes/booking.js'
import adminTodayRoutes from './server/routes/adminToday.js'
import adminLaunchRoutes from './server/routes/adminLaunch.js'
import adminPayRoutes from './server/routes/adminPay.js'
import adminTasksRoutes from './server/routes/adminTasks.js'
import adminRosterRoutes, { startRosterReminders } from './server/routes/adminRoster.js'
import adminCustomersRoutes from './server/routes/adminCustomers.js'
import adminApprovalsRoutes from './server/routes/adminApprovals.js'
import { maintenanceGuard } from './server/maintenance.js'
import { orgLockGuard } from './server/orgLock.js'
import { limitedAccessGuard } from './server/limitedAccess.js'
import emailEventsRoutes from './server/routes/emailEvents.js'
import helpDeskRoutes from './server/routes/helpDesk.js'
import schoolChatRoutes from './server/routes/schoolChat.js'
import eventChatRoutes from './server/routes/eventChat.js'
import liveLocationRoutes from './server/routes/liveLocation.js'
import { adminActivityLogger } from './server/adminActivity.js'
import { adminPermissionGuard } from './server/adminPermissions.js'
import authSsoRoutes from './server/routes/authSso.js'
import authSocialRoutes from './server/routes/authSocial.js'
import passkeyRoutes from './server/routes/passkeys.js'
import phoneApprovalRoutes from './server/routes/phoneApproval.js'
import parentConsentRoutes from './server/routes/parentConsent.js'
import schoolRoutes from './server/routes/school.js'
import organizationRoutes from './server/routes/organization.js'
import embedRoutes from './server/routes/embed.js'
import walletRoutes from './server/routes/wallet.js'
import { perPersonKey, signInKey, EVERYDAY_MAX } from './server/rateKey.js'
import { startMeetingReminders } from './server/meetingEmails.js'
import { startLeaveScheduler } from './server/adminLeave.js'
import { startAnnouncementScheduler } from './server/routes/announcements.js'
import { startWalletUpdates } from './server/walletUpdates.js'
import ogRoutes from './server/routes/og.js'
import logsRoutes from './server/routes/logs.js'
import parentRoutes from './server/routes/parent.js'
import contactRoutes, { handleInboundWebhook } from './server/routes/contact.js'
import reviewsRoutes from './server/routes/reviews.js'
import invoicesRoutes, { handleStripeWebhook, startInvoiceReminders } from './server/routes/invoices.js'
import couponsRoutes from './server/routes/coupons.js'
import settingsRoutes from './server/routes/settings.js'
import statusRoutes, { handleGithubWebhook } from './server/routes/status.js'
import tenantRoutes from './server/routes/tenant.js'
import remindersRoutes from './server/routes/reminders.js'
import pushRoutes from './server/routes/push.js'
import rosterSyncRoutes from './server/routes/rosterSync.js'
import apiKeysRoutes from './server/routes/apiKeys.js'
import webhooksRoutes from './server/routes/webhooks.js'
import apiV1Routes from './server/routes/apiV1.js'
import goalsRoutes from './server/routes/goals.js'
import reportsRoutes from './server/routes/reports.js'
import clientErrorsRoutes from './server/routes/clientErrors.js'
import siteInsightsRoutes from './server/routes/siteInsights.js'
import helpFeedbackRoutes from './server/routes/helpFeedback.js'
import geoRoutes from './server/routes/geo.js'
import auditRoutes from './server/routes/audit.js'
import { isAllowedTenantOrigin } from './server/tenantOrigins.js'
import storageRoutes from './server/routes/storage.js'
import transcriptRoutes from './server/routes/transcript.js'
import requirementsRoutes from './server/routes/requirements.js'
import featureRoutes, { adminRouter as adminFeatureRoutes } from './server/routes/features.js'
import engagementRoutes from './server/routes/engagement.js'
import eventExtrasRoutes from './server/routes/eventExtras.js'
import safetyRoutes from './server/routes/safety.js'
import waitlistRoutes, { adminRouter as adminWaitlistRoutes } from './server/routes/waitlist.js'
import growthRoutes from './server/routes/growth.js'
import { isOwnEmail, OWN_EMAIL_AS_SUPERVISOR } from './server/requirements.js'
import referralRoutes from './server/routes/referral.js'
import customerEmailRoutes from './server/routes/customerEmails.js'
import statsRoutes from './server/routes/stats.js'
import registrationCodeRoutes from './server/routes/registrationCodes.js'
import announcementRoutes from './server/routes/announcements.js'
import schoolEventRoutes from './server/routes/schoolEvents.js'
import emailSignupRoutes from './server/routes/emailSignups.js'
import notificationRoutes from './server/routes/notifications.js'
import portfolioRoutes from './server/routes/portfolio.js'
import yearShareRoutes from './server/routes/yearShare.js'
import comebackRoutes from './server/routes/comeback.js'
import appNudgeRoutes from './server/routes/appNudges.js'
import progressRoutes from './server/routes/progress.js'
import adviserDigestRoutes from './server/routes/adviserDigest.js'
import scheduledReportsRoutes from './server/routes/scheduledReports.js'
import yourWeekRoutes from './server/routes/yourWeek.js'
import widgetRoutes from './server/routes/widget.js'
import inviteRoutes from './server/routes/invites.js'
import handoverRoutes from './server/routes/handover.js'
import referenceRoutes from './server/routes/references.js'
import clubRoutes from './server/routes/clubs.js'
import shiftRoutes from './server/routes/shifts.js'
import interestsRoutes from './server/routes/interests.js'
import taskPhotoRoutes from './server/routes/taskPhotos.js'
import extrasRoutes from './server/routes/extras.js'
import organizerProfileRoutes from './server/routes/organizerProfile.js'
import organizerExtrasRoutes from './server/routes/organizerExtras.js'
import weatherRoutes from './server/routes/weather.js'
import supervisorAccountRoutes, { setSupervisorDeps } from './server/routes/supervisorAccount.js'
import checkinHelperRoutes from './server/routes/checkinHelpers.js'
import partnerVerificationRoutes from './server/routes/partnerVerification.js'
import { escapeHtml } from './server/html.js'
import { emailFooterHtml, sendEmail, hasEmail } from './server/email.js'
import { et, requestLang } from './server/emailStrings.js'
import { langOfEmail } from './server/recipientLang.js'
import { supervisorRequestEmailState, SUPERVISOR_REQUEST_SUBJECT } from './server/emailLog.js'
import { linkExpired, LINK_DAYS, LINK_EXPIRED_MESSAGE, markWrongPerson, notMeLine } from './server/supervisorReminders.js'
import { loadEmailOverrides } from './server/emailSettings.js'
import { isLocalDatabaseUrl } from './server/localDb.js'
import { seedMonitor } from './server/monitor.js'
import { startKeepAwake, noteActivity } from './server/keepAwake.js'
import { runTrialJob } from './server/trials.js'
import { fillFoundingNumbers } from './server/foundingClubs.js'
import { isSignatureImage } from './server/signature.js'
import { cleanSkills, cleanEndorsedSkills, STARTER_SKILLS } from './server/skills.js'
import { cleanNote } from './server/kindWords.js'
import { recordLogEvent } from './server/logHistory.js'
import {
  cleanSignerName, cleanReason, newCode, codeHash, withdrawHash, ipFingerprint, maskEmail, needsEmailCode,
  signoffFlags, signoffNote, ATTEST_TEXT, CODE_MINUTES, CODE_TRIES, CODE_RESEND_SECONDS, WITHDRAW_DAYS,
} from './server/signoffChecks.js'
import { notify } from './server/notifications.js'
import { isChildEmail } from './server/childAccounts.js'
import { dropPrototypeKeys } from './server/inputSafety.js'

dotenv.config()

const app = express()
const port = process.env.PORT || 10000



// General rate limiting for API endpoints. Applied globally ahead of every
// route (see app.use(apiLimiter) below), so it's a blanket cap shared across
// all /api/* traffic from one IP — a single dashboard load already fires
// several parallel fetches, so this needs real headroom above the per-feature
// limiters (emailLimiter, and the per-router `limiter`s) to avoid throttling
// normal interactive use, especially on a shared/NAT IP.
// Signed-in people each get their own budget; everyone else is counted by
// address. A whole class on school Wi-Fi shares one public address, so
// counting by address alone would throttle a classroom using the app at once.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: EVERYDAY_MAX, // see EVERYDAY_MAX in server/rateKey.js
  keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

// Stricter rate limiting for email endpoints
const emailLimiter = [
  // 300 an hour per address in all, 20 per address and email (signInKey), so
  // a class resetting passwords on school Wi-Fi isn't refused together.
  rateLimit({ windowMs: 60 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many email requests. Please try again later.' } }),
  rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyGenerator: signInKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many email requests. Please try again later.' } }),
]

// The raw-body webhook routes below are mounted ahead of the global
// apiLimiter, so they need their own cap. Legitimate senders (Resend, GitHub)
// deliver at a low rate; anything past this from one IP is abuse.
const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

app.set('trust proxy', 1)
// Requests passed on by the website get the caller's real address (#1388).
app.use(trustSiteProxy)
// First: notes when people last used the API, so the keep-awake ping stops
// (and the free-tier service can sleep) once nobody is around.
app.use(noteActivity)
app.use(helmet())
// The public API (#622): server-to-server, so mounted ahead of CORS (no
// browser page can use a key) and of the app's session auth and limiter; it
// has its own key check and per-key limit.
app.use('/api/v1', apiV1Routes)
// Static allowlist plus any active tenant hostname (a school on its own
// domain calls this API cross-origin). isAllowedTenantOrigin checks a cached
// set of known hostnames — it never reflects the incoming Origin back, which
// would hand any site credentialed access.
const STATIC_ORIGINS = [
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
  'http://localhost:5173',
  'http://localhost:10000',
  // The native apps (Capacitor) serve their bundle from these fixed origins.
  // Auth is a bearer token held in the app's own storage, not a cookie, so
  // admitting them doesn't let another local page ride on a user's session.
  'https://localhost',     // Android
  'capacitor://localhost', // iOS
]

app.use(cors({
  origin: (origin, callback) => {
    // No Origin header: same-origin, curl, server-to-server. Unchanged from
    // the previous array form, which also allowed these.
    if (!origin) return callback(null, true)
    if (STATIC_ORIGINS.includes(origin)) return callback(null, true)
    isAllowedTenantOrigin(origin)
      .then((ok) => callback(null, ok))
      .catch(() => callback(null, false))
  },
  credentials: true,
}))

// Registered ahead of express.json() — Resend webhook signature
// verification needs the raw request body, which express.json() would
// otherwise already have consumed by the time a router saw it.
app.post('/api/contact/inbound', webhookLimiter, express.raw({ type: 'application/json' }), handleInboundWebhook)

// Real GitHub Issues sync (see handleGithubWebhook) — also needs the raw
// body for HMAC signature verification, so it's registered here too.
app.post('/api/status/github-webhook', webhookLimiter, express.raw({ type: 'application/json' }), handleGithubWebhook)

// Stripe card payments (#899): the signature covers the raw body too.
app.post('/api/invoices/stripe-webhook', webhookLimiter, express.raw({ type: 'application/json' }), handleStripeWebhook)

// OneRoster uploads (#1856) carry a zip or CSV files, so they get a bigger body.
app.use('/api/roster-sync/oneroster', express.json({ limit: '8mb', reviver: dropPrototypeKeys }))
app.use(express.json({ limit: '1mb', reviver: dropPrototypeKeys }))
// Error messages in the app's language (#604): rewrites `error` in JSON
// responses for callers whose Accept-Language is Spanish.
app.use(translateErrors)
// After translateErrors on purpose: "Too many requests" names the minutes to wait.
app.use(rateLimitWait)
// After translateErrors on purpose (its answer is translated): while the
// database can't be reached, any 5xx becomes one clear 503 (#1061).
app.use(databaseDownMiddleware)
// Maintenance switch (#725): MAINTENANCE_MODE=1 on Render makes every change
// (anything but GET/HEAD/OPTIONS) answer 503, e.g. while the database is
// copied to a new home. Reads keep working. The app treats 503 as "try again
// later", so hours saved meanwhile wait on the device and send themselves
// once it's off.
app.use((req, res, next) => {
  if (process.env.MAINTENANCE_MODE !== '1' || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  res.set('Retry-After', '300')
  return res.status(503).json({ error: 'VolunTrack is being updated. Please try again in a few minutes. Hours you log now are kept on your device and sent automatically.', maintenance: true })
})
// authenticate first, so apiLimiter can count signed-in people separately.
app.use(authenticate)
// Maintenance switch from the admin panel (#1164): after authenticate so
// admins can keep working while it's on.
app.use(maintenanceGuard)
// An unpaid organization can only pay and reach us (#1314).
app.use(orgLockGuard)
// Read-only and limited logins (#1833): fail-closed route list per kind.
app.use(limitedAccessGuard)
// What every admin does, for the main admin's activity log (#909).
app.use(adminActivityLogger)
// Which parts of the admin panel each admin may use (#911).
app.use(adminPermissionGuard)
app.use(apiLimiter)

// Server-backed accounts & (later) school dashboards.
// apiLimiter is already applied globally above, ahead of every route.
// Mounted ahead of /api/auth so the SSO sub-routes are matched by their own
// router rather than falling through the password-auth one.
app.use('/api/auth/sso', authSsoRoutes)
app.use('/api/auth/social', authSocialRoutes)
app.use('/api/auth/passkey', passkeyRoutes)
app.use('/api/auth/phone-approval', phoneApprovalRoutes)
app.use('/api/auth/parent-consent', parentConsentRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/admin/test-accounts', testAccountRoutes)
app.use('/api/test-return', testReturnRoutes)
app.use('/api/admin/team', adminTeamRoutes)
app.use('/api/admin/chat', adminChatRoutes)
app.use('/api/admin/users', adminUsersRoutes)
app.use('/api/admin/summary', adminSummaryRoutes)
app.use('/api/admin/approvals', adminApprovalsRoutes)
app.use('/api/admin/walk-ins', adminWalkInsRoutes)
app.use('/api/admin/search', adminSearchRoutes)
app.use('/api/admin/desk', adminDeskRoutes)
app.use('/api/admin/meetings', adminMeetingsRoutes)
app.use('/api/booking', bookingRoutes)
app.use('/api/video', videoCallsRoutes)
app.use('/api/admin/today', adminTodayRoutes)
app.use('/api/admin/launch', adminLaunchRoutes)
app.use('/api/admin/pay', adminPayRoutes)
app.use('/api/admin/tasks', adminTasksRoutes)
app.use('/api/admin/roster', adminRosterRoutes)
app.use('/api/admin/customers', adminCustomersRoutes)
app.use('/api/email-events', emailEventsRoutes)
app.use('/api/help-desk', helpDeskRoutes)
app.use('/api/school-chat', schoolChatRoutes)
app.use('/api/event-chat', eventChatRoutes)
app.use('/api/live-location', liveLocationRoutes)
// Organizer profiles; ahead of /api/school, which has no /organizers routes.
app.use('/api/school/organizers', organizerProfileRoutes)
app.use('/api/school', schoolRoutes)
app.use('/api/organization', organizationRoutes)
app.use('/api/embed', embedRoutes)
app.use('/api/wallet', walletRoutes)
app.use('/api/og', ogRoutes)
app.use('/api/logs', logsRoutes)
app.use('/api/parent', parentRoutes)
app.use('/api/contact', contactRoutes)
app.use('/api/reviews', reviewsRoutes)
app.use('/api/invoices', invoicesRoutes)
app.use('/api/coupons', couponsRoutes)
app.use('/api/settings', settingsRoutes)
app.use('/api/status', statusRoutes)
app.use('/api/tenant', tenantRoutes)
app.use('/api/reminders', remindersRoutes)
app.use('/api/push', pushRoutes)
app.use('/api/roster-sync', rosterSyncRoutes)
app.use('/api/api-keys', apiKeysRoutes)
// Helper account types (#1801): guest supervisors, check-in helpers, verified partners.
app.use('/api/supervisor-account', supervisorAccountRoutes)
app.use('/api/checkin-helpers', checkinHelperRoutes)
app.use('/api/partner-verification', partnerVerificationRoutes)
app.use('/api/webhooks', webhooksRoutes)
app.use('/api/goals', goalsRoutes)
app.use('/api/reports', reportsRoutes)
app.use('/api/client-errors', clientErrorsRoutes)
app.use('/api/insights', siteInsightsRoutes)
app.use('/api/help-feedback', helpFeedbackRoutes)
app.use('/api/geo', geoRoutes)
app.use('/api/audit', auditRoutes)
app.use('/api/storage', storageRoutes)
app.use('/api/transcript', transcriptRoutes)
app.use('/api/requirements', requirementsRoutes)
app.use('/api/features', featureRoutes)
app.use('/api/organizer-extras', organizerExtrasRoutes)
app.use('/api/admin/features', adminFeatureRoutes)
app.use('/api/engagement', engagementRoutes)
app.use('/api/event-extras', eventExtrasRoutes)
app.use('/api/safety', safetyRoutes)
app.use('/api/waitlist', waitlistRoutes)
app.use('/api/admin/waitlist', adminWaitlistRoutes)
app.use('/api/growth', growthRoutes)
app.use('/api/referral', referralRoutes)
app.use('/api/customer-emails', customerEmailRoutes)
app.use('/api/stats', statsRoutes)
app.use('/api/registration-codes', registrationCodeRoutes)
app.use('/api/announcements', announcementRoutes)
app.use('/api/events', schoolEventRoutes)
// Signing up for an opportunity without an account (public page).
app.use('/api/email-signups', emailSignupRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/portfolio', portfolioRoutes)
app.use('/api/year-share', yearShareRoutes)
app.use('/api/comeback', comebackRoutes)
app.use('/api/nudges', appNudgeRoutes)
app.use('/api/progress', progressRoutes)
app.use('/api/adviser-digest', adviserDigestRoutes)
app.use('/api/scheduled-reports', scheduledReportsRoutes)
app.use('/api/your-week', yourWeekRoutes)
app.use('/api/widget', widgetRoutes)
app.use('/api/invites', inviteRoutes)
app.use('/api/handover', handoverRoutes)
app.use('/api/references', referenceRoutes)
app.use('/api/clubs', clubRoutes)
app.use('/api/shifts', shiftRoutes)
app.use('/api/interests', interestsRoutes)
app.use('/api/task-photos', taskPhotoRoutes)
app.use('/api/extras', extrasRoutes)
app.use('/api/weather', weatherRoutes)

// In-memory ring buffer of the most recently generated recovery codes. In
// production these are also emailed to the user; the buffer allows the
// password-reset endpoint to verify the code when the user submits it from
// the same browser (where it was already stored in localStorage).
const isProd = process.env.NODE_ENV === 'production'
const devCodeLog = []
const DEV_LOG_LIMIT = 25

function logDevCode(entry) {
  devCodeLog.unshift(entry)
  if (devCodeLog.length > DEV_LOG_LIMIT) devCodeLog.length = DEV_LOG_LIMIT
}

// The address the recovery email comes from, so the page can tell people what
// to look for in their inbox. Same answer whether or not the account exists.
function senderAddress() {
  return process.env.EMAIL_FROM || process.env.EMAIL_USER || null
}

function transporter() {
  const host = process.env.EMAIL_HOST
  const smtpPort = Number(process.env.EMAIL_PORT || 587)
  const user = process.env.EMAIL_USER
  const pass = process.env.EMAIL_PASSWORD

  if (!host || !user || !pass) {
    return { transport: null, missing: missingVars({ host, user, pass }) }
  }

  return {
    transport: nodemailer.createTransport({
      host,
      port: smtpPort,
      secure: process.env.EMAIL_SECURE === 'true',
      auth: { user, pass },
    }),
    missing: [],
  }
}


function missingVars({ host, user, pass }) {
  const missing = []
  if (!host) missing.push('EMAIL_HOST')
  if (!user) missing.push('EMAIL_USER')
  if (!pass) missing.push('EMAIL_PASSWORD')
  return missing
}

// Lightweight status endpoint so the UI can show real setup hints instead of
// a generic "not configured" message.
app.get('/api/recovery-status', (_req, res) => {
  const { transport, missing } = transporter()
  res.json({
    smtpConfigured: Boolean(transport),
    missingVars: missing,
    devMode: !isProd,
    devCodeCount: devCodeLog.length,
  })
})

// Verify a recovery code and update the password in the database. The code is
// the one this server generated and stored (hashed) on the user row in
// /api/send-reset-email — never anything the client supplied. A client-chosen
// code would let anyone name a code for someone else's account, ask us to
// remember it, and immediately redeem it.
const RESET_CODE_TTL_MS = 15 * 60 * 1000
const RESET_CODE_MAX_ATTEMPTS = 5

app.post('/api/auth/reset-password', emailLimiter, async (req, res) => {
  const { email, code, newPassword } = req.body

  if (!email || typeof email !== 'string' || !email.includes('@') || email.length > 254) {
    return res.status(400).json({ error: 'Invalid email.' })
  }
  if (!code || typeof code !== 'string' || code.length > 20) {
    return res.status(400).json({ error: 'Invalid code.' })
  }
  if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  }
  if (isWeakPassword(newPassword)) {
    return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  }

  if (!hasDatabase()) {
    return res.status(503).json({ error: 'Server database is not configured.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()])
    // No account, no code and a wrong code all get the same answer in the same
    // time (verifyPassword does a throwaway compare with no hash), so this
    // can't be used to find out which emails have accounts.
    const row = rows[0]
    const expired = !row?.reset_code_expires_at || new Date(row.reset_code_expires_at) <= new Date()
    if (!row || !row.reset_code_hash || expired) {
      await verifyPassword(code.trim(), null)
      return res.status(401).json({ error: 'Invalid or expired recovery code.' })
    }
    // A 6-digit code is small enough to guess through; cap the tries on the
    // account itself, since emailLimiter is per-IP and rotatable. The try is
    // counted before checking, in one step, so guesses sent all at once can't
    // all slip in under the cap.
    const { rows: counted } = await query(
      `UPDATE users SET reset_code_attempts = COALESCE(reset_code_attempts, 0) + 1
        WHERE id = $1 AND COALESCE(reset_code_attempts, 0) < $2 RETURNING id`,
      [row.id, RESET_CODE_MAX_ATTEMPTS],
    )
    if (!counted[0]) {
      return res.status(429).json({ error: 'Too many incorrect codes. Request a new one.' })
    }

    const codeOk = await verifyPassword(code.trim(), row.reset_code_hash)
    if (!codeOk) {
      return res.status(401).json({ error: 'Invalid or expired recovery code.' })
    }

    const hash = await hashPassword(newPassword)
    // Single use: the code is burned whether or not the user asks for another.
    await query(
      `UPDATE users
          SET password_hash = $1, reset_code_hash = NULL,
              reset_code_expires_at = NULL, reset_code_attempts = 0,
              setup_token_hash = NULL, setup_expires_at = NULL
        WHERE id = $2`,
      [hash, row.id],
    )
    // A reset usually means the old password is in someone else's hands.
    await endSessions(row.id)
    noteSecurityChange(row, 'password') // #1402

    return res.json({ ok: true })
  } catch (error) {
    console.error('reset-password failed:', error)
    return res.status(500).json({ error: 'Could not reset password.' })
  }
})

app.post('/api/send-reset-email', emailLimiter, async (req, res) => {
  const { email, type } = req.body

  // Basic input validation
  // A parent-made child account (#1372) has a username and no inbox: its
  // parent sets a new password from the family dashboard.
  if (typeof email === 'string' && email.trim() && (!email.includes('@') || isChildEmail(email))) {
    return res.status(400).json({ error: 'This account signs in with a username. Ask your parent to set a new password from their family dashboard.', childAccount: true })
  }
  if (!email || typeof email !== 'string' || !email.includes('@') || email.length > 254) {
    return res.status(400).json({ error: 'Invalid email.' })
  }
  if (!type || typeof type !== 'string' || (type !== 'pin' && type !== 'password')) {
    return res.status(400).json({ error: 'Invalid type.' })
  }

  // For a server-backed account the code is minted here and stored hashed on
  // the row — req.body.code is ignored outright, because a caller-chosen code
  // is a caller-chosen credential. PIN recovery and accounts that exist only
  // in the browser's localStorage have no server-side secret to protect, so
  // there the client's code is still just relayed into the email.
  let code = typeof req.body.code === 'string' ? req.body.code : ''
  let serverGenerated = false
  const normalizedEmail = email.trim().toLowerCase()
  let sendTo = email.trim()

  if (type === 'password' && hasDatabase()) {
    try {
      const { rows } = await query('SELECT id, email FROM users WHERE email = $1', [normalizedEmail])
      if (rows.length > 0) {
        // The code goes to the address on the account, never to what was
        // typed (#1398): a look-alike address can lower-case to someone else's.
        sendTo = rows[0].email
        code = generateNumericCode(6)
        const codeHash = await hashPassword(code)
        await query(
          `UPDATE users
              SET reset_code_hash = $1,
                  reset_code_expires_at = now() + interval '15 minutes',
                  reset_code_attempts = 0
            WHERE id = $2`,
          [codeHash, rows[0].id],
        )
        serverGenerated = true
      }
    } catch (error) {
      console.error('reset code generation failed:', error)
      return res.status(500).json({ error: 'Could not start the password reset.' })
    }
  }

  // No server account: answer exactly as a real send would, without sending.
  // A different status here would tell anyone asking whether the address is
  // registered. A client-chosen code is never relayed for a password: with a
  // database, every real password reset uses the code minted above, so
  // relaying one would only let anyone mail any address through us.
  if (!serverGenerated && type === 'password' && hasDatabase()) {
    return res.status(200).json({ ok: true, serverGenerated: true, from: senderAddress() })
  }
  // The app's own codes are 6 digits. Anything else would put caller-written
  // text (a link, say) into an email from our address.
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Invalid code.' })
  }

  logDevCode({ email: sendTo, code, type, at: new Date().toISOString() })

  if (!hasEmail()) {
    return res.status(503).json({
      error: 'Email backend is not configured.',
      missingVars: transporter().missing,
      serverGenerated,
    })
  }

  const lang = await langOfEmail(sendTo, requestLang(req))
  const subject = type === 'pin'
    ? et(lang, 'VolunTrack PIN recovery code')
    : et(lang, 'VolunTrack password recovery code')
  const html = `<p>${et(lang, 'Your VolunTrack recovery code is {code}.', { code: `<strong>${escapeHtml(code)}</strong>` })}</p><p>${et(lang, 'It expires in 15 minutes.')}</p>${emailFooterHtml(lang)}`

  // Through sendEmail (#775): Brevo first, SMTP only as the local fallback —
  // Render's free plan blocks SMTP, so a direct SMTP send could never arrive.
  // High priority: it may use the reserve of the daily email budget.
  const result = await sendEmail({ to: sendTo, subject, html, priority: 'high' })
  if (!result.sent) {
    console.error('Recovery email send failed:', result.error || 'not sent')
    return res.status(500).json({ error: 'Failed to send email.', serverGenerated })
  }
  // `serverGenerated` tells the client its own locally-generated code is not
  // the one that was emailed, so it must not show it on screen.
  return res.status(200).json({ ok: true, serverGenerated, from: senderAddress() })
})

// Dev-only helper: returns the most recently generated code for an email so
// the GitHub Pages demo can deliver the code via the UI without needing SMTP.
// Returns 404 in production so a leaked URL never discloses codes.
app.get('/api/dev-recovery-code', (req, res) => {
  if (isProd) return res.status(404).json({ error: 'Not available in production.' })
  const email = String(req.query.email || '').toLowerCase().trim()
  if (!email) return res.status(400).json({ error: 'Missing email.' })
  const hit = devCodeLog.find((entry) => entry.email.toLowerCase() === email)
  if (!hit) return res.status(404).json({ error: 'No recent code for that email.' })
  return res.json({ code: hit.code, type: hit.type, at: hit.at })
})

// POST /api/contact now lives in server/routes/contact.js (persists to
// contact_messages so the admin inbox works across browsers/devices,
// instead of the old email-only, localStorage-backed version).

// The signup/verify links in supervisor mail must resolve to a site we
// actually serve — the same allowlist CORS uses — or the message becomes a
// branded delivery vehicle for someone else's domain.
async function resolveAppSignupUrl(raw) {
  const fallback = process.env.FRONTEND_URL
    ? `${process.env.FRONTEND_URL.replace(/\/+$/, '')}/register`
    : null
  if (!raw || typeof raw !== 'string' || raw.length > 500) return fallback
  let u
  try {
    u = new URL(raw)
  } catch {
    return fallback
  }
  u.search = ''
  u.hash = ''
  if (!/\/register\/?$/.test(u.pathname)) return fallback
  if (STATIC_ORIGINS.includes(u.origin)) return u.toString()
  try {
    if (await isAllowedTenantOrigin(u.origin)) return u.toString()
  } catch {
    return fallback
  }
  return fallback
}

// Shared by both ways of asking a supervisor to sign: VolunTrack emailing
// them, or the student sending the link themselves. Returns `{ error }` for a
// bad body, or `{ hours }` parsed.
function parseVerificationRequest({ supervisorEmail, supervisorName, hours, activity }) {
  if (!supervisorEmail || typeof supervisorEmail !== 'string' || !supervisorEmail.includes('@') || supervisorEmail.length > 254) {
    return { error: 'Invalid supervisor email.' }
  }
  if (supervisorName != null && (typeof supervisorName !== 'string' || supervisorName.length > 100)) {
    return { error: 'Invalid supervisor name.' }
  }
  if (!activity || typeof activity !== 'string' || activity.length > 200) return { error: 'Invalid activity.' }
  const hoursNum = Number(hours)
  if (!Number.isFinite(hoursNum) || hoursNum <= 0) return { error: 'Invalid hours.' }
  return { hours: hoursNum }
}

// Who the request is from is read off the session, so the body can't dress a
// message up as anything ("Your account will be suspended").
// Text-message limits (#609): a student can text at most this many supervisors a
// day, and one number gets at most this many requests a day.
const SMS_PER_STUDENT_PER_DAY = 10
const SMS_PER_NUMBER_PER_DAY = 5

async function requestingStudent(req) {
  let name = req.auth.email || 'A VolunTrack student'
  let email = req.auth.email || null
  if (hasDatabase()) {
    try {
      const { rows } = await query('SELECT name, email FROM users WHERE id = $1', [req.auth.sub])
      if (rows.length) {
        name = rows[0].name || rows[0].email || name
        email = rows[0].email || email
      }
    } catch (error) {
      console.error('Could not resolve notifying student:', error)
    }
  }
  return { name, email }
}

// Creates the verification record and its two handles: `token` approves or
// rejects, `statusToken` only reads. `delivery` records who carried the link
// to the supervisor — VolunTrack, or the student — so a school can weigh a
// sign-off whose link the student also held.
async function createSupervisorVerification(req, { student, supervisorEmail, supervisorName, activity, hours, logId, appUrl, delivery }) {
  // Only when a DB is available can we hold tamper-proof verification state
  // (the student's browser can't be trusted to self-report "verified").
  if (!hasDatabase()) return { token: null, statusToken: null, verifyUrl: null, activity, hours }
  const token = generateToken()
  const statusToken = generateToken()

  // If this log was already synced to the server (the caller is
  // authenticated and owns it), the record is linked to it so a parent's
  // read-only view can see the outcome later. Never trust an unverified logId
  // from the request body.
  let linkedLogId = null
  if (logId) {
    try {
      // What the supervisor is shown, and so approves, is the entry as stored —
      // not the activity and hours the request claims, which could differ.
      const { rows } = await query('SELECT activity, hours FROM logs WHERE id = $1 AND user_id = $2', [logId, req.auth.sub])
      if (rows.length) {
        linkedLogId = logId
        activity = rows[0].activity
        hours = Number(rows[0].hours)
      }
    } catch (error) {
      console.error('Could not check verification log owner:', error)
    }
  }

  try {
    // A new request for the same log replaces any link still outstanding —
    // e.g. "Email it for me instead" after the student was handed one — so
    // only the newest link can ever sign it off.
    if (linkedLogId) {
      await query(
        `UPDATE supervisor_verifications SET status = 'superseded', responded_at = now()
          WHERE log_id = $1 AND status = 'pending'`,
        [linkedLogId],
      )
    }
    await query(
      `INSERT INTO supervisor_verifications (id, token, status_token, student_user_id, student_name, student_email, supervisor_name, supervisor_email, activity, hours, delivery, log_id, request_ip_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [uid('sv'), token, statusToken, req.auth.sub, student.name, student.email || null, supervisorName || null, supervisorEmail, activity, hours, delivery, linkedLogId, ipFingerprint(req.ip)],
    )
    if (linkedLogId) {
      await query('UPDATE logs SET verification_token = $1, verification_status = $2 WHERE id = $3', [token, 'pending', linkedLogId])
    }
  } catch (error) {
    console.error('Could not create supervisor verification record:', error)
    return { token: null, statusToken: null, verifyUrl: null, activity, hours }
  }

  const u = new URL(appUrl)
  u.pathname = u.pathname.replace(/\/register\/?$/, '/verify-hours')
  u.search = `?token=${token}`
  return { token, statusToken, verifyUrl: u.toString(), activity, hours }
}

// This route sends mail from VolunTrack's own SMTP identity to a
// caller-named recipient, so it is authenticated: an unauthenticated version
// is an open relay that lends our sender reputation to anyone's phishing.
// The sender's identity comes from the session, never the body, and the
// links in the message may only point at origins we serve.
// Whether Log Hours should offer a supervisor's mobile number (#609).
app.get('/api/notify-supervisor/sms', (_req, res) => res.json({ available: smsConfigured() }))

app.post('/api/notify-supervisor', emailLimiter, requireAuth(), async (req, res) => {
  const { supervisorEmail, supervisorName, signupUrl, logId } = req.body
  const parsed = parseVerificationRequest(req.body)
  if (parsed.error) return res.status(400).json({ error: parsed.error })
  // Never a link to the student's own inbox: they'd be signing their own hours.
  if (hasDatabase()) {
    try {
      const { rows: [me] } = await query('SELECT email FROM users WHERE id = $1', [req.auth.sub])
      if (isOwnEmail(supervisorEmail, me?.email)) return res.status(400).json({ error: OWN_EMAIL_AS_SUPERVISOR, field: 'supervisorEmail' })
    } catch { /* checked again when the entry syncs */ }
  } else if (isOwnEmail(supervisorEmail, req.auth?.email)) {
    return res.status(400).json({ error: OWN_EMAIL_AS_SUPERVISOR, field: 'supervisorEmail' })
  }
  // Optional mobile number (#609): the same link also goes by text.
  let supervisorPhone = null
  if (req.body.supervisorPhone) {
    supervisorPhone = normalizePhone(req.body.supervisorPhone)
    if (!supervisorPhone) return res.status(400).json({ error: 'Enter the mobile number with its area code, like (555) 123-4567, or +44… for outside the US.' })
    if (hasDatabase() && smsConfigured()) {
      const { rows: [limits] } = await query(
        `SELECT COUNT(*) FILTER (WHERE student_user_id = $1)::int AS mine,
                COUNT(*) FILTER (WHERE supervisor_phone = $2)::int AS to_number
           FROM supervisor_verifications
          WHERE supervisor_phone IS NOT NULL AND created_at > now() - interval '1 day'
            AND (student_user_id = $1 OR supervisor_phone = $2)`,
        [req.auth.sub, supervisorPhone],
      )
      if (limits.mine >= SMS_PER_STUDENT_PER_DAY) return res.status(429).json({ error: 'That is enough texts for today. Try again tomorrow, or send it by email only.' })
      if (limits.to_number >= SMS_PER_NUMBER_PER_DAY) return res.status(429).json({ error: 'That number already got several requests today. Try again tomorrow.' })
    }
  }

  // Any provider (#775): Brevo in production, where SMTP is blocked.
  if (!hasEmail()) {
    return res.status(503).json({
      error: 'Email backend is not configured.',
      missingVars: transporter().missing,
    })
  }

  const [appUrl, student] = await Promise.all([resolveAppSignupUrl(signupUrl), requestingStudent(req)])
  if (!appUrl) return res.status(400).json({ error: 'Invalid signup URL.' })
  const studentName = student.name

  const verification = await createSupervisorVerification(req, {
    student, supervisorEmail, supervisorName, activity: req.body.activity, hours: parsed.hours, logId, appUrl, delivery: 'voluntrack',
  })
  const { statusToken, verifyUrl } = verification
  const activity = verification.activity
  const hoursNum = verification.hours

  // Several requests waiting for this supervisor (#694): one link for all.
  const inbox = await supervisorInboxUrl(supervisorEmail, appUrl).catch(() => null)
  const safeInboxUrl = inbox ? escapeHtml(inbox.url) : null
  const safeStudent = escapeHtml(studentName)
  const safeActivity = escapeHtml(activity)
  const safeSupervisorName = supervisorName ? escapeHtml(supervisorName) : ''
  const safeSignupUrl = escapeHtml(appUrl)
  const safeVerifyUrl = verifyUrl ? escapeHtml(verifyUrl) : null
  // The supervisor's own language if they have an account, else the student's (#1851).
  const lang = await langOfEmail(supervisorEmail, requestLang(req))
  const t = (text, vars) => et(lang, text, vars)
  const greeting = safeSupervisorName ? t('Hi {name},', { name: safeSupervisorName }) : t('Hi,')

  const html = `
    <p>${greeting}</p>
    <p>${t('{student} logged {hours} hour(s) for “{activity}” and listed you as their supervisor on VolunTrack.', { student: `<strong>${safeStudent}</strong>`, hours: `<strong>${hoursNum}</strong>`, activity: safeActivity })}</p>
    ${safeVerifyUrl ? `
    <p style="margin-top:24px">
      <a href="${safeVerifyUrl}" style="display:inline-block;padding:10px 20px;background:#3f8344;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${t('Review these hours')}</a>
    </p>` : ''}
    ${safeInboxUrl ? `
    <p style="margin-top:16px;padding:12px;background:#f1f7f1;border-radius:8px">
      ${t('You have {n} requests waiting from students.', { n: `<strong>${inbox.count}</strong>` })}
      <a href="${safeInboxUrl}" style="color:#3f8344;font-weight:600">${t('Review them all at once and sign just once.')}</a>
    </p>` : ''}
    <p style="margin-top:16px">
      <a href="${safeSignupUrl}" style="color:#3f8344;font-weight:600">${t('Or sign up for your own VolunTrack account')}</a>
    </p>
    ${safeVerifyUrl ? `<p style="font-size:13px;color:#666">${notMeLine(lang)}</p>` : ''}
    ${emailFooterHtml(lang)}`

  try {
    // Through sendEmail (#775): Brevo first. Render blocks SMTP, so a direct
    // SMTP send never reached the supervisor in production.
    const sentMail = await sendEmail({ to: supervisorEmail, subject: et(lang, SUPERVISOR_REQUEST_SUBJECT), html })
    if (!sentMail.sent) throw new Error(sentMail.error || 'Email not sent')
    // The text (#609): same link, after the email went. Stored on the request
    // so the reminders can text too, and cleared after 30 days.
    let texted = false
    if (supervisorPhone && verification.token && smsConfigured()) {
      await query('UPDATE supervisor_verifications SET supervisor_phone = $1 WHERE token = $2', [supervisorPhone, verification.token])
      const sms = await sendSms(supervisorPhone, verificationText({ studentName, hours: hoursNum, activity, verifyUrl }))
      if (sms.ok) {
        texted = true
        await query('UPDATE supervisor_verifications SET texts_sent = texts_sent + 1 WHERE token = $1', [verification.token])
      } else if (sms.optedOut) {
        await query('UPDATE supervisor_verifications SET supervisor_phone = NULL WHERE token = $1', [verification.token])
      } else if (sms.error) {
        console.error('Supervisor text failed:', sms.error)
      }
    }
    // Only the read-only handle goes back to the student's browser. The
    // approve/reject token exists in the supervisor's inbox and nowhere else.
    return res.status(200).json({ ok: true, statusToken, texted })
  } catch (error) {
    console.error('Supervisor notification email failed:', error)
    return res.status(500).json({ error: 'Failed to send notification.' })
  }
})

// The student sends the link themselves — from their own email, to the
// supervisor or the task's organizer — instead of VolunTrack mailing it.
// Unlike notify-supervisor, the approve/reject link goes back to the student:
// that is the point, and it is why the record is marked delivery='student'.
// Approving while signed in as that student is still refused below.
app.post('/api/verify-hours/link', emailLimiter, requireAuth(), async (req, res) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  const { supervisorEmail, supervisorName, activity, signupUrl, logId } = req.body
  const parsed = parseVerificationRequest(req.body)
  if (parsed.error) return res.status(400).json({ error: parsed.error })

  const [appUrl, student] = await Promise.all([resolveAppSignupUrl(signupUrl), requestingStudent(req)])
  if (!appUrl) return res.status(400).json({ error: 'Invalid signup URL.' })

  const { statusToken, verifyUrl } = await createSupervisorVerification(req, {
    student, supervisorEmail, supervisorName, activity, hours: parsed.hours, logId, appUrl, delivery: 'student',
  })
  if (!verifyUrl) return res.status(500).json({ error: 'Could not create the signing link.' })
  return res.status(201).json({ statusToken, verifyUrl, studentName: student.name })
})

app.get('/api/verify-hours/:token', async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  const { token } = req.params
  try {
    // Readable by either handle: the supervisor arrives with the approval
    // token from their email, the student's own browser polls with the
    // read-only status token. Neither is disclosed by this response.
    const { rows } = await query(
      `SELECT v.student_name, v.supervisor_name, v.activity, v.hours, v.status, v.supervisor_signature, v.created_at, v.endorsed_skills, v.note,
              v.token = $1 AS is_signer, v.delivery, v.email_confirmed_at, v.supervisor_email, v.decline_reason, v.withdraw_reason,
              (SELECT l.skills FROM logs l WHERE l.verification_token = v.token OR l.id = v.log_id ORDER BY (l.verification_token = v.token) DESC LIMIT 1) AS tagged_skills
         FROM supervisor_verifications v WHERE v.token = $1 OR v.status_token = $1`,
      [token],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Verification link not found.' })
    const row = rows[0]
    // The student's status handle only (#1795): whether VolunTrack's email
    // reached the supervisor, from the email log and Brevo's reports, and the
    // address masked (a pulled entry on another device has no email: the
    // server keeps only a hash on the log).
    const forStudent = !row.is_signer && row.delivery === 'voluntrack'
    const emailState = forStudent ? await supervisorRequestEmailState(row.supervisor_email, row.created_at) : null
    return res.json({
      studentName: row.student_name,
      supervisorName: row.supervisor_name,
      activity: row.activity,
      hours: Number(row.hours),
      // A waiting link stops working after LINK_DAYS (#1508).
      status: linkExpired(row.status, row.created_at) ? 'expired' : row.status,
      supervisorSignature: row.supervisor_signature || null,
      // Skill vouching (#1526): what the student tagged, to offer the
      // supervisor, and what the supervisor ticked.
      skills: cleanSkills(row.tagged_skills),
      starterSkills: STARTER_SKILLS,
      endorsedSkills: cleanSkills(row.endorsed_skills),
      // The supervisor's note for the student (#1530).
      note: row.note || null,
      // Sign-off checks (#1780). Only the signing link learns where a code
      // would go; the student's status handle never does.
      needsEmailCode: row.is_signer ? needsEmailCode(row) : undefined,
      codeGoesTo: row.is_signer && needsEmailCode(row) ? maskEmail(row.supervisor_email) : undefined,
      attestText: ATTEST_TEXT,
      declineReason: row.decline_reason || null,
      withdrawReason: row.withdraw_reason || null,
      emailState: forStudent ? emailState : undefined,
      sentTo: forStudent ? maskEmail(row.supervisor_email) : undefined,
    })
  } catch (error) {
    console.error('Fetch verification failed:', error)
    return res.status(500).json({ error: 'Could not look up verification.' })
  }
})

// Approve or reject one supervisor request by its approval token. Shared by
// the single link and the supervisor inbox (#694). → { status } or
// { error, code }.
// `checks` (#1780): { signerName, attest, code, reason, ip, agent, emailProven }.
// emailProven = the request came through a link that was emailed to the
// supervisor (the inbox), which proves the address as the code would.
async function decideVerification(token, action, signature, actorSub = null, skills = [], note = null, checks = {}) {
  if (action !== 'approve' && action !== 'reject') return { error: 'Invalid action.', code: 400 }
  // A rejection needs no signature — only an approval vouches for the work.
  if (action === 'approve' && !isSignatureImage(signature)) return { error: 'A signature is required to approve these hours.', code: 400 }
  const signerName = cleanSignerName(checks.signerName)
  if (action === 'approve' && !signerName) return { error: 'Type your full name to approve these hours.', code: 400 }
  if (action === 'approve' && checks.attest !== true) return { error: 'Tick the box to confirm you supervised this work.', code: 400 }
  // Deliberately matches on `token` alone: the student's status token is
  // read-only and must not reach this write path.
  const { rows } = await query(
    `SELECT status, student_user_id, student_email, student_name, supervisor_name, supervisor_email, activity, hours, created_at,
            delivery, email_confirmed_at, email_code_hash, email_code_sent_at, email_code_tries, request_ip_hash
       FROM supervisor_verifications WHERE token = $1`,
    [token],
  )
  if (rows.length === 0) return { error: 'Verification link not found.', code: 404 }
  // A student cannot vouch for their own hours, however they came by the
  // link. Defence in depth behind the token split above.
  if (actorSub && rows[0].student_user_id && actorSub === rows[0].student_user_id) {
    return { error: 'You cannot approve your own hours.', code: 403 }
  }
  // Idempotent: the first response wins, further clicks/reopens don't change
  // it. 'superseded' lands here too — the task organizer resolved this log
  // while this link was still outstanding, or a newer link replaced it — so
  // the link is spent and must not overwrite that.
  if (rows[0].status !== 'pending') return { status: rows[0].status }
  if (linkExpired(rows[0].status, rows[0].created_at)) return { error: LINK_EXPIRED_MESSAGE, code: 410 }

  // A link the student sent themselves could be opened by the student, so an
  // approval first proves the supervisor's inbox with the emailed code. The
  // code is spent in the same UPDATE that checks it.
  let emailConfirmed = Boolean(rows[0].email_confirmed_at) || checks.emailProven === true
  if (action === 'approve' && !checks.emailProven && needsEmailCode(rows[0])) {
    const code = String(checks.code ?? '').replace(/\D/g, '')
    if (!rows[0].email_code_hash) return { error: 'Send yourself a code first: we email it to confirm it’s you.', code: 400, needsEmailCode: true }
    if (code.length !== 6) return { error: 'Enter the 6-digit code we emailed you.', code: 400, needsEmailCode: true }
    const { rowCount: matched } = await query(
      `UPDATE supervisor_verifications SET email_confirmed_at = now(), email_code_hash = NULL
        WHERE token = $1 AND email_code_hash = $2 AND email_code_tries < $3
          AND email_code_sent_at > now() - make_interval(mins => $4)`,
      [token, codeHash(token, code), CODE_TRIES, CODE_MINUTES],
    )
    if (!matched) {
      const { rows: [after] } = await query(
        'UPDATE supervisor_verifications SET email_code_tries = email_code_tries + 1 WHERE token = $1 RETURNING email_code_tries, email_code_sent_at',
        [token],
      )
      const old = !after?.email_code_sent_at || Date.now() - new Date(after.email_code_sent_at).getTime() > CODE_MINUTES * 60_000
      if (old) return { error: 'That code has expired. Send a new one.', code: 400, needsEmailCode: true }
      if (after.email_code_tries >= CODE_TRIES) return { error: 'Too many wrong codes. Send a new one.', code: 400, needsEmailCode: true }
      return { error: 'That code isn’t right. Check the newest email from VolunTrack.', code: 400, needsEmailCode: true }
    }
    emailConfirmed = true
  }

  const signerIp = ipFingerprint(checks.ip)
  const flags = action === 'approve'
    ? signoffFlags({ requestIp: rows[0].request_ip_hash, signerIp, createdAt: rows[0].created_at, signerName, studentName: rows[0].student_name })
    : []
  const reason = action === 'reject' ? cleanReason(checks.reason) : null
  const withdrawToken = action === 'approve' ? generateToken() : null

  const newStatus = action === 'approve' ? 'approved' : 'rejected'
  const sig = action === 'approve' ? signature : null
  // Skills the supervisor saw (#1526), only with an approval.
  let endorsed = []
  if (action === 'approve' && Array.isArray(skills) && skills.length) {
    const { rows: tagged } = await query('SELECT l.skills FROM logs l JOIN supervisor_verifications v ON v.token = $1 WHERE l.verification_token = $1 OR l.id = v.log_id LIMIT 1', [token])
    endorsed = cleanEndorsedSkills(skills, tagged[0]?.skills || [])
  }
  // A note for the student (#1530), only with an approval.
  const kindNote = action === 'approve' ? cleanNote(note) : null
  const { rowCount: decidedNow } = await query(
    `UPDATE supervisor_verifications SET status = $1, responded_at = now(), supervisor_signature = $2, endorsed_skills = $5, note = $6,
            signer_name = $7, signer_ip_hash = $8, signer_agent = $9, signoff_flags = $10, decline_reason = $11, withdraw_token_hash = $12
      WHERE token = $3 AND status = 'pending' AND created_at > now() - make_interval(days => $4)`,
    [newStatus, sig, token, LINK_DAYS, endorsed.length ? endorsed : null, kindNote,
      signerName, signerIp, checks.agent ? String(checks.agent).slice(0, 200) : null, flags.length ? flags : null, reason,
      withdrawToken ? withdrawHash(withdrawToken) : null],
  )
  if (!decidedNow) {
    // Someone answered a moment earlier (first answer wins), or it just expired.
    const { rows: now } = await query('SELECT status FROM supervisor_verifications WHERE token = $1', [token])
    if (now[0] && now[0].status !== 'pending') return { status: now[0].status }
    return { error: LINK_EXPIRED_MESSAGE, code: 410 }
  }
  // No-op if this token was never linked to a synced log (e.g. the
  // student wasn't signed into a server-backed account when they logged
  // the hours) — a parent simply won't see the status for that log. Only
  // the decision is mirrored onto the log: the signature image stays on
  // supervisor_verifications, which the student's device reads back through
  // GET /api/verify-hours/:token (#186).
  const { rows: decided } = await query(
    `UPDATE logs SET verification_status = $1, endorsed_skills = $3, signoff_flags = $4,
            review_note = CASE WHEN $5::text IS NOT NULL THEN $5 ELSE review_note END
      WHERE verification_token = $2 RETURNING id`,
    [newStatus, token, endorsed.length ? endorsed : null, flags.length ? flags : null, reason ? `Your supervisor said: ${reason}` : null],
  )
  // Webhooks (#622): the school's systems hear about the supervisor's answer.
  const historyNote = signoffNote({ signerName, emailConfirmed: emailConfirmed && action === 'approve', flags, reason })
  for (const l of decided) {
    emitHours(newStatus === 'approved' ? 'hours.approved' : 'hours.rejected', l.id)
    recordLogEvent({ logId: l.id, event: newStatus, byKind: 'supervisor', byName: signerName || rows[0].supervisor_name || null, note: historyNote })
  }

  // Best-effort: let the student know the outcome. Never fails the response.
  const row = rows[0]
  if (row.student_email) {
    // Through sendEmail (#775), so it goes out on Brevo in production.
    if (hasEmail() && !row.student_email.endsWith('@test.com')) {
      const approvedNow = newStatus === 'approved'
      langOfEmail(row.student_email).then((lang) => {
        const t = (text, vars) => et(lang, text, vars)
        const vars = { who: `<strong>${row.supervisor_name ? escapeHtml(row.supervisor_name) : t('Your supervisor')}</strong>`, hours: `<strong>${escapeHtml(String(row.hours))}</strong>`, activity: escapeHtml(row.activity) }
        const wrote = (text) => `<p>${t('They wrote: {text}', { text: `&ldquo;<em>${escapeHtml(text)}</em>&rdquo;` })}</p>`
        return sendEmail({
          to: row.student_email,
          subject: approvedNow ? t('Your supervisor approved your VolunTrack hours') : t('Your supervisor rejected your VolunTrack hours'),
          html: `<p>${approvedNow ? t('{who} approved the {hours} hour(s) you logged for “{activity}”.', vars) : t('{who} rejected the {hours} hour(s) you logged for “{activity}”.', vars)}</p>${reason ? wrote(reason) : ''}${kindNote ? `${wrote(kindNote)}<p>${t('It’s saved under Kind words on your Reports page.')}</p>` : ''}${emailFooterHtml(lang)}`,
        })
      }).catch((error) => console.error('Student outcome email failed:', error))
    }
  }
  return { status: newStatus, withdrawToken, receipt: withdrawToken ? { email: row.supervisor_email, studentEmail: row.student_email, studentName: row.student_name, activity: row.activity, hours: Number(row.hours) } : null }
}

// The receipt a supervisor gets after approving (#1780), one email for one
// or several approvals, each with its own withdraw link. If someone else
// signed in their name, this is how they find out.
async function sendSignoffReceipt(email, items) {
  if (!email || !items.length) return
  const base = frontendBase()
  const lang = await langOfEmail(email, await langOfEmail(items[0].studentEmail))
  const t = (text, vars) => et(lang, text, vars)
  const lines = items.map((i) => `<li style="margin-bottom:8px"><strong>${escapeHtml(i.studentName)}</strong>: ${t('{hours} hour(s) for “{activity}”', { hours: escapeHtml(String(i.hours)), activity: escapeHtml(i.activity) })} · <a href="${escapeHtml(`${base}/verify-hours?withdraw=${i.withdrawToken}`)}" style="color:#3f8344">${t('Withdraw this approval')}</a></li>`).join('')
  if (/@test\.com$/i.test(email) || !hasEmail()) {
    console.log(`[signoff receipt] ${email}: ${items.map((i) => `${base}/verify-hours?withdraw=${i.withdrawToken}`).join(' ')}`)
    return
  }
  await sendEmail({
    to: email,
    subject: items.length === 1 ? t('You approved volunteer hours on VolunTrack') : t('You approved {n} volunteer hour entries on VolunTrack', { n: items.length }),
    html: `<p>${t('Thanks for confirming these hours:')}</p><ul>${lines}</ul>
      <p>${t('If you didn’t sign this, or something was wrong, use the link within {days} days to withdraw your approval. The hours will stop counting and the student will be told.', { days: WITHDRAW_DAYS })}</p>
      ${emailFooterHtml(lang)}`,
  }).catch((error) => console.error('signoff receipt failed:', error.message))
}

function frontendBase() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'http://localhost:5173').replace(/\/$/, '')
}

const signoffCodeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many codes. Try again in a few minutes.' } })
const withdrawLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })

// POST /api/verify-hours/:token/send-code (#1780): email the 6-digit code to
// the supervisor's address on the request (never one typed here).
app.post('/api/verify-hours/:token/send-code', signoffCodeLimiter, async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  try {
    const token = req.params.token
    const code = newCode()
    const { rows: [row] } = await query(
      `UPDATE supervisor_verifications
          SET email_code_hash = $2, email_code_sent_at = now(), email_code_tries = 0
        WHERE token = $1 AND status = 'pending' AND delivery = 'student' AND email_confirmed_at IS NULL
          AND created_at > now() - make_interval(days => $3)
          AND (email_code_sent_at IS NULL OR email_code_sent_at < now() - make_interval(secs => $4))
        RETURNING supervisor_email, student_name, student_email`,
      [token, codeHash(token, code), LINK_DAYS, CODE_RESEND_SECONDS],
    )
    if (!row) {
      const { rows: [now] } = await query('SELECT status, delivery, email_confirmed_at, email_code_sent_at FROM supervisor_verifications WHERE token = $1', [token])
      if (!now) return res.status(404).json({ error: 'Verification link not found.' })
      if (now.status !== 'pending' || now.delivery !== 'student' || now.email_confirmed_at) return res.status(409).json({ error: 'No code is needed for this link.' })
      return res.status(409).json({ error: 'We just sent a code. Wait a minute before asking for another.' })
    }
    if (/@test\.com$/i.test(row.supervisor_email) || !hasEmail()) {
      if (!isProd) console.log(`[signoff code] ${row.supervisor_email}: ${code}`)
    } else {
      const lang = await langOfEmail(row.supervisor_email, await langOfEmail(row.student_email))
      const sent = await sendEmail({
        to: row.supervisor_email,
        subject: et(lang, '{code} is your VolunTrack code', { code }),
        html: `<p>${et(lang, 'Your code to confirm {name}’s volunteer hours is:', { name: escapeHtml(row.student_name) })}</p>
          <p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
          <p>${et(lang, 'It works for {minutes} minutes. If you didn’t ask for it, someone may be trying to sign in your name: ignore this email and the hours stay unapproved.', { minutes: CODE_MINUTES })}</p>
          ${emailFooterHtml(lang)}`,
      })
      if (!sent.sent) {
        await query('UPDATE supervisor_verifications SET email_code_hash = NULL, email_code_sent_at = NULL WHERE token = $1', [token])
        return res.status(502).json({ error: 'We couldn’t send the code. Try again in a minute.' })
      }
    }
    return res.json({ ok: true, sentTo: maskEmail(row.supervisor_email) })
  } catch (error) {
    console.error('signoff code failed:', error)
    return res.status(500).json({ error: 'Could not send the code.' })
  }
})

// Withdrawing an approval from the receipt's link (#1780). Ahead of the
// /:token/:action route, which would read "withdraw" as a token.
async function withdrawRow(token) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(String(token || ''))) return null
  const { rows } = await query(
    `SELECT id, token, status, student_user_id, student_email, student_name, signer_name, supervisor_name, activity, hours, responded_at, withdraw_reason
       FROM supervisor_verifications WHERE withdraw_token_hash = $1`,
    [withdrawHash(token)],
  )
  return rows[0] || null
}

app.get('/api/verify-hours/withdraw/:token', withdrawLimiter, async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  res.set('Cache-Control', 'no-store')
  try {
    const row = await withdrawRow(req.params.token)
    if (!row) return res.status(404).json({ error: 'This link isn’t valid. Use the link in your receipt email.' })
    const tooLate = Date.now() - new Date(row.responded_at).getTime() > WITHDRAW_DAYS * 86_400_000
    return res.json({
      studentName: row.student_name,
      activity: row.activity,
      hours: Number(row.hours),
      status: row.status,
      approvedAt: row.responded_at,
      canWithdraw: row.status === 'approved' && !tooLate,
      tooLate: row.status === 'approved' && tooLate,
      withdrawDays: WITHDRAW_DAYS,
    })
  } catch (error) {
    console.error('withdraw read failed:', error)
    return res.status(500).json({ error: 'Could not load this approval.' })
  }
})

app.post('/api/verify-hours/withdraw/:token', withdrawLimiter, async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  try {
    const reason = cleanReason(req.body?.reason)
    const { rows: [row] } = await query(
      `UPDATE supervisor_verifications SET status = 'withdrawn', withdrawn_at = now(), withdraw_reason = $2
        WHERE withdraw_token_hash = $1 AND status = 'approved' AND responded_at > now() - make_interval(days => $3)
        RETURNING token, student_user_id, student_email, student_name, signer_name, supervisor_name, activity, hours`,
      [withdrawHash(String(req.params.token || '')), reason, WITHDRAW_DAYS],
    )
    if (!row) {
      const now = await withdrawRow(req.params.token)
      if (!now) return res.status(404).json({ error: 'This link isn’t valid. Use the link in your receipt email.' })
      if (now.status === 'withdrawn') return res.json({ status: 'withdrawn' })
      return res.status(410).json({ error: `Approvals can be withdrawn for ${WITHDRAW_DAYS} days. Contact the student’s school instead.` })
    }
    const who = row.signer_name || row.supervisor_name || 'Your supervisor'
    const note = `Your supervisor withdrew their approval${reason ? `: ${reason}` : '.'}`
    const { rows: logs } = await query(
      `UPDATE logs SET verification_status = 'rejected', review_note = $2 WHERE verification_token = $1 RETURNING id`,
      [row.token, note],
    )
    for (const l of logs) {
      emitHours('hours.rejected', l.id)
      recordLogEvent({ logId: l.id, event: 'rejected', byKind: 'supervisor', byName: who, note: `Withdrew their approval${reason ? ` · Reason: ${reason}` : ''}` })
    }
    if (row.student_user_id) {
      notify(row.student_user_id, {
        kind: 'hours_rejected',
        title: 'Your supervisor withdrew an approval',
        body: `${who} withdrew their approval of ${Number(row.hours)} hour(s) for “${row.activity}”.${reason ? ` They wrote: ${reason}` : ''}`,
        link: '/calendar',
      })
    }
    if (row.student_email && hasEmail() && !/@test\.com$/i.test(row.student_email)) {
      langOfEmail(row.student_email).then((lang) => sendEmail({
        to: row.student_email,
        subject: et(lang, 'Your supervisor withdrew an approval on VolunTrack'),
        html: `<p>${et(lang, '{who} withdrew their approval of the {hours} hour(s) you logged for “{activity}”, so they no longer count.', { who: `<strong>${escapeHtml(row.signer_name || row.supervisor_name || et(lang, 'Your supervisor'))}</strong>`, hours: `<strong>${escapeHtml(String(Number(row.hours)))}</strong>`, activity: escapeHtml(row.activity) })}</p>${reason ? `<p>${et(lang, 'They wrote: {text}', { text: `&ldquo;<em>${escapeHtml(reason)}</em>&rdquo;` })}</p>` : ''}<p>${et(lang, 'If this is a mistake, talk to your supervisor, then edit the entry and send a new link.')}</p>${emailFooterHtml(lang)}`,
      })).catch((error) => console.error('withdraw email failed:', error.message))
    }
    return res.json({ status: 'withdrawn' })
  } catch (error) {
    console.error('withdraw failed:', error)
    return res.status(500).json({ error: 'Could not withdraw the approval.' })
  }
})

// "This isn't me" (#1514): ahead of the approve/reject route below, which
// would read not-me as an action.
app.post('/api/verify-hours/:token/not-me', async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  try {
    const out = await markWrongPerson(req.params.token)
    if (out.error) return res.status(out.code).json({ error: out.error })
    return res.json({ status: out.status })
  } catch (error) {
    console.error('Not-me failed:', error)
    return res.status(500).json({ error: 'Could not update verification.' })
  }
})

app.post('/api/verify-hours/:token/:action', async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  try {
    const out = await decideVerification(req.params.token, req.params.action, req.body?.signature, req.auth?.sub || null, req.body?.skills, req.body?.note, {
      signerName: req.body?.signerName, attest: req.body?.attest === true, code: req.body?.code, reason: req.body?.reason,
      ip: req.ip, agent: req.get('user-agent'),
    })
    if (out.error) return res.status(out.code).json({ error: out.error, ...(out.needsEmailCode ? { needsEmailCode: true } : {}) })
    if (out.receipt) sendSignoffReceipt(out.receipt.email, [{ ...out.receipt, withdrawToken: out.withdrawToken }])
    return res.json({ status: out.status })
  } catch (error) {
    console.error('Update verification failed:', error)
    return res.status(500).json({ error: 'Could not update verification.' })
  }
})

// --- Supervisor inbox (#694) --------------------------------------------------
// One link per supervisor email listing every request still waiting for them
// (last LINK_DAYS, #1508), so they can approve them all with one signature. Made when
// a request is emailed and they have 2+ waiting. Only a hash of the link is
// kept; it lasts 30 days.
const INBOX_DAYS = 30
const inboxHash = (token) => createHash('sha256').update(`voluntrack-supervisor-inbox:${token}`).digest('hex')
const inboxLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })

async function pendingForSupervisor(email) {
  const { rows } = await query(
    `SELECT id, token, student_name, activity, hours::float8 AS hours, created_at
       FROM supervisor_verifications
      WHERE lower(supervisor_email) = lower($1) AND status = 'pending' AND created_at > now() - make_interval(days => $2)
      ORDER BY created_at`,
    [email, LINK_DAYS],
  )
  return rows
}

// A new inbox link for this supervisor when 2+ requests wait, else null.
async function supervisorInboxUrl(email, appUrl) {
  if (!hasDatabase() || !email) return null
  const waiting = await pendingForSupervisor(email)
  if (waiting.length < 2) return null
  const token = generateToken()
  await query(
    `INSERT INTO supervisor_inbox_links (token_hash, email, expires_at) VALUES ($1, lower($2), now() + make_interval(days => $3))`,
    [inboxHash(token), email, INBOX_DAYS],
  )
  return { url: `${new URL(appUrl).origin}/supervisor-inbox/${token}`, count: waiting.length }
}

async function inboxEmail(token) {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(String(token || ''))) return null
  const { rows } = await query('SELECT email FROM supervisor_inbox_links WHERE token_hash = $1 AND expires_at > now()', [inboxHash(token)])
  return rows[0]?.email || null
}

app.get('/api/supervisor-inbox/:token', inboxLimiter, async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  res.set('Cache-Control', 'no-store')
  try {
    const email = await inboxEmail(req.params.token)
    if (!email) return res.status(404).json({ error: 'This link has expired. Use the link in your newest email.' })
    const rows = await pendingForSupervisor(email)
    return res.json({ requests: rows.map((r) => ({ id: r.id, studentName: r.student_name, activity: r.activity, hours: r.hours, createdAt: r.created_at })) })
  } catch (error) {
    console.error('supervisor inbox read failed:', error)
    return res.status(500).json({ error: 'Could not load the requests.' })
  }
})

// POST { signature, approve: [ids], reject: [ids] } — one signature covers
// every approval; each request is decided exactly like its own link.
app.post('/api/supervisor-inbox/:token', inboxLimiter, async (req, res) => {
  if (!hasDatabase()) return res.status(404).json({ error: 'Not available.' })
  try {
    const email = await inboxEmail(req.params.token)
    if (!email) return res.status(404).json({ error: 'This link has expired. Use the link in your newest email.' })
    const approve = Array.isArray(req.body?.approve) ? req.body.approve.map(String) : []
    const reject = Array.isArray(req.body?.reject) ? req.body.reject.map(String) : []
    if (approve.length + reject.length === 0) return res.status(400).json({ error: 'Choose at least one request.' })
    if (approve.length > 0 && !isSignatureImage(req.body?.signature)) return res.status(400).json({ error: 'A signature is required to approve these hours.' })
    if (approve.length > 0 && !cleanSignerName(req.body?.signerName)) return res.status(400).json({ error: 'Type your full name to approve these hours.' })
    if (approve.length > 0 && req.body?.attest !== true) return res.status(400).json({ error: 'Tick the box to confirm you supervised this work.' })
    // The inbox link was emailed to this address, which proves it (#1780).
    const checks = { signerName: req.body?.signerName, attest: req.body?.attest === true, ip: req.ip, agent: req.get('user-agent'), emailProven: true }
    const receipts = []
    const mine = new Map((await pendingForSupervisor(email)).map((r) => [r.id, r.token]))
    let approved = 0
    let rejected = 0
    for (const id of approve) {
      if (!mine.has(id)) continue
      const out = await decideVerification(mine.get(id), 'approve', req.body.signature, req.auth?.sub || null, [], null, checks)
      if (out.status === 'approved') approved += 1
      if (out.receipt) receipts.push({ ...out.receipt, withdrawToken: out.withdrawToken })
    }
    for (const id of reject) {
      if (!mine.has(id) || approve.includes(id)) continue
      const out = await decideVerification(mine.get(id), 'reject', null, req.auth?.sub || null, [], null, checks)
      if (out.status === 'rejected') rejected += 1
    }
    if (receipts.length) sendSignoffReceipt(email, receipts)
    return res.json({ ok: true, approved, rejected })
  } catch (error) {
    console.error('supervisor inbox decide failed:', error)
    return res.status(500).json({ error: 'Could not save your decisions.' })
  }
})

// The supervisor account (#1801) decides through the same helpers as the inbox.
setSupervisorDeps({ pendingForSupervisor, decideVerification, sendSignoffReceipt })

// 404 handler for unknown routes
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

// Creates an admin account on boot from env so there is always a way in.
// No-op when the DB or admin env vars are missing, or the admin already exists.
async function seedAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()
  const password = String(process.env.ADMIN_PASSWORD || '')
  if (!hasDatabase() || !email || !password) return
  const hash = await hashPassword(password)
  const existing = await query('SELECT 1 FROM users WHERE email = $1', [email])
  if (existing.rowCount > 0) {
    await query(
      'UPDATE users SET role = $1, name = $2, password_hash = $3 WHERE email = $4',
      ['admin', 'Admin', hash, email],
    )
    console.log(`Updated admin account: ${email}`)
    return
  }
  await query(
    `INSERT INTO users (id, role, name, email, password_hash)
     VALUES ($1, 'admin', $2, $3, $4)`,
    [uid('usr'), 'Admin', email, hash],
  )
  console.log(`Seeded admin account: ${email}`)
}

async function start() {
  warnIfWeakJwtSecret()
  if (hasDatabase() && !isProd && !isLocalDatabaseUrl()) {
    console.warn('\n⚠️  WARNING: this local server is using a database that is not on this machine —')
    console.warn('   probably the live one. Accounts and data you create now are real, on the live site.')
    console.warn('   Point DATABASE_URL in .env at a local Postgres for development (see .env.example).\n')
  }
  if (hasDatabase()) {
    // Retries by itself if the database is down right now (server/dbInit.js).
    await initDatabaseWithRetry({
      init: async () => {
        await initSchema()
        await seedAdmin()
        await seedMonitor()
        await loadEmailOverrides()
        // Founding club numbers (#1461) for schools that joined before this ran.
        await fillFoundingNumbers().catch((e) => console.error('founding club numbers failed:', e.message))
      },
      // Start-up jobs that failed while the database was down.
      onReady: async () => {
        refreshWebhookQueue()
        runTrialJob().catch((e) => console.error('end trials after database came back failed:', e.message))
      },
    })
  } else {
    console.log('DATABASE_URL not set — running in email-only mode (no accounts API).')
  }

  app.listen(port, () => {
    console.log(`Backend server listening at http://localhost:${port}`)
    // After listen(), so the first self-ping can't arrive before we can answer it.
    startKeepAwake()
    // Webhook retries (#622), every minute.
    startWebhookWorker()
    // Wallet cards that update themselves (#730), every 15 minutes.
    startWalletUpdates()
    // Scheduled announcements (#1237), every minute.
    startAnnouncementScheduler()
    // Admin time off (#1243): away mode on and off with approved days, every 10 minutes.
    startLeaveScheduler()
    // Admin meeting reminders (#1251): a day and 15 minutes before, every minute.
    startMeetingReminders()
    // Help desk roster (#1268): shift reminders and no-cover warnings, every minute.
    startRosterReminders()
    // Invoice reminders (#1269): 3 days before, on the day, 7 days after; hourly (and daily from Actions).
    startInvoiceReminders()
    // Free-trial reminders and endings missed while the server slept (#892, #894); the hourly run is
    // .github/workflows/end-trials.yml.
    if (hasDatabase()) runTrialJob().catch((e) => console.error('end trials at start failed:', e.message))
  })
}

start()
