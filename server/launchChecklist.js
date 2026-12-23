// Launch checklist (#1492): what must work before launch day, as green /
// amber / red items with what to do. `buildChecklist()` is pure (facts in,
// items out) so tests/launchChecklist.test.js can check it; the route in
// server/routes/adminLaunch.js gathers the facts. Only yes/no ever leaves
// here, never a key's value.

export const LAUNCH_DATE = '2027-02-28'

/** Whole days from `today` (YYYY-MM-DD) to launch; negative once it's past. */
export function daysToLaunch(today) {
  const d = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
  return Math.round((d(LAUNCH_DATE) - d(today)) / 86400000)
}

const item = (id, group, label, status, detail, fix = '') => ({ id, group, label, status, detail, fix })

export function buildChecklist(f) {
  const ok = (b) => (b ? 'ok' : 'fail')
  return [
    item('database', 'Site', 'Database answers', ok(f.database), f.database ? 'The database answered just now.' : 'The database didn’t answer.', 'Check Neon (compute quota) and DATABASE_URL on Render.'),
    item('maintenance', 'Site', 'Maintenance mode is off', f.maintenanceOn ? 'fail' : 'ok', f.maintenanceOn ? 'Maintenance mode is on: nobody can save anything.' : 'Off.', 'Admin → System → Maintenance.'),
    item('incidents', 'Site', 'No open incidents', f.openIncidents ? 'warn' : 'ok', f.openIncidents ? `${f.openIncidents} open incident${f.openIncidents === 1 ? '' : 's'}.` : 'None open.', 'Admin → System → Incidents.'),
    item('live-check', 'Site', 'Live-check robot passed recently',
      f.liveCheck == null ? 'warn' : f.liveCheck.ok && f.liveCheck.hoursAgo <= 12 ? 'ok' : f.liveCheck.ok ? 'warn' : 'fail',
      f.liveCheck == null ? 'No run recorded yet.' : `Last run ${Math.round(f.liveCheck.hoursAgo)} h ago: ${f.liveCheck.ok ? 'passed' : 'failed'}.`,
      'Admin → System → Incidents → Live checks; it runs every 6 hours from GitHub Actions.'),
    item('sitemap', 'Site', 'Sitemap and robots.txt are up',
      f.sitemapPages > 0 && f.robots ? 'ok' : 'fail',
      f.sitemapPages > 0 ? `${f.sitemapPages} pages in the sitemap${f.robots ? ', robots.txt found' : ', robots.txt missing'}.` : 'The sitemap couldn’t be read.',
      'Check the last “Deploy frontend (Vercel)” run and VITE_SITE_URL.'),
    item('email', 'Email', 'Email can send', f.emailConfigured && f.emailOk !== false ? 'ok' : 'fail',
      !f.emailConfigured ? 'No email provider is set.' : f.emailOk === false ? `The ${f.emailProvider || 'email'} check failed.` : `Sending with ${f.emailProvider === 'brevo' ? 'Brevo' : f.emailProvider || 'the provider'}.`,
      'Admin → System → Email, or BREVO_API_KEY on Render.'),
    item('email-webhook', 'Email', 'Delivery tracking is on', f.brevoWebhook ? 'ok' : 'warn', f.brevoWebhook ? 'Bounces and spam reports are recorded.' : 'BREVO_WEBHOOK_SECRET isn’t set.', 'Set BREVO_WEBHOOK_SECRET on Render and the Brevo webhook.'),
    item('stripe', 'Payments', 'Card payments', f.stripe ? 'ok' : 'warn', f.stripe ? 'Stripe keys are set.' : 'Waiting for the Stripe keys; schools can still pay by bank transfer.', 'Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET on Render (#899).'),
    item('captcha', 'Security', 'CAPTCHA on sign-in and sign-up', f.turnstile ? 'ok' : 'fail', f.turnstile ? 'Cloudflare Turnstile is on.' : 'TURNSTILE_SECRET_KEY isn’t set, so bots aren’t stopped.', 'Set TURNSTILE_SECRET_KEY on Render and VITE_TURNSTILE_SITE_KEY on Vercel.'),
    item('keys', 'Security', 'Sign-in and signing keys', f.jwt && f.encryption && f.transcript ? 'ok' : 'fail',
      [!f.jwt && 'JWT_SECRET', !f.encryption && 'APP_ENCRYPTION_KEY', !f.transcript && 'TRANSCRIPT_SIGNING_KEY'].filter(Boolean).join(', ') ? `Missing: ${[!f.jwt && 'JWT_SECRET', !f.encryption && 'APP_ENCRYPTION_KEY', !f.transcript && 'TRANSCRIPT_SIGNING_KEY'].filter(Boolean).join(', ')}.` : 'JWT_SECRET, APP_ENCRYPTION_KEY and TRANSCRIPT_SIGNING_KEY are set.',
      'Set the missing ones on Render.'),
    item('cron', 'Security', 'Scheduled jobs key', f.cron ? 'ok' : 'fail', f.cron ? 'CRON_SECRET is set, so the daily jobs run.' : 'CRON_SECRET isn’t set: reminders and summaries won’t run.', 'Set CRON_SECRET on Render and as a GitHub secret.'),
    item('test-accounts', 'Accounts', 'Live test accounts', f.testAccounts >= f.testAccountsTotal ? 'ok' : 'warn', `${f.testAccounts} of ${f.testAccountsTotal} exist.`, 'Admin → System → Test accounts makes them, or npm run seed:live-test-accounts.'),
    item('app-review', 'Accounts', 'App Store reviewer account', f.appReview ? 'ok' : 'warn', f.appReview ? 'appreview@test.com exists.' : 'appreview@test.com is missing.', 'Needed before sending the apps for review (#228).'),
  ]
}

/** Counts by status, for the summary line. */
export function checklistSummary(items) {
  return items.reduce((s, i) => ({ ...s, [i.status]: (s[i.status] || 0) + 1 }), { ok: 0, warn: 0, fail: 0 })
}
