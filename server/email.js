import nodemailer from 'nodemailer'
import { paymentReference } from '../src/lib/paymentReference.js'
import { escapeHtml } from './html.js'
import { serviceRecordPdf, certificatePdf, twelveHour } from './serviceRecordPdf.js'
import { et, emailLang, emailDate, DATE_LOCALES } from './emailStrings.js'
import { languageForEmail, etn } from './adminEmailLang.js'
import { takeEmailBudget, emailBudgetLimits } from './emailBudget.js'
import { csvCell } from '../src/lib/csv.js'
import { recordEmail, scrubSubject } from './emailLog.js'
import { isChildEmail } from './childAccounts.js'
import { asciiAddress, isTestAddress } from './inputSafety.js'

// Two ways out, picked at send time by which env vars are set.
//
// BREVO_API_KEY is the production path: Render's free instances block outbound
// SMTP (ports 25/465/587), so Gmail SMTP cannot work there at all — connections
// hang with no error. Brevo posts over HTTPS, which is not blocked. It verifies
// a single sender address rather than a whole domain, which is what lets us
// send as an @gmail.com address while VolunTrack has no domain of its own.
//
// SMTP stays as the fallback so local development keeps working with the
// credentials already in .env, and so a future move to a verified domain is a
// config change rather than a rewrite. See #205.
const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email'

// Keys an admin set in Admin → Settings (server/emailSettings.js). Each one,
// when present, wins over its env var, so a revoked key can be swapped without
// a redeploy. Held in memory because every reader below is synchronous.
let overrides = { brevoKey: null, smtpPassword: null }

function brevoKey() {
  return overrides.brevoKey || process.env.BREVO_API_KEY || null
}

function smtpPassword() {
  return overrides.smtpPassword || process.env.EMAIL_PASSWORD || null
}

// The address every message is sent as. Brevo rejects a sender it has not had
// verified, so this must match what was verified in the Brevo dashboard.
function fromAddress() {
  return process.env.EMAIL_FROM || process.env.EMAIL_USER || null
}

// Where a reply goes. Brevo can't send as an @gmail.com address (Gmail's DMARC
// policy), so it swaps the sender for its own brevosend.com address, and a
// reply would land there instead of in our inbox. EMAIL_REPLY_TO can point
// replies elsewhere; by default they go back to the address we send as.
function replyToAddress() {
  return process.env.EMAIL_REPLY_TO || fromAddress()
}

let transport = null
function smtpTransport() {
  const host = process.env.EMAIL_HOST
  const user = process.env.EMAIL_USER
  const pass = smtpPassword()
  if (!host || !user || !pass) return null
  if (!transport) {
    transport = nodemailer.createTransport({
      host,
      port: Number(process.env.EMAIL_PORT || 587),
      secure: process.env.EMAIL_SECURE === 'true',
      auth: { user, pass },
      // Pin the connection to IPv4. smtp.gmail.com publishes both A and AAAA
      // records, Node prefers the AAAA, and Render's instances have no IPv6
      // route out — so every send failed with
      // `connect ENETUNREACH 2607:f8b0:...:587` and no fallback to the A
      // record. Nothing in the app's own config revealed this: the health
      // endpoint reported email as configured, because the env vars were all
      // set, while not one message could leave the box. See #205.
      family: 4,
      // Without these a blocked port doesn't error — it hangs. That is exactly
      // what happened on Render: a send sat for 90s and the caller gave up
      // before anything was logged. Fail in seconds and say so instead.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  }
  return transport
}

export function hasEmail() {
  if (brevoKey() && fromAddress()) return true
  return Boolean(process.env.EMAIL_HOST && process.env.EMAIL_USER && smtpPassword())
}

// Which provider sendEmail() would use and where each key comes from — never
// the keys themselves. Mirrors the branch order in sendEmail().
export function emailStatus() {
  const brevo = { env: Boolean(process.env.BREVO_API_KEY), override: Boolean(overrides.brevoKey) }
  const smtp = { env: Boolean(process.env.EMAIL_PASSWORD), override: Boolean(overrides.smtpPassword) }
  let provider = null
  if (brevoKey() && fromAddress()) provider = 'brevo'
  else if (smtpTransport()) provider = 'smtp'
  return { provider, brevo, smtp }
}

// Real SMTP reachability, not just "the env vars are set": transport.verify()
// connects and authenticates without sending a message. /api/status/health is
// public, so the probe is throttled to one per interval process-wide — however
// often the endpoint is hit, we open at most one SMTP connection per window.
const EMAIL_CHECK_INTERVAL_MS = 5 * 60 * 1000
const emailHealth = { ok: null, consecutiveFailures: 0, errorCode: null, checkedAt: 0 }
let emailCheckInFlight = null
// Bumped whenever the keys change, so a probe that started with the old key
// can't record its result over the new key's.
let keyGeneration = 0

// Swaps in admin-set keys and forgets everything derived from the old ones: the
// cached SMTP transport (it holds the password it was built with) and the
// health result, so the next check probes the new key instead of waiting out
// the interval.
export function setEmailOverrides(next = {}) {
  overrides = { brevoKey: next.brevoKey || null, smtpPassword: next.smtpPassword || null }
  transport = null
  keyGeneration += 1
  emailCheckInFlight = null
  Object.assign(emailHealth, { ok: null, consecutiveFailures: 0, errorCode: null, checkedAt: 0 })
}

// Last known result; ok is null until the first probe finishes.
export function emailHealthSnapshot() {
  return { ...emailHealth }
}

// Reaches whichever provider is configured, without sending a message: Brevo's
// /account is a cheap authenticated GET, and nodemailer's verify() opens and
// authenticates an SMTP connection. Both answer the question the SMTP-only
// version could not — "can this box actually deliver mail right now" — which is
// what let a completely dead email setup report itself healthy. See #205.
function probeProvider() {
  const key = brevoKey()
  if (key) {
    return fetch('https://api.brevo.com/v3/account', {
      headers: { 'api-key': key, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    }).then((res) => {
      if (!res.ok) {
        const error = new Error(`Brevo account check returned ${res.status}`)
        error.code = res.status === 401 ? 'EAUTH' : 'EPROVIDER'
        throw error
      }
    })
  }
  const t = smtpTransport()
  return t ? t.verify() : null
}

// Starts a probe if one is due and returns its promise (resolving to the new
// snapshot), or null when no provider is configured or a probe ran recently.
export function refreshEmailHealth() {
  if (emailCheckInFlight) return null
  if (Date.now() - emailHealth.checkedAt < EMAIL_CHECK_INTERVAL_MS) return null
  const probe = probeProvider()
  if (!probe) return null

  emailHealth.checkedAt = Date.now()
  const generation = keyGeneration
  const inFlight = probe
    .then(() => {
      if (generation !== keyGeneration) return
      emailHealth.ok = true
      emailHealth.consecutiveFailures = 0
      emailHealth.errorCode = null
    })
    .catch((error) => {
      if (generation !== keyGeneration) return
      console.error('Email health check failed:', error.message)
      emailHealth.ok = false
      emailHealth.consecutiveFailures += 1
      // Only nodemailer's short code (EAUTH, ETIMEDOUT, …) is kept — the full
      // message can echo server responses and ends up on the public /status page.
      emailHealth.errorCode = /^[A-Z_]{2,32}$/.test(error.code || '') ? error.code : null
    })
    .then(() => emailHealthSnapshot())
    .finally(() => { if (emailCheckInFlight === inFlight) emailCheckInFlight = null })
  emailCheckInFlight = inFlight
  return inFlight
}

// Strip CR/LF so a caller-supplied value can't forge extra log lines when
// interpolated into a log message. The replacement must be the empty string
// for CodeQL to recognize this as a log-injection sanitizer.
export function forLog(value) {
  return String(value).replace(/\n|\r/g, '')
}

// Appended to every automated email (this repo has no monitored reply
// inbox) so recipients know where to actually go for help. Falls back to
// the live production URL rather than a bare "/contact" path, which would
// be unclickable outside a browser tab already on the site.
function contactLink() {
  return `${process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app'}/contact`
}

// `lang` ('en' | 'es', see server/emailStrings.js) is for emails that are
// rendered in the recipient's language; everything else gets English.
// Every email ends with a sign-off ("Thanks, / The VolunTrack team"), in the
// reader's language when the footer knows it. SIGNOFF_MARK lets sendEmail()
// tell whether an email already has one and add the English one if not.
const SIGNOFF_MARK = '<!--vt-signoff-->'
export function emailSignoffHtml(lang = 'en') {
  return `${SIGNOFF_MARK}<p>${et(lang, 'Thanks,')}<br>${et(lang, 'The VolunTrack team')}</p>`
}

export function emailFooterHtml(lang = 'en') {
  const link = contactLink()
  return `${emailSignoffHtml(lang)}<p>${et(lang, "This is an automated message — please don't reply to this email. Contact us if you run into any problems: {link}", { link: `<a href="${link}">${link}</a>` })}</p>`
}

export function emailFooterText() {
  return `Thanks,\nThe VolunTrack team\n\nThis is an automated message — please don't reply to this email. Contact us if you run into any problems: ${contactLink()}`
}

const BILLING_PERIOD_LABELS = { monthly: '/ month', yearly: '/ year', one_time: 'one-time' }

// Renders the admin's bank details ("how to pay us") as a small block, always
// paired with the customer's account code so they know what to put in the
// transfer reference. Returns '' when the admin hasn't filled anything in, so
// callers can drop it straight into a template array.
export function paymentInstructionsHtml(instructions, accountCode, lang = 'en') {
  if (!instructions) return ''
  const t = (text) => et(lang, text)
  const rows = [
    [t('Bank'), instructions.bankName],
    [t('Account name'), instructions.accountName],
    [t('Account number'), instructions.accountNumber],
    [t('Routing number'), instructions.routingNumber],
    ['SWIFT/BIC', instructions.swift],
  ].filter(([, value]) => Boolean(value))
  // Checked before the reference row is added: that row falls back to the
  // account code, which is always set, and would otherwise render a lone
  // "How to pay" heading for an admin who has configured nothing.
  if (rows.length === 0 && !instructions.notes && !instructions.reference) return ''
  // The customer's own Account ID, filled in (#1479).
  const ref = paymentReference(instructions.reference, accountCode)
  rows.push([t('Payment reference'), ref.value, ref.note])
  return [
    `<h3 style="margin-bottom:4px">${t('How to pay')}</h3>`,
    rows.length ? `<table cellpadding="4" cellspacing="0">` : '',
    ...rows.map(([label, value, note]) => `<tr><td><strong>${escapeHtml(label)}</strong></td><td>${escapeHtml(String(value))}${note ? `<br><span style="font-size:12px;color:#6b7280">${escapeHtml(note)}</span>` : ''}</td></tr>`),
    rows.length ? `</table>` : '',
    instructions.notes ? `<p>${escapeHtml(instructions.notes).replace(/\n/g, '<br>')}</p>` : '',
  ].join('')
}

// Builds the HTML body for a payment-request email: recipient name, optional
// amount owed, the due date on file (if any), free-text payment instructions
// from the admin, and (for schools, which have a self-service confirmation
// flow) a link back to the dashboard where they submit their bank
// confirmation number. Shared by school and organization notify routes.
/** "/ month" etc. in the reader's language (#1851). */
export function billingPeriodLabel(period, lang = 'en') {
  return BILLING_PERIOD_LABELS[period] ? et(lang, BILLING_PERIOD_LABELS[period]) : ''
}

export function paymentNoticeHtml({ recipientName, entityLabel = 'school', accountCode, amount, billingPeriod, dueDate, message, includeDashboardLink = true, paymentInstructions, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const dashboardLink = `${process.env.FRONTEND_URL || ''}/school/dashboard/setup/billing`
  const dueDateStr = dueDate ? new Date(dueDate).toLocaleDateString(DATE_LOCALES[emailLang(lang)], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : null
  const periodLabel = billingPeriodLabel(billingPeriod, lang)
  return [
    `<p>${t('Hi {name},', { name: escapeHtml(recipientName) })}</p>`,
    `<p>${entityLabel === 'organization' ? t('This is a payment notice for your organization’s VolunTrack account.') : t('This is a payment notice for your school’s VolunTrack account.')}</p>`,
    `<table cellpadding="4" cellspacing="0">`,
    accountCode ? `<tr><td><strong>${t('Account ID')}</strong></td><td>${escapeHtml(accountCode)}</td></tr>` : '',
    amount ? `<tr><td><strong>${t('Amount owed')}</strong></td><td>${escapeHtml(amount)}${periodLabel ? ' ' + escapeHtml(periodLabel) : ''}</td></tr>` : '',
    dueDateStr ? `<tr><td><strong>${t('Due date')}</strong></td><td>${dueDateStr}</td></tr>` : '',
    `</table>`,
    `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`,
    paymentInstructionsHtml(paymentInstructions, accountCode, lang),
    includeDashboardLink ? `<p>${t('Once payment is complete, submit your bank confirmation or reference number from your school dashboard: {link}', { link: `<a href="${dashboardLink}">${dashboardLink}</a>` })}</p>` : '',
    emailFooterHtml(lang),
  ].join('')
}

// The payment notice for one school or organization, shared by sending it and
// by the admin's preview (#942), so the two can't drift apart. `entity` is the
// row; an amount typed by the admin overrides its saved price.
export function paymentNoticeEmail({ entity, entityLabel, includeDashboardLink, paymentInstructions, message, amount, billingPeriod, lang = 'en' }) {
  return {
    subject: et(lang, 'Payment notice from VolunTrack'),
    html: paymentNoticeHtml({
      lang,
      recipientName: entity.name,
      entityLabel,
      includeDashboardLink,
      accountCode: entity.account_code,
      paymentInstructions,
      amount: amount || entity.price_amount,
      billingPeriod: amount ? billingPeriod : entity.price_period,
      dueDate: entity.payment_due_date,
      message: message.trim(),
    }),
  }
}

// The invite to set up a school or organization account (admin or an
// organization sends it), in the invitee's language (#1851).
export function setupInviteEmail({ kind, name, link, days, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const org = kind === 'organization'
  return {
    subject: org ? t('You’re invited to set up your organization on VolunTrack') : t('You’re invited to set up your school on VolunTrack'),
    html: `<p>${org
      ? t('{name} has been invited to join VolunTrack. Click the link below to finish setting up your organization account — choose your password, then add your schools.', { name: escapeHtml(name) })
      : t('{name} has been invited to join VolunTrack. Click the link below to finish setting up your school account — choose your password and school code.', { name: escapeHtml(name) })}</p><p><a href="${link}">${link}</a></p><p>${t('This link expires in {days} days.', { days })}</p>${emailFooterHtml(lang)}`,
  }
}

// An admin announcement (#290) — deliberately not the payment template: no
// amounts, bank details or "payment notice" wording.
export function announcementHtml({ recipientName, title, message, dashboardPath, fromName, lang = 'en' }) {
  const t = (text, vars) => et(lang, text, vars)
  const link = `${process.env.FRONTEND_URL || ''}${dashboardPath}`
  return [
    `<p>${recipientName ? t('Hi {name},', { name: escapeHtml(recipientName) }) : t('Hi there,')}</p>`,
    fromName ? `<p style="color:#666;font-size:13px">${t('A message from {name}', { name: escapeHtml(fromName) })}</p>` : '',
    `<h2 style="margin-bottom:4px">${escapeHtml(title)}</h2>`,
    `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`,
    `<p>${t('You’ll also see this on your dashboard: {link}', { link: `<a href="${link}">${link}</a>` })}</p>`,
    emailFooterHtml(lang),
  ].join('')
}

// Fire-and-log: a failed send should never break the admin/school flow that
// triggered it — admin_notifications already gives an in-app fallback.
// `unsubscribeUrl` adds the List-Unsubscribe headers Gmail and Yahoo show as a
// one-click "Unsubscribe" by the sender name. The URL must stop the emails on
// a bare POST (RFC 8058) and only show a confirm page on GET.
// `attachments` are { name, content } with content as a string or Buffer.
// One warning a day to the admin once 80% of the daily email budget is used.
function warnAdminEmailBudget(sent) {
  const to = process.env.ADMIN_EMAIL
  if (!to) return
  const { limit, reserve, bulkCap } = emailBudgetLimits()
  sendEmail({
    to,
    priority: 'high',
    subject: `VolunTrack has sent ${sent} of ${limit} emails today`,
    html: `<p>VolunTrack has sent <strong>${sent}</strong> emails today (UTC). Brevo's daily limit is about <strong>${limit}</strong>.</p>
<p>From ${bulkCap}, scheduled emails (digests, nudges, alerts) wait; from ${limit - reserve}, other routine emails wait until tomorrow, and the last ${reserve} are kept for sign-up and sign-in codes, password resets and parent approvals.</p>
<p>If this keeps happening, raise the limit by moving to a paid Brevo plan and set <code>EMAIL_DAILY_LIMIT</code> on Render to match.</p>`,
  }).catch(() => {})
}

// Arabic emails (#836) read right to left. Decided from the text itself, so
// no caller has to pass the language: when most of the letters (tags removed)
// are Arabic, the body is wrapped in a dir="rtl" block. An English email that
// only quotes an Arabic name stays left to right.
export function withTextDirection(html) {
  if (!html) return html
  // [^<>] (not [^>]) keeps this linear: a run of '<' with no '>' can't make
  // each one rescan the rest of the string (CodeQL #42). Capped for the same reason.
  const text = String(html || '').slice(0, 200000).replace(/<[^<>]*>/g, ' ')
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length
  const latin = (text.match(/[A-Za-z]/g) || []).length
  return arabic > latin ? `<div dir="rtl" style="direction:rtl;text-align:right">${html}</div>` : html
}

// Every send is noted in the email check (#1162), whatever the outcome.
export async function sendEmail(message) {
  // A parent-made child account has no inbox (#1372): never send there.
  if (isChildEmail(message?.to)) return { sent: false, skipped: true }
  // Never to an address with non-ASCII letters (#1398). Lower-casing turns
  // some of them into plain ones (the Kelvin sign K into k), so a look-up by
  // the lower-cased address can find someone else's account while the email
  // goes to the look-alike address the caller typed. Accounts use plain ones.
  if (!asciiAddress(message?.to)) {
    console.warn(`Not sent to a non-ASCII address: ${forLog(message?.subject)}`)
    return { sent: false, skipped: true, error: 'Address has non-ASCII characters' }
  }
  // Never to the @test.com fixtures (test.com is someone else's domain).
  // Outside production the subject, which carries any code, goes to the
  // server log so local sign-up and sign-in still work; it counts as sent.
  if (isTestAddress(message?.to)) {
    const subject = process.env.NODE_ENV === 'production' ? scrubSubject(message?.subject) : String(message?.subject || '')
    console.log(`[test address] not emailed (@test.com): ${forLog(subject)}`)
    return { sent: true, logged: true }
  }
  const result = await deliverEmail(message)
  recordEmail(message?.to, message?.subject, result)
  return result
}

// A sender name like "Lincoln High via VolunTrack" and a reply-to address
// (Dec 21, 2026): emails sent for a school show who they're from and replies
// reach the adviser. Only our own address ever sends; the name is cleaned of
// line breaks and quotes, and a reply-to must be a plain email address.
export function senderName(name) {
  const clean = String(name || '').replace(/[\r\n"<>\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  return clean ? `${clean} via VolunTrack` : 'VolunTrack'
}
function cleanReplyTo(address) {
  const a = String(address || '').trim()
  return /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[^\s@<>"(),;:\\]+$/.test(a) && a.length <= 254 ? a : null
}

async function deliverEmail({ to, subject, html, unsubscribeUrl, attachments, priority = 'normal', fromName, replyTo: replyToFor }) {
  const name = fromName ? senderName(fromName) : 'VolunTrack'
  const replyTo = cleanReplyTo(replyToFor) || replyToAddress()
  // An email built without the standard footer still signs off.
  if (typeof html === 'string' && !html.includes(SIGNOFF_MARK)) html = `${html}${emailSignoffHtml('en')}`
  html = withTextDirection(html)
  const from = fromAddress()
  const key = brevoKey()
  // Daily budget (#775, server/emailBudget.js): only for Brevo, whose free
  // plan stops at ~300 a day. Bulk mail (priority 'low') stops at 60%,
  // routine mail near the limit; codes and resets ('high') keep the reserve.
  if (key && from) {
    const budget = await takeEmailBudget(priority)
    if (!budget.ok) {
      console.warn(`Daily email limit reached — not sent today: ${forLog(subject)}`)
      return { sent: false, deferred: true, error: 'Daily email limit reached' }
    }
    if (budget.warn) warnAdminEmailBudget(budget.sent)
  }
  const headers = unsubscribeUrl
    ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : undefined

  if (key && from) {
    try {
      const res = await fetch(BREVO_ENDPOINT, {
        method: 'POST',
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: from, name },
          replyTo: { email: replyTo },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          ...(headers ? { headers } : {}),
          ...(attachments?.length
            ? { attachment: attachments.map((a) => ({ name: a.name, content: Buffer.from(a.content).toString('base64') })) }
            : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        // Brevo puts the reason in the body (unverified sender, over quota, bad
        // key). Log it — this is the one place that says why mail stopped.
        const detail = await res.text().catch(() => '')
        console.error(`Brevo send failed: ${res.status} ${forLog(detail.slice(0, 200))}`)
        return { sent: false, error: `Brevo returned ${res.status}` }
      }
      const data = await res.json().catch(() => ({}))
      return { sent: true, id: data.messageId }
    } catch (error) {
      console.error('Brevo send failed:', error.message)
      return { sent: false, error: error.message }
    }
  }

  const t = smtpTransport()
  if (!t) {
    console.log(`[dev] No email provider configured (BREVO_API_KEY, or EMAIL_HOST/EMAIL_USER/EMAIL_PASSWORD) — would have emailed ${forLog(to)}: ${forLog(subject)}`)
    return { sent: false }
  }
  try {
    const info = await t.sendMail({
      from: { name, address: from }, to, replyTo, subject, html,
      ...(headers ? { headers } : {}),
      ...(attachments?.length ? { attachments: attachments.map((a) => ({ filename: a.name, content: a.content })) } : {}),
    })
    return { sent: true, id: info.messageId }
  } catch (error) {
    console.error('SMTP send failed:', error.message)
    return { sent: false, error: error.message }
  }
}

// Welcome email (#534), one per role, each with a single first step. Shared by
// every signup path (student/volunteer/parent, school or club, organization)
// so the greeting stays consistent no matter how someone joins.
export function welcomeEmailContent({ name, role, schoolPin = null, plan = null, language = null }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const site = (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
  const button = (href, label) => `<p><a href="${href}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#2e7d32;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(label)}</a></p>`
  const hi = `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>`
  // The sign-off comes from the footer sendWelcomeEmail adds (emailSignoffHtml).
  const sign = ''

  if (role === 'school') {
    const club = plan === 'club'
    return {
      subject: club ? t('Your free VolunTrack club is ready') : t('Your VolunTrack school account is ready'),
      html: `${hi}
<p>${club ? t('Your free club is set up.') : t('Your school account is set up.')} ${t('The next step is getting students on board, and it takes about five minutes.')}</p>
<p>${schoolPin
    ? t('Your dashboard has a <strong>starter kit</strong>: a join link (students can also type the code <strong>{code}</strong>), a QR code, a printable flyer in English and Spanish, and messages ready to paste into email or Google Classroom.', { code: escapeHtml(schoolPin) })
    : t('Your dashboard has a <strong>starter kit</strong>: a join link, a QR code, a printable flyer in English and Spanish, and messages ready to paste into email or Google Classroom.')}</p>
${button(`${site}/school/dashboard/students/add`, t('Open your starter kit'))}
<p>${t('Then set your hour requirement under School setup → Requirements, so students can see how close they are.')}${club ? ` ${t('A free club can have up to 50 students. For more, use <strong>Upgrade to a school plan</strong> on your dashboard or <a href="{link}">contact us</a>.', { link: `${site}/contact?topic=school` })}` : ''}</p>
${sign}`,
    }
  }
  if (role === 'org') {
    return {
      subject: t('Your VolunTrack organization is ready'),
      html: `${hi}
<p>${t('Your organization account is set up. Start by adding your first school: you send the invite, and the school finishes setting itself up.')}</p>
${button(`${site}/organization/dashboard`, t('Add your first school'))}
<p>${t('Once you have two or more schools, your dashboard compares them side by side.')}</p>
${sign}`,
    }
  }
  if (role === 'parent') {
    return {
      subject: t('Welcome to VolunTrack'),
      html: `${hi}
<p>${t('Welcome! To follow your student’s volunteer hours, ask them for a <strong>family link code</strong>: they make one in VolunTrack under Settings → Family. Then enter it in your Settings.')}</p>
${button(`${site}/settings`, t('Enter a link code'))}
<p>${t('You’ll see the hours they log from then on, and you can get a short weekly summary by email.')}</p>
${sign}`,
    }
  }
  // student, volunteer
  return {
    subject: t('Welcome to VolunTrack!'),
    html: `${hi}
<p>${t('Welcome! The best time to log volunteer hours is right after you do them. It takes about a minute: the date, what you did, and how long.')}</p>
${button(`${site}/log`, t('Log your first hours'))}
<p>${role === 'student' ? `${t('If your school or club uses VolunTrack, ask your adviser for the school code and enter it in Settings, so they can approve your hours.')} ` : ''}${t('Have old hours on paper? On Log Hours, tap <strong>Scan a paper log</strong> to add them from a photo.')}</p>
${sign}`,
  }
}

export async function sendWelcomeEmail({ to, name, role = 'student', schoolPin = null, plan = null, language = null }) {
  const { subject, html } = welcomeEmailContent({ name, role, schoolPin, plan, language })
  return sendEmail({ to, subject, html: `${html}\n${emailFooterHtml(emailLang(language))}` })
}

// The account ID email (#1502): sent once, right after the welcome email, to
// every new account. Says what the ID is for (finding the account when they
// contact us, without personal details), where it lives (Settings) and that it
// isn't a password; schools and organizations also get the customer ID that
// goes on payments. Never awaited by a route; @test.com is logged.
export function accountIdEmailContent({ name, accountCode, customerCode = null, customerKind = null, language = null }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const big = (code) => `<p style="font-size:22px;font-weight:600;letter-spacing:0.05em;font-family:monospace;">${escapeHtml(code)}</p>`
  const hi = `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>`
  const customer = customerCode
    ? `<p>${customerKind === 'org' ? t('Your organization’s customer ID is:') : t('Your school’s customer ID is:')}</p>${big(customerCode)}<p>${t('Put the customer ID on bank transfers and other payments, so we can match each payment to your account.')}</p>`
    : ''
  return {
    subject: t('Your VolunTrack account ID: {code}', { code: accountCode }),
    html: `${hi}
<p>${t('Your account ID is:')}</p>
${big(accountCode)}
<p>${t('What it’s for: when you contact us (the Contact page or live help), give us this ID and we can find your account straight away, without asking for personal details.')}</p>
<p>${t('You can always find it in Settings → Your account ID.')}</p>
<p>${t('It isn’t a password and can’t be used to sign in, so it’s safe to share with our team. We will never ask for your password.')}</p>
${customer}`,
  }
}

export async function sendAccountIdEmail({ to, name, accountCode, customerCode = null, customerKind = null, language = null }) {
  if (!to || !accountCode) return
  if (/@test\.com$/i.test(to)) {
    console.log(`[account id email] ${accountCode} — not emailed (@test.com)`)
    return
  }
  const { subject, html } = accountIdEmailContent({ name, accountCode, customerCode, customerKind, language })
  return sendEmail({ to, subject, html: `${html}\n${emailFooterHtml(emailLang(language))}` })
}

// The 6-digit code that proves a sign-up owns its email (#310). Awaited, not
// fire-and-log: without it the account can't be created, so the form needs
// to know whether it went.
export async function sendSignupCodeEmail({ to, code, minutes, language = null }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  return sendEmail({
    priority: 'high',
    to,
    subject: t('{code} is your VolunTrack sign-up code', { code }),
    html: `<p>${t('Enter this code to finish creating your VolunTrack account:')}</p>
<p style="font-size:28px;font-weight:600;letter-spacing:0.2em;">${code}</p>
<p>${t('It works once and expires in {n} minutes. If you didn’t try to sign up, you can ignore this email — no account is created without the code.', { n: minutes })}</p>
${emailFooterHtml(lang)}`,
  })
}

// Two-step sign-in by email (#470). `purpose` 'enable' is the one-off check
// that turns the option on; 'login' is every sign-in after that.
export async function sendEmailOtpEmail({ to, code, minutes, language, purpose = 'login' }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const intro = purpose === 'enable'
    ? t('Enter this code in VolunTrack to turn on two-step sign-in by email:')
    : t('Enter this code to finish signing in to VolunTrack:')
  return sendEmail({
    priority: 'high',
    to,
    subject: t('{code} is your VolunTrack sign-in code', { code }),
    html: `<p>${intro}</p>
<p style="font-size:28px;font-weight:600;letter-spacing:0.2em;">${code}</p>
<p>${t("It works once and expires in {minutes} minutes. If you didn't just try to sign in, someone may know your password: change it in Settings.", { minutes })}</p>
${emailFooterHtml(lang)}`,
  })
}

// New-device sign-in alert (#886): device, time and a one-time link that signs
// every device out. The link goes through the website (vercel.json) to the
// backend's own confirm page, so opening it changes nothing.
export async function sendNewSignInEmail({ to, name, language, device, when, token }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const link = `${emailApiBase()}/api/auth/sign-out-everywhere/${token}`
  const stamp = new Date(when).toISOString().slice(0, 16).replace('T', ' ')
  return sendEmail({
    to,
    subject: t('New sign-in to your VolunTrack account'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p>${t('Your VolunTrack account was just signed in to from {device}, on {when} (UTC).', { device: `<strong>${escapeHtml(device)}</strong>`, when: stamp })}</p>
<p>${t("If this was you, you don't need to do anything.")}</p>
<p>${t('Not you? Sign out every device right away, then change your password.')}</p>
<p><a href="${link}">${t('Sign out everywhere')}</a></p>
${emailFooterHtml(lang)}`,
  })
}

// Security-change notice (#1402): sent to the account's own address when
// its password, two-step sign-in or passkeys change, so the real owner hears
// about it if someone else did it. Never awaited by the route; @test.com is
// logged, not emailed.
const SECURITY_CHANGES = {
  password: 'Your password was changed.',
  totp_off: 'Two-step sign-in with an authenticator app was turned off.',
  email_otp_off: 'Sign-in codes by email were turned off.',
  passkey_added: 'A new passkey was added to your account.',
  backup_codes: 'New backup codes were made for your account.',
  picture_key_added: 'A picture key was set up for your account.',
  picture_key_removed: 'The picture key was removed from your account.',
}
export async function sendSecurityChangeEmail({ to, name, language, change, when = new Date() }) {
  if (!SECURITY_CHANGES[change] || !to) return { sent: false }
  if (/@test\.com$/i.test(String(to))) {
    console.log(`[security notice] ${change} — not emailed (@test.com)`)
    return { sent: false, skipped: true }
  }
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const stamp = new Date(when).toISOString().slice(0, 16).replace('T', ' ')
  const reset = `${appLink()}/forgot-password`
  return sendEmail({
    to,
    priority: 'high',
    subject: t('Security change on your VolunTrack account'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p><strong>${t(SECURITY_CHANGES[change])}</strong> ${t('This happened on {when} (UTC).', { when: stamp })}</p>
<p>${t("If this was you, you don't need to do anything.")}</p>
<p>${t('Not you? Reset your password right away, then contact us.')}</p>
<p><a href="${reset}">${t('Reset my password')}</a></p>
${emailFooterHtml(lang)}`,
  })
}

// Backup codes (#1716): the last one was just used to sign in, so a new set
// goes to the account's own address straight away. Never to @test.com.
export async function sendNewBackupCodesEmail({ to, name, language, codes }) {
  if (!to || !Array.isArray(codes) || !codes.length) return { sent: false }
  if (/@test\.com$/i.test(String(to))) {
    console.log('[backup codes] new set made, not emailed (@test.com)')
    return { sent: false, skipped: true }
  }
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const list = codes.map((c) => `<li style="font-family:monospace;font-size:18px;letter-spacing:2px;margin:4px 0">${escapeHtml(c)}</li>`).join('')
  return sendEmail({
    to,
    priority: 'high',
    subject: t('Your new VolunTrack backup codes'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p>${t('You just used your last backup code to sign in, so here are 10 new ones.')}</p>
<ul style="padding-left:20px">${list}</ul>
<p>${t('Each code works once, when you can’t use your authenticator app or passkey. Save them somewhere safe, like a password manager or on paper, then delete this email.')}</p>
<p>${t('Not you? Reset your password right away, then contact us.')}</p>
<p><a href="${appLink()}/forgot-password">${t('Reset my password')}</a></p>
${emailFooterHtml(lang)}`,
  })
}

// Lifecycle emails (#1404, server/lifecycleEmails.js).
const emailButton = (href, label) => `<p><a href="${href}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#2e7d32;color:#ffffff;text-decoration:none;font-weight:600">${escapeHtml(label)}</a></p>`

// One reminder a day after someone asked for a sign-up code and never used it.
export async function sendUnfinishedSignupEmail({ to, kind, language }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const link = kind === 'club' ? `${appLink()}/school/register` : `${appLink()}/register`
  return sendEmail({
    to,
    priority: 'low',
    subject: t('Finish creating your VolunTrack account'),
    html: `<p>${t('Hi there,')}</p>
<p>${kind === 'club' ? t('You started setting up a free VolunTrack club but didn’t finish.') : t('You started signing up for VolunTrack but didn’t finish.')}</p>
<p>${t('It takes about a minute: open the link, fill in the form again, and enter the new code we email you.')}</p>
${emailButton(link, t('Finish signing up'))}
<p>${t('If you didn’t start this, ignore this email. We won’t email you about it again.')}</p>
${emailFooterHtml(lang)}`,
  })
}

// A few days after a school or club starts, if no student has joined yet.
export async function sendGettingStartedEmail({ to, name, language, schoolPin, club }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const join = `${appLink()}/join/${encodeURIComponent(schoolPin)}`
  return sendEmail({
    to,
    priority: 'low',
    subject: t('Get your first students on VolunTrack'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p>${club ? t('Your free club is ready, but no students have joined yet.') : t('Your school account is ready, but no students have joined yet.')}</p>
<p>${t('Here are three quick ways to get them started:')}</p>
<ol>
<li>${t('Share your join link: {link}', { link: `<a href="${join}">${escapeHtml(join)}</a>` })}</li>
<li>${t('Or tell students to type your school code when they sign up: {code}', { code: `<strong>${escapeHtml(schoolPin)}</strong>` })}</li>
<li>${t('Print the flyer with a QR code from your starter kit and put it up in class.')}</li>
</ol>
${emailButton(`${appLink()}/school/dashboard/students/add`, t('Open your starter kit'))}
<p>${t('Questions? Just reply to this email.')}</p>
${emailFooterHtml(lang)}`,
  })
}

// Free-trial emails (#894) to a school's or organization's main account.
function appLink() {
  return (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
}

export async function sendTrialEndingEmail({ to, name, language, accountName, endsAt, backToClub }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const date = emailDate(lang, new Date(endsAt), true)
  return sendEmail({
    to,
    subject: t('Your VolunTrack free trial ends on {date}', { date }),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p>${t('Your free trial ends on {date}.', { date: `<strong>${date}</strong>` })}</p>
<p>${backToClub
    ? t('After that, {name} goes back to the free club plan: up to 50 students, with every school feature.', { name: escapeHtml(accountName || '') })
    : t('After that, your account is locked until payment is made. Pay before then to keep going without a break.')}</p>
<p><a href="${appLink()}">${t('Open VolunTrack')}</a></p>
${emailFooterHtml(lang)}`,
  })
}

export async function sendTrialEndedEmail({ to, name, language, accountName, backToClub }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  return sendEmail({
    to,
    subject: t('Your VolunTrack free trial has ended'),
    html: `<p>${t('Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || '') })}</p>
<p>${backToClub
    ? t('{name} is back on the free club plan: up to 50 students, with every school feature. You can upgrade again any time.', { name: escapeHtml(accountName || '') })
    : t('Your account is locked until payment is made. Sign in to VolunTrack to see how to pay.')}</p>
<p><a href="${appLink()}">${t('Open VolunTrack')}</a></p>
${emailFooterHtml(lang)}`,
  })
}

// Tells the admin (ADMIN_EMAIL) a free trial ended, so a locked school gets a
// follow-up (#897). In the main admin's own language (users.language).
export async function sendAdminTrialEndedEmail({ accountName, entity, backToClub, contactEmail }) {
  const to = process.env.ADMIN_EMAIL
  if (!to) return { sent: false }
  const lang = await languageForEmail(to)
  const fallback = et(lang, entity === 'organization' ? 'An organization' : 'A school')
  const what = backToClub
    ? '{name}’s free trial ended, and it went back to the free club plan (50 students or fewer).'
    : entity === 'organization'
      ? '{name}’s free trial ended, and it is now unpaid.'
      : '{name}’s free trial ended, and it is now locked until you mark it paid.'
  return sendEmail({
    to,
    subject: et(lang, backToClub ? 'Free trial ended: {name} (back to free club)' : 'Free trial ended: {name} (unpaid)', { name: accountName || fallback }),
    html: `<p>${et(lang, what, { name: `<strong>${escapeHtml(accountName || fallback)}</strong>` })}</p>
${contactEmail ? `<p>${et(lang, 'Contact: {email}', { email: escapeHtml(contactEmail) })}</p>` : ''}
<p><a href="${appLink()}/admin/${entity === 'organization' ? 'organizations' : 'schools'}">${et(lang, 'Open the admin panel')}</a></p>${emailFooterHtml(lang)}`,
  })
}

// Daily note to the admin (ADMIN_EMAIL) listing app errors seen since the
// last one (#938): crashes in people's browsers and apps otherwise wait in
// Admin → Incidents until someone opens it. In the main admin's own language.
// `errors` rows come from client_errors (no user identity in them).
export async function sendAdminAppErrorsEmail({ errors, total }) {
  const to = process.env.ADMIN_EMAIL
  if (!to || !errors.length) return { sent: false }
  const lang = await languageForEmail(to)
  const fresh = errors.filter((e) => e.isNew).length
  const rows = errors.map((e) => `<tr>
<td style="padding:6px 8px;border-top:1px solid #ddd;vertical-align:top">${e.isNew ? `<strong>${et(lang, 'New')}</strong>` : et(lang, 'Again')}</td>
<td style="padding:6px 8px;border-top:1px solid #ddd;vertical-align:top">${escapeHtml(String(e.message).slice(0, 200))}<br><span style="color:#666">${escapeHtml(e.path || et(lang, 'unknown page'))} · ${etn(lang, Number(e.count), '{n} time in all', '{n} times in all')}</span></td>
</tr>`).join('')
  const more = total > errors.length ? `<p>${et(lang, '…and {n} more.', { n: total - errors.length })}</p>` : ''
  return sendEmail({
    to,
    subject: et(lang, fresh ? 'VolunTrack app errors: {total} since yesterday ({n} new)' : 'VolunTrack app errors: {total} since yesterday', { total, n: fresh }),
    html: `<p>${et(lang, 'These errors happened in people’s browsers or the app since the last note. Nobody’s name or email is in them.')}</p>
<table style="border-collapse:collapse;font-size:14px">${rows}</table>
${more}
<p>${et(lang, '{link} to see the details, and clear an error there once it’s fixed.', { link: `<a href="${appLink()}/admin/incidents">${et(lang, 'Open System → Incidents')}</a>` })}</p>${emailFooterHtml(lang)}`,
  })
}

// Confirms a new address before an account moves to it (#464).
export async function sendEmailChangeCodeEmail({ to, code, minutes, language }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  return sendEmail({
    priority: 'high',
    to,
    subject: t('{code} confirms your new VolunTrack email', { code }),
    html: `<p>${t('Enter this code in VolunTrack to use this address for your account:')}</p>
<p style="font-size:28px;font-weight:600;letter-spacing:0.2em;">${code}</p>
<p>${t("It works once and expires in {minutes} minutes. If you didn't ask for this, ignore this email. Nothing changes without the code.", { minutes })}</p>
${emailFooterHtml(lang)}`,
  })
}

// Goes to the old address after a change, so a takeover doesn't go unnoticed.
export async function sendEmailChangedNotice({ to, name, newEmail, language }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  return sendEmail({
    to,
    subject: t('Your VolunTrack email address was changed'),
    html: `<p>${name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,')}</p>
<p>${t('The email address for your VolunTrack account was changed to {email}. From now on, sign in and get emails there.', { email: `<strong>${escapeHtml(newEmail)}</strong>` })}</p>
<p>${t("If you didn't do this, contact us right away: {link}", { link: `<a href="${contactLink()}">${contactLink()}</a>` })}</p>
${emailFooterHtml(lang)}`,
  })
}

// The organizer signed a volunteer's hours for an event (#769): their record,
// so they have it in writing. Rendered here, sent from notifyHoursDecision.
export function hoursSignedEmailContent({ name, title, date, location, hours, organizer, language }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const site = emailApiBase()
  const when = date ? emailDate(lang, new Date(`${date}T00:00:00Z`), true) : ''
  const hoursText = Number(hours) === 1 ? t('1 hour') : t('{n} hours', { n: Number(hours) || 0 })
  const row = (label, value) => (value ? `<tr><td style="padding:6px 12px 6px 0;color:#6b7280">${label}</td><td style="padding:6px 0"><strong>${escapeHtml(String(value))}</strong></td></tr>` : '')
  return {
    subject: t('Your volunteer hours are signed: {title}', { title }),
    html: `<p>${name ? t('Hi {name},', { name: escapeHtml(name.split(/\s+/)[0]) }) : t('Hi there,')}</p>
<p>${t('{organizer} signed your hours. Here is your record:', { organizer: escapeHtml(organizer || t('The organizer')) })}</p>
<table style="border-collapse:collapse;margin:8px 0 16px">
${row(t('Event'), title)}${row(t('Date'), when)}${row(t('Place'), location)}${row(t('Hours'), hoursText)}${row(t('Signed by'), organizer)}${row(t('Signed on'), emailDate(lang, new Date(), true))}
</table>
<p>${t('It counts toward your goal, and it’s in your reports. You can download a PDF of all your hours any time.')}</p>
<p><a href="${site}/reports" style="display:inline-block;background:#2f6b3a;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">${t('Open my reports')}</a></p>
<div style="margin:20px 0;padding:14px 16px;border-radius:12px;background:#eef6ef">
<p style="margin:0 0 6px"><strong>${t('Get VolunTrack on your phone')}</strong></p>
<p style="margin:0 0 6px">${t('Log your next hours in a minute, get your hours signed on the spot, and check in at events with a scan.')}</p>
<p style="margin:0 0 10px;color:#4b5563;font-size:13px">${t('Open {site} on your phone. On iPhone, tap Share, then Add to Home Screen. On Android, tap the menu, then Install app.', { site: `<a href="${site}">${site.replace(/^https?:\/\//, '')}</a>` })}</p>
<a href="${site}/" style="display:inline-block;border:1px solid #2f6b3a;color:#2f6b3a;padding:8px 14px;border-radius:10px;text-decoration:none;font-weight:600">${t('Open VolunTrack')}</a>
</div>
${emailFooterHtml(lang)}`,
  }
}

export async function sendHoursSignedEmail({ to, ...rest }) {
  const { subject, html } = hoursSignedEmailContent(rest)
  return sendEmail({ to, subject, html })
}

// Base for /api links in emails. The website (vercel.json) passes these paths
// on to the backend, so emails show only the website's address. FRONTEND_URL
// may list several origins for CORS; the first is the public one.
export function emailApiBase() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((s) => s.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

// The backend's own address for links it hands out (#1398). Never the
// request's Host header in production: a cached page or an email built from
// a forged Host would point people at someone else's site.
export function requestApiBase(req) {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/$/, '')
  if (process.env.NODE_ENV === 'production') return backendUrl()
  return `${req.protocol}://${req.get('host')}`
}

export function backendUrl() {
  return (process.env.PUBLIC_BACKEND_URL || 'https://voluntrack-backend-frrh.onrender.com').replace(/\/$/, '')
}

// Asks a parent or guardian to approve an under-13 sign-up. The link opens
// /parent-approval in the app (ParentApproval.jsx), which asks first —
// nothing is approved by opening it.
// Sent when an under-13 sign-up is approved (#1097): the parent now has a
// parent account linked to their child. A new account gets a one-time link
// to choose a password (#1099); an existing parent account is just told it
// was linked.
export async function sendParentAccountEmail({ to, childName, setupToken = null, days = 14, language = null }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const site = (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
  const child = `<strong>${escapeHtml(childName)}</strong>`
  const first = escapeHtml(String(childName || '').split(' ')[0]) || t('your child')
  const contact = t('add an emergency contact for {name}. Only a parent can, and organizers see it on the check-in list around the day of an event. After you sign in, find {where} on your dashboard.', { name: first, where: `<em>${t('Emergency contact')}</em>` })
  const body = setupToken
    ? `<p>${t('Thank you for approving {child}’s VolunTrack account. We also made you a parent account, linked to theirs, so you can see the hours they log and OK the tasks they sign up for.', { child })}</p>
<p><a href="${site}/parent-setup?token=${setupToken}">${t('Choose your password')}</a></p>
<p>${t('The link works once and expires in {days} days. Your email to sign in is {email}. When you first sign in, you’ll review our Terms and Privacy Policy. If the link has expired, use {forgot} on the sign-in page.', { days, email: `<strong>${escapeHtml(to)}</strong>`, forgot: `<em>${t('Forgot password')}</em>` })}</p>
<p><strong>${t('Next:')}</strong> ${contact}</p>
<p>${t('Didn’t approve a child’s account? Ignore this email and contact us.')}</p>`
    : `<p>${t('Thank you for approving {child}’s VolunTrack account. It is now linked to your VolunTrack parent account, so you can see the hours they log and OK the tasks they sign up for.', { child })}</p>
<p><a href="${site}/login">${t('Sign in to VolunTrack')}</a></p>
<p><strong>${t('One more thing:')}</strong> ${contact}</p>`
  return sendEmail({
    priority: 'high',
    to,
    subject: setupToken ? t('Set up your VolunTrack parent account') : t('{name} is now linked to your VolunTrack account', { name: childName }),
    html: `<p>${t('Hello,')}</p>\n${body}\n${emailFooterHtml(lang)}`,
  })
}

// Written in the child's language (the one they signed up in), since the
// parent has no account yet (#1851).
export async function sendParentConsentEmail({ to, childName, childEmail, token, reminder = null, language = null }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  // The app's own page (#1376), so the parent sees our site, never the backend.
  const link = `${emailApiBase()}/parent-approval?token=${encodeURIComponent(token)}`
  const privacy = `${process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app'}/privacy`
  // A reminder (#1402, server/parentConsentReminders.js) says when the
  // request ends; the rest of the email is the same.
  const ends = reminder ? new Date(reminder.endsOn).toLocaleDateString(DATE_LOCALES[lang], { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/Chicago' }) : ''
  const needs = t('{name} needs your permission to use VolunTrack', { name: childName })
  return sendEmail({
    priority: 'high',
    to,
    subject: reminder ? `${reminder.last ? t('Last reminder') : t('Reminder')}: ${needs}` : needs,
    html: `<p>${t('Hello,')}</p>
${reminder ? `<p><strong>${reminder.last ? t('This is the last reminder.') : t('A reminder:')}</strong> ${t('we haven’t heard back yet. If nobody answers by {date}, the account is deleted.', { date: escapeHtml(ends) })}</p>
` : ''}<p>${t('{child} signed up for VolunTrack, a volunteer-hour tracker for students, and told us they are under 13. They gave this address as their parent or guardian.', { child: `<strong>${escapeHtml(childName)}</strong> (${escapeHtml(childEmail)})` })}</p>
<p>${t('The account is locked and cannot be used until you approve it. If approved, VolunTrack stores the name, email, grade and volunteer hours your child enters, and shares those hours with their school if they link one. We show no ads and sell no data. Details are in our {link}.', { link: `<a href="${privacy}">${t('Privacy Policy')}</a>` })}</p>
<p><a href="${link}">${t('Review this request')}</a></p>
<p>${t('Once the account is open, each volunteer task your child signs up for also waits for your OK before the organizer sees it. If you link a VolunTrack parent account to theirs you’ll answer on your dashboard; otherwise we’ll email this address.')}</p>
<p>${t('If you decline, or do nothing for 14 days, the account and everything in it is deleted. If you don’t know this child, decline or ignore this email.')}</p>
${emailFooterHtml(lang)}`,
  })
}


// Sent after an account is deleted (DELETE /api/auth/account). The logs are
// gone from our database by then, so a student or volunteer gets them as a
// CSV attachment: the only copy we can still give them (#463).
export async function sendAccountDeletedEmail({ to, name, language, logs = null, cancelledEvents = 0 }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const paras = [name ? t('Hi {name},', { name: escapeHtml(name) }) : t('Hi there,'),
    t('Your VolunTrack account and its data have been deleted, as you asked.')]
  let attachments
  if (logs) {
    if (logs.length > 0) {
      const total = Math.round(logs.reduce((n, l) => n + Number(l.hours || 0), 0) * 100) / 100
      paras.push(t(logs.length === 1
        ? "We've attached a copy of your volunteer hours (1 entry, {hours} hours in total) as a spreadsheet file, so you still have a record."
        : "We've attached a copy of your volunteer hours ({n} entries, {hours} hours in total) as a spreadsheet file, so you still have a record.",
      { n: logs.length, hours: total }))
      paras.push(t("Keep it somewhere safe. We can't recover your account or these hours."))
      attachments = [{ name: 'voluntrack-hours.csv', content: logsCsv(logs, lang) }]
    } else {
      paras.push(t('You had no volunteer hours logged, so there is nothing to attach.'))
    }
  }
  if (cancelledEvents > 0) {
    paras.push(t(cancelledEvents === 1
      ? 'We cancelled the 1 upcoming event you posted and let the people signed up know.'
      : 'We cancelled the {n} upcoming events you posted and let the people signed up know.', { n: cancelledEvents }))
  }
  paras.push(t("Thank you for volunteering. You're welcome back any time."))
  return sendEmail({
    to,
    subject: t('Your VolunTrack account has been deleted'),
    html: paras.map((p) => `<p>${p}</p>`).join('') + emailFooterHtml(lang),
    attachments,
  })
}

// Same cell escaping as the app's own export (src/lib/csv.js), so a log typed
// as a formula can't run in a spreadsheet. Only what the server stores: the
// device-only fields (start/end time, org address/phone) were never sent.
function logsCsv(logs, lang) {
  const t = (text) => et(lang, text)
  const status = { approved: t('Approved'), pending: t('Pending'), rejected: t('Rejected') }
  const rows = [
    [t('Date'), t('Activity'), t('Category'), t('Hours'), t('Location'), t('Organization'), t('Supervisor'), t('Status'), t('Notes')],
    ...logs.map((l) => [l.date, l.activity, l.category, l.hours, l.location, l.org_name, l.supervisor_name,
      status[l.verification_status] || t('Unverified'), String(l.notes || '').replace(/\r?\n/g, ' ')]),
  ]
  // A byte-order mark so Excel opens accented (Spanish) text correctly.
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

// Signing up for an opportunity without an account (server/routes/emailSignups.js):
// the link opens a page whose Confirm button holds the spot, so a mail
// scanner opening the link can't. The badge is on that same page.
export async function sendEmailSignupConfirm({ to, language, title, date, link }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const safeTitle = escapeHtml(title)
  return sendEmail({
    priority: 'high',
    to,
    subject: t('Confirm your spot: {title}', { title }),
    html: `<p>${t('You signed up for {title} on {date} without an account. Open the link below and press Confirm to hold your spot. Your volunteer badge, with the QR code to show at check-in, is on the same page.', { title: `<strong>${safeTitle}</strong>`, date: escapeHtml(date) })}</p>
<p><a href="${link}" style="display:inline-block;background:#3f8344;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${t('Confirm my spot')}</a></p>
<p>${t('The link works until the event is over. If you didn’t sign up, ignore this email and nothing happens.')}</p>
<p>${t('Want your hours tracked and signed? Create a free VolunTrack account with this email address.')}</p>
${emailFooterHtml(lang)}`,
  })
}

// The code that proves a walk-in's email before they check in without an
// account (#1210, server/quickWalkIns.js).
export async function sendQuickCheckinCode({ to, language, code, title }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  return sendEmail({
    priority: 'high',
    to,
    subject: t('Your check-in code: {code}', { code }),
    html: `<p>${t('Type this code to check in to {title}:', { title: `<strong>${escapeHtml(title)}</strong>` })}</p>
<p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#27542d">${escapeHtml(code)}</p>
<p>${t('It works for 10 minutes. If you aren’t at this event, ignore this email and nothing happens.')}</p>
${emailFooterHtml(lang)}`,
  })
}

// The certificate for someone who volunteered without an account: their hours
// as the organizer entered them (POST /public-tasks/:id/email-signups/:id in
// routes/school.js), signed by the organizer and by VolunTrack, in the email
// itself (the same look as the app's printed certificate).
export async function sendServiceCertificateEmail({ to, language, ...rest }) {
  const { subject, html } = serviceCertificateEmail({ language, ...rest })
  // Two PDFs to download and print: the certificate, and the signed service
  // record (event, date, time in and out, hours).
  return sendEmail({
    to, subject, html,
    attachments: [
      { name: 'volunteer-certificate.pdf', content: certificatePdf({ ...rest }) },
      { name: 'volunteer-service-record.pdf', content: serviceRecordPdf({ ...rest }) },
    ],
  })
}

/** { subject, html } of the certificate email (also for a preview). */
export function serviceCertificateEmail({ language, name, hours, title, date, organizer, timeIn, timeOut }) {
  const lang = emailLang(language)
  const t = (text, vars) => et(lang, text, vars)
  const h = Number(hours)
  const hoursText = String(h)
  const when = emailDate(lang, new Date(`${date}T00:00:00Z`), true)
  const sig = (signer, role) => `<td style="width:50%;padding:0 12px;text-align:center;vertical-align:bottom">
  <div style="font-family:'Brush Script MT','Segoe Script',cursive;font-size:22px;color:#214327;white-space:nowrap">${escapeHtml(signer)}</div>
  <div style="border-top:1px solid #6c502d;padding-top:6px;margin-top:4px;color:#6c502d;font-size:13px">${escapeHtml(role)}</div></td>`
  return {
    subject: t('Your certificate of service: {title}', { title }),
    html: `<div style="max-width:600px;margin:0 auto;background:#ffffff;border:8px double #3f8344;padding:32px 28px;text-align:center;font-family:Arial,Helvetica,sans-serif">
  <div style="color:#6c502d;font-size:13px;letter-spacing:2px;text-transform:uppercase">${t('Certificate of Service')}</div>
  <div style="color:#27542d;font-size:30px;font-weight:700;margin:6px 0 18px">VolunTrack</div>
  <div style="color:#3a3024;font-size:15px">${t('This certifies that')}</div>
  <div style="color:#214327;font-size:32px;font-weight:700;margin:14px 0 8px">${escapeHtml(name)}</div>
  <div style="color:#3a3024;font-size:15px;line-height:1.6">${t('volunteered {hours} hours at {title} on {date}.', { hours: `<strong style="color:#3f8344">${escapeHtml(hoursText)}</strong>`, title: `<strong>${escapeHtml(title)}</strong>`, date: escapeHtml(when) })}</div>
  ${timeIn && timeOut ? `<div style="color:#6c502d;font-size:13px;margin-top:8px">${t('Time in {in} · Time out {out}', { in: escapeHtml(twelveHour(timeIn)), out: escapeHtml(twelveHour(timeOut)) })}</div>` : ''}
  <table role="presentation" style="width:100%;margin-top:36px;border-collapse:collapse"><tr>
    ${sig(organizer || t('Organizer'), t('Organizer'))}
    ${sig('VolunTrack Org', 'VolunTrack')}
  </tr></table>
</div>
<p>${t('Your certificate and your signed service record (with the event, date, time in, time out and hours) are attached as PDFs to download and print.')}</p>
<p>${t('Thank you for volunteering! Create a free VolunTrack account with this email address to keep all your hours in one place.')}</p>
${emailFooterHtml(lang)}`,
  }
}
