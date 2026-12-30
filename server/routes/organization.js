import express from 'express'
import { requestLang } from '../emailStrings.js'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import validator from 'validator'
import { query, hasDatabase, nextAccountCode, assignReferralCode, settleSingleOpenInvoice } from '../db.js'
import { uid, generateToken } from '../ids.js'
import { signupPlatform } from '../platform.js'
import { hashPassword, signToken, requireAuth } from '../auth.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE, isValidDateString } from '../validate.js'
import { verifyTurnstile } from '../turnstile.js'
import { sendEmail, sendWelcomeEmail, emailFooterHtml, paymentNoticeEmail } from '../email.js'
import { emailAccountId } from '../accountIdEmail.js'
import { getPaymentInstructions } from './settings.js'
import { escapeHtml } from '../html.js'
import { createHandoverInvite, confirmPassword, sendHandoverError } from '../handover.js'
import { impactFor, impactBySchool, PERIODS, rangeFromQuery } from '../impact.js'
import { schoolYearRange } from './clubs.js'
import { listRecipients, addRecipient, removeRecipient, RecipientError } from '../impactEmail.js'
import { activeOrgChallenge, scoreboard, METRICS } from '../orgChallenge.js'
import { schoolProgress } from './school.js'
import { readOrgProfile, monthRange, rosterStatus } from '../orgDistrict.js'
import { recordAudit, AUDIT } from '../audit.js'
import { forgetLimits } from '../limitedAccess.js'
import { readOrgHelperLevel } from '../../src/lib/limitedAccess.js'
import { listPartners, addPartners, updatePartner, removePartner, PartnerError, MAX_PARTNERS, forgetPartnerPlaces } from '../partners.js'
import { setStudentUsername } from '../usernames.js'
import { createSignoffLink, partnerForToken, entriesForPartner, shortName, LINK_DAYS, partnerReport } from '../partnerSignoff.js'
import { recordLogEvent } from '../logHistory.js'
import { emitHours } from '../webhooks.js'
import { notify } from '../notifications.js'
import { emailLang, et } from '../emailStrings.js'
import { claimCode, releaseCode, markCodeUser, CODE_REQUIRED_MESSAGE, CODE_REJECTED_MESSAGE } from '../registrationCodes.js'
import { startTrial, trialDaysOfRegistrationCode } from '../trials.js'
import { spendEventCode, releaseEventCode, recordEventCodeUse } from '../eventCodes.js'
import { issueSignupCode, useSignupCode as spendSignupCode, hasPendingSignupCode, SIGNUP_CODE_TTL_MINUTES } from '../signupCodes.js'

import { legalVersionFor } from '../legal.js'
import { noteSignIn, sessionClaims } from '../signInAlerts.js'
import { requireOwnerOk } from '../approvals.js'
const router = express.Router()

// Shared across every route in this file, including reads — see the same
// note in school.js's `limiter`.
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

const INVITE_TTL_DAYS = 3

// Complete an organization signup (public route, but requires a valid
// ?inviteToken or a one-time registration code from us — organization
// accounts are not open self-service, #287). Mirrors POST /school/register.
// With a registration code, the organization proves its email first (#1692),
// like a school: send-code (CAPTCHA) emails a 6-digit code, then
// /register/code (no CAPTCHA, it was on send-code) needs it. An invite link was
// emailed to its address, so /register with an invite needs no code.
router.post('/register/send-code', limiter, requireDb, verifyTurnstile(), async (req, res) => {
  if (req.body?.inviteToken) return res.status(400).json({ error: 'Your invite link already confirms your email.' })
  const name = String(req.body?.name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = req.body?.password
  if (!String(req.body?.registrationCode || '').trim()) return res.status(403).json({ error: CODE_REQUIRED_MESSAGE.organization })
  if (!name || name.length > 100) return res.status(400).json({ error: 'Organization name is required.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Valid email required.' })
  if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  try {
    if ((await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])).rowCount > 0) return res.status(409).json({ error: 'That email is already used. Sign in, or enter a different email.' })
    const issued = await issueSignupCode(email, requestLang(req), { kind: 'club', nudge: false })
    if (!issued.ok) return res.status(issued.status).json({ error: issued.error })
    return res.json({ ok: true, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES })
  } catch (error) {
    console.error('organization send-code failed:', error)
    return res.status(500).json({ error: 'Could not send the verification code.' })
  }
})

router.post('/register', limiter, requireDb, verifyTurnstile(), (req, res) => registerOrganization(req, res))
router.post('/register/code', limiter, requireDb, (req, res) => {
  if (req.body?.inviteToken) return res.status(400).json({ error: 'Use your invite link to finish setting up.' })
  return registerOrganization(req, res)
})

async function registerOrganization(req, res) {
  const name = String(req.body.name || '').trim()
  let email = String(req.body.email || '').trim().toLowerCase()
  const password = req.body.password
  const inviteToken = req.body.inviteToken ? String(req.body.inviteToken).trim() : null
  const registrationCode = !inviteToken && req.body.registrationCode ? String(req.body.registrationCode) : null

  if (!inviteToken && !registrationCode) return res.status(403).json({ error: CODE_REQUIRED_MESSAGE.organization })
  if (!name || name.length > 100) return res.status(400).json({ error: 'Organization name is required.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Valid email required.' })
  if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  // Without an invite, the emailed code is needed (#1692); stop before any
  // lookup when none was sent.
  const emailCheck = !inviteToken
  if (emailCheck && !(await hasPendingSignupCode(email))) {
    return res.status(400).json({ error: 'Ask for a sign-up code first, then enter it here.' })
  }

  let claimedCodeId = null
  let eventCode = null
  try {
    let invite = null
    if (inviteToken) {
      const { rows: inviteRows } = await query('SELECT * FROM organization_invites WHERE token = $1', [inviteToken])
      invite = inviteRows[0]
      if (!invite || invite.status !== 'pending' || new Date(invite.expires_at) < new Date()) {
        return res.status(410).json({ error: 'This invite link has expired or was already used.' })
      }
      // The invite was emailed to this address, which is what proves it.
      email = String(invite.email).trim().toLowerCase()
    }

    const existingUser = await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])
    if (existingUser.rowCount > 0) return res.status(409).json({ error: 'That email is already used. Sign in, or enter a different email.' })

    if (emailCheck) {
      const codeProblem = await spendSignupCode(email, req.body.emailCode)
      if (codeProblem) return res.status(codeProblem.status).json({ error: codeProblem.error })
    }

    // Spent last, so a taken email doesn't cost the organization its code.
    if (registrationCode) {
      claimedCodeId = await claimCode('organization', registrationCode)
      // Or an event code from our team (#907).
      if (!claimedCodeId) eventCode = await spendEventCode(registrationCode, { entity: 'organization', kind: 'register' })
      if (!claimedCodeId && !eventCode) return res.status(410).json({ error: CODE_REJECTED_MESSAGE })
    }

    const orgId = uid('org')
    await query(
      'INSERT INTO organizations (id, name, contact_email, account_code) VALUES ($1, $2, $3, $4)',
      [orgId, name, email, await nextAccountCode('organizations')],
    )
    await assignReferralCode('organizations', orgId, name).catch((e) => console.error('referral code failed:', e.message))

    const hash = await hashPassword(password)
    const userId = uid('usr')
    const { rows } = await query(
      `INSERT INTO users (id, role, name, email, password_hash, organization_id, signup_platform, legal_version, legal_accepted_at)
       VALUES ($1, 'org', $2, $3, $4, $5, $6, $7, now())
       RETURNING *`,
      [userId, name, email, hash, orgId, signupPlatform(req), legalVersionFor('org')],
    )
    await markCodeUser(claimedCodeId, userId)
    await startTrial('organization', orgId, await trialDaysOfRegistrationCode(claimedCodeId))
    if (eventCode) {
      await recordEventCodeUse(eventCode.id, { entity: 'organization', entityId: orgId, kind: 'register' })
      await startTrial('organization', orgId, eventCode.trial_days)
    }

    if (invite) {
      await query(`UPDATE organization_invites SET status = 'completed' WHERE id = $1`, [invite.id])
    }

    const user = { id: rows[0].id, role: rows[0].role, name: rows[0].name, email: rows[0].email, organizationId: rows[0].organization_id }
    await sendWelcomeEmail({ to: user.email, name: user.name, role: 'org', language: requestLang(req) })
    emailAccountId(user.id, requestLang(req)) // #1502, not awaited
    noteSignIn(req, user, { alert: false }) // new-device email (#886); not awaited
    return res.status(201).json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    await releaseCode(claimedCodeId).catch((e) => console.error('registration code release failed:', e.message))
    await releaseEventCode(eventCode?.id).catch(() => {})
    console.error('organization register failed:', error)
    return res.status(500).json({ error: 'Could not register organization.' })
  }
}

// Look up a pending organization invite by token (public — the org admin
// clicks the emailed link before they're authenticated). Mirrors
// GET /school/invite/:token.
router.get('/invite/:token', limiter, requireDb, async (req, res) => {
  try {
    const { rows } = await query('SELECT name, email, status, expires_at FROM organization_invites WHERE token = $1', [req.params.token])
    if (rows.length === 0) return res.status(404).json({ error: 'Invite not found.' })
    const invite = rows[0]
    if (invite.status !== 'pending' || new Date(invite.expires_at) < new Date()) {
      return res.status(410).json({ error: 'This invite link has expired or was already used.' })
    }
    return res.json({ name: invite.name, email: invite.email })
  } catch (error) {
    console.error('organization invite lookup failed:', error)
    return res.status(500).json({ error: 'Could not look up invite.' })
  }
})

// --- Admin endpoints ---

// Invite an organization (platform admin only). Sends a signup link
// pre-filled with the given name/email; the org sets their own password via
// /organization/register?token=... within INVITE_TTL_DAYS. Mirrors
// POST /school/admin/invite.
router.post('/admin/invite', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const name = String(req.body.name || '').trim()
  const email = String(req.body.email || '').trim().toLowerCase()

  if (!name || name.length > 100) return res.status(400).json({ error: 'Organization name is required.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Valid email required.' })

  try {
    const id = uid('inv')
    const token = generateToken()
    await query(
      `INSERT INTO organization_invites (id, name, email, token, status, expires_at)
       VALUES ($1, $2, $3, $4, 'pending', now() + interval '${INVITE_TTL_DAYS} days')`,
      [id, name, email, token],
    )

    const link = `${process.env.FRONTEND_URL || ''}/organization/register?token=${token}`
    const { sent: emailSent } = await sendEmail({
      to: email,
      subject: 'You’re invited to set up your organization on VolunTrack',
      html: `<p>${escapeHtml(name)} has been invited to join VolunTrack. Click the link below to finish setting up your organization account — choose your password, then add your schools.</p><p><a href="${link}">${link}</a></p><p>This link expires in ${INVITE_TTL_DAYS} days.</p>${emailFooterHtml()}`,
    })

    return res.status(201).json({ ok: true, id, emailSent })
  } catch (error) {
    console.error('organization invite failed:', error)
    return res.status(500).json({ error: 'Could not send invite.' })
  }
})

// List organization invites (admin only). Mirrors GET /school/admin/invites.
router.get('/admin/invites', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, name, email, status, expires_at, created_at,
         CASE WHEN status = 'pending' AND expires_at < now() THEN 'expired' ELSE status END AS effective_status
       FROM organization_invites ORDER BY created_at DESC`,
    )
    return res.json({ invites: rows })
  } catch (error) {
    console.error('list organization invites failed:', error)
    return res.status(500).json({ error: 'Could not fetch invites.' })
  }
})

// Resend an organization invite (admin only). Mirrors
// POST /school/admin/invite/:id/resend.
router.post('/admin/invite/:id/resend', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM organization_invites WHERE id = $1', [req.params.id])
    if (rows.length === 0) return res.status(404).json({ error: 'Invite not found.' })
    const invite = rows[0]
    if (invite.status === 'completed') return res.status(409).json({ error: 'This invite has already been used.' })

    const token = generateToken()
    await query(
      `UPDATE organization_invites SET token = $1, status = 'pending', expires_at = now() + interval '${INVITE_TTL_DAYS} days' WHERE id = $2`,
      [token, req.params.id],
    )

    const link = `${process.env.FRONTEND_URL || ''}/organization/register?token=${token}`
    const { sent: emailSent } = await sendEmail({
      to: invite.email,
      subject: 'You’re invited to set up your organization on VolunTrack',
      html: `<p>${escapeHtml(invite.name)} has been invited to join VolunTrack. Click the link below to finish setting up your organization account — choose your password, then add your schools.</p><p><a href="${link}">${link}</a></p><p>This link expires in ${INVITE_TTL_DAYS} days.</p>${emailFooterHtml()}`,
    })

    return res.json({ ok: true, emailSent })
  } catch (error) {
    console.error('resend organization invite failed:', error)
    return res.status(500).json({ error: 'Could not resend invite.' })
  }
})

// Delete an organization invite (admin only).
router.delete('/admin/invite/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    await query('DELETE FROM organization_invites WHERE id = $1', [req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('delete organization invite failed:', error)
    return res.status(500).json({ error: 'Could not delete invite.' })
  }
})

// Set an organization's custom price (e.g. amount "$2000" billed "monthly"
// or "yearly"). Mirrors PATCH /school/admin/:id/price. With `perSchool` (#964)
// the amount is per school, and the admin's invoice multiplies it by the
// organization's schools.
router.patch('/admin/:id/price', limiter, requireDb, requireAuth('admin'), requireOwnerOk('price.change'), async (req, res) => {
  const amount = String(req.body.amount ?? '').trim().replace(/^\$/, '').replace(/,/g, '')
  // Shown to the customer and used to pre-fill their invoices, so a typo is
  // refused here rather than billed: a plain amount, up to two decimals.
  if (amount && !/^\d{1,7}(\.\d{1,2})?$/.test(amount)) {
    return res.status(400).json({ error: 'Enter the price as an amount, like 499 or 499.00.' })
  }
  const period = req.body.period ? String(req.body.period).trim() : null
  if (period && !['monthly', 'yearly', 'one_time'].includes(period)) {
    return res.status(400).json({ error: 'Invalid billing period.' })
  }
  try {
    await query(
      'UPDATE organizations SET price_amount = $1, price_period = $2, price_per_school = $3 WHERE id = $4',
      [amount || null, amount ? period : null, Boolean(amount) && req.body.perSchool === true, req.params.id],
    )
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin organization price update failed:', error)
    return res.status(500).json({ error: 'Could not save price.' })
  }
})

// Set an organization's payment due date. Mirrors PATCH /school/admin/:id/due-date.
router.patch('/admin/:id/due-date', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const dueDate = req.body.dueDate ? String(req.body.dueDate).trim() : null
  if (dueDate && !isValidDateString(dueDate)) return res.status(400).json({ error: 'Enter the due date as YYYY-MM-DD.' })
  try {
    await query('UPDATE organizations SET payment_due_date = $1 WHERE id = $2', [dueDate || null, req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin organization due date update failed:', error)
    return res.status(500).json({ error: 'Could not set due date.' })
  }
})

// Set an internal admin-only note on an organization. Mirrors
// PATCH /school/admin/:id/notes.
router.patch('/admin/:id/notes', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const note = String(req.body.note ?? '').trim()
  try {
    await query('UPDATE organizations SET admin_notes = $1 WHERE id = $2', [note || null, req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin organization note update failed:', error)
    return res.status(500).json({ error: 'Could not save note.' })
  }
})

// Manually mark an organization paid/unpaid (admin's own bookkeeping —
// organizations have no self-service payment-confirmation flow, so unlike
// schools there's no 'pending'/'rejected' status to reject here). Mirrors
// PATCH /school/admin/:id/payment.
router.patch('/admin/:id/payment', limiter, requireDb, requireAuth('admin'), requireOwnerOk('organization.payment'), async (req, res) => {
  const { status, notes } = req.body
  if (!status || !['paid', 'unpaid'].includes(status)) {
    return res.status(400).json({ error: 'Status must be paid or unpaid.' })
  }
  try {
    await query(
      `UPDATE organizations SET payment_status = $1, lock_reason = NULL, lock_invoices = NULL, payment_notes = $2, paid_at = CASE WHEN $1 = 'paid' THEN now() ELSE NULL END, trial_ends_at = NULL WHERE id = $3`,
      [status, notes || null, req.params.id],
    )
    await query(
      `INSERT INTO payment_events (id, entity_type, entity_id, event_type, notes) VALUES ($1, 'organization', $2, $3, $4)`,
      [uid('pev'), req.params.id, status === 'paid' ? 'status_paid' : 'status_unpaid', notes || null],
    )
    if (status === 'paid') {
      await settleSingleOpenInvoice('organization', req.params.id).catch((e) => console.error('invoice settle failed:', e.message))
    }
    return res.json({ ok: true })
  } catch (error) {
    console.error('update organization payment failed:', error)
    return res.status(500).json({ error: 'Could not update payment.' })
  }
})

const orgNotice = (entity, paymentInstructions, { message, amount, billingPeriod }) => paymentNoticeEmail({
  entity, entityLabel: 'organization', includeDashboardLink: false, paymentInstructions, message, amount, billingPeriod,
})

// What the notice will look like (#942): nothing is saved or emailed.
router.post('/admin/notify-org/:organizationId/preview', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { message } = req.body
  if (!message || typeof message !== 'string' || !message.trim()) return res.status(400).json({ error: 'Message is required.' })
  try {
    const { rows } = await query('SELECT name, account_code, contact_email, payment_due_date, price_amount, price_period FROM organizations WHERE id = $1', [req.params.organizationId])
    if (!rows.length) return res.status(404).json({ error: 'Organization not found.' })
    return res.json({
      email: {
        to: rows[0].contact_email || 'No contact email on file, so nothing would be emailed',
        note: null,
        ...orgNotice(rows[0], await getPaymentInstructions(), req.body),
      },
    })
  } catch (error) {
    console.error('notice preview failed:', error)
    return res.status(500).json({ error: 'Could not preview the notice.' })
  }
})

// Send a payment/general notice to a specific organization (admin only).
// Mirrors POST /school/admin/notify-school/:schoolId.
router.post('/admin/notify-org/:organizationId', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { message } = req.body
  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({ error: 'Message is required.' })
  }
  try {
    const id = uid('anot')
    const [, { rows }] = await Promise.all([
      query(
        'INSERT INTO admin_notifications (id, organization_id, message) VALUES ($1, $2, $3)',
        [id, req.params.organizationId, message.trim()],
      ),
      query('SELECT name, account_code, contact_email, payment_due_date, price_amount, price_period FROM organizations WHERE id = $1', [req.params.organizationId]),
    ])
    const hasContactEmail = Boolean(rows[0]?.contact_email)
    let emailSent = false
    if (hasContactEmail) {
      const result = await sendEmail({
        to: rows[0].contact_email,
        ...orgNotice(rows[0], await getPaymentInstructions(), req.body),
      })
      emailSent = result.sent
    }

    return res.status(201).json({ ok: true, id, emailSent, hasContactEmail })
  } catch (error) {
    console.error('notify organization failed:', error)
    return res.status(500).json({ error: 'Could not send notification.' })
  }
})

// Delete an organization (admin only). Schools/users linked via
// organization_id are unlinked automatically (ON DELETE SET NULL) rather
// than deleted — the org is just a grouping, not the schools' owner.
router.delete('/admin/:id', limiter, requireDb, requireAuth('admin'), requireOwnerOk('organization.delete'), async (req, res) => {
  try {
    // Same as deleting a school: the organization's login goes with it.
    await query(`DELETE FROM users WHERE organization_id = $1 AND role = 'org'`, [req.params.id])
    await query('DELETE FROM organizations WHERE id = $1', [req.params.id])
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin delete organization failed:', error)
    return res.status(500).json({ error: 'Could not delete organization.' })
  }
})

// Invite a school under this organization. Sends a signup link pre-filled
// with the given name/email; the school sets their own password/code via
// /school/register?token=... within INVITE_TTL_DAYS. Identical to
// POST /school/admin/invite except the invite (and the resulting school) is
// scoped to the caller's organization_id.
router.post('/invite-school', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const name = String(req.body.name || '').trim()
  const email = String(req.body.email || '').trim().toLowerCase()

  if (!name || name.length > 100) return res.status(400).json({ error: 'School name is required.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Valid email required.' })

  try {
    const { rows: userRows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    const organizationId = userRows[0]?.organization_id
    if (!organizationId) return res.status(400).json({ error: 'No organization linked to your account.' })

    const id = uid('inv')
    const token = generateToken()
    await query(
      `INSERT INTO school_invites (id, name, email, token, status, expires_at, organization_id)
       VALUES ($1, $2, $3, $4, 'pending', now() + interval '${INVITE_TTL_DAYS} days', $5)`,
      [id, name, email, token, organizationId],
    )

    const link = `${process.env.FRONTEND_URL || ''}/school/register?token=${token}`
    const { sent: emailSent } = await sendEmail({
      to: email,
      subject: 'You’re invited to set up your school on VolunTrack',
      html: `<p>${escapeHtml(name)} has been invited to join VolunTrack. Click the link below to finish setting up your school account — choose your password and school code.</p><p><a href="${link}">${link}</a></p><p>This link expires in ${INVITE_TTL_DAYS} days.</p>${emailFooterHtml()}`,
    })

    return res.status(201).json({ ok: true, id, emailSent })
  } catch (error) {
    console.error('organization invite-school failed:', error)
    return res.status(500).json({ error: 'Could not send invite.' })
  }
})

// Handovers (#550, server/handover.js): a new principal for one of this org's
// schools, a new person for the organization itself, or — when nobody is left
// to start it — a VolunTrack admin naming the org's new main contact.
router.post('/schools/:id/handover', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: me } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    const organizationId = me[0]?.organization_id
    const { rows } = await query('SELECT organization_id FROM schools WHERE id = $1', [req.params.id])
    if (!organizationId || !rows[0] || rows[0].organization_id !== organizationId) {
      return res.status(404).json({ error: 'School not found.' })
    }
    await confirmPassword(req.auth.sub, req.body?.password)
    return res.json(await createHandoverInvite(req, { kind: 'school', targetId: req.params.id, name: req.body?.name, email: req.body?.email }))
  } catch (error) {
    return sendHandoverError(res, error, 'Could not send the handover invite.')
  }
})

router.post('/handover', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: me } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    if (!me[0]?.organization_id) return res.status(404).json({ error: 'Organization not found.' })
    await confirmPassword(req.auth.sub, req.body?.password)
    return res.json(await createHandoverInvite(req, { kind: 'organization', targetId: me[0].organization_id, name: req.body?.name, email: req.body?.email }))
  } catch (error) {
    return sendHandoverError(res, error, 'Could not send the handover invite.')
  }
})

router.post('/admin/:id/handover', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    return res.json(await createHandoverInvite(req, { kind: 'organization', targetId: req.params.id, name: req.body?.name, email: req.body?.email }))
  } catch (error) {
    return sendHandoverError(res, error, 'Could not send the handover invite.')
  }
})

// List invites sent by this organization (scoped — not all invites).
router.get('/invites', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: userRows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    if (!userRows[0]?.organization_id) return res.status(400).json({ error: 'No organization linked to your account.' })

    const { rows } = await query(
      `SELECT id, name, email, status, expires_at, created_at,
         CASE WHEN status = 'pending' AND expires_at < now() THEN 'expired' ELSE status END AS effective_status
       FROM school_invites WHERE organization_id = $1
       ORDER BY created_at DESC`,
      [userRows[0].organization_id],
    )
    return res.json({ invites: rows })
  } catch (error) {
    console.error('organization invites list failed:', error)
    return res.status(500).json({ error: 'Could not fetch invites.' })
  }
})

// List schools created under this organization.
// POST /student-username { email, username } (#1619): the organization sets
// or (empty) removes the username of a student at one of its schools, found
// by the student's email. Locked with the rest of the organization's routes
// while it isn't paid (orgLockGuard, /api/organization prefix).
router.post('/student-username', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: [me] } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    if (!me?.organization_id) return res.status(400).json({ error: 'No organization linked to your account.' })
    const email = String(req.body?.email || '').trim().toLowerCase()
    if (!email || email.length > 254) return res.status(400).json({ error: 'Enter the student’s email.' })
    const { rows: [st] } = await query(
      `SELECT u.id, u.name, u.auth_provider, s.name AS school_name FROM users u JOIN schools s ON s.id = u.school_id
        WHERE lower(u.email) = $1 AND u.role = 'student' AND s.organization_id = $2`,
      [email, me.organization_id],
    )
    if (!st) return res.status(404).json({ error: 'No student with that email at your schools.' })
    const r = await setStudentUsername(st, req.body?.username)
    return r.error ? res.status(r.status).json({ error: r.error }) : res.json({ ...r, name: st.name, school: st.school_name })
  } catch (error) {
    console.error('org student username failed:', error.message)
    return res.status(500).json({ error: 'Could not save the username.' })
  }
})

router.get('/schools', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: userRows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    if (!userRows[0]?.organization_id) return res.status(400).json({ error: 'No organization linked to your account.' })

    const { rows } = await query(
      `SELECT s.id, s.name, s.pin, s.contact_email, s.payment_status, s.plan, s.created_at, s.requirement_template_id,
        (SELECT COUNT(*)::int FROM users WHERE school_id = s.id AND role = 'student') AS student_count,
        -- Approved vs waiting hours this school year (#1799), counts only.
        COALESCE(h.approved_hours, 0)::float AS approved_hours,
        COALESCE(h.pending_hours, 0)::float AS pending_hours,
        COALESCE(h.pending_entries, 0)::int AS pending_entries
       FROM schools s
       LEFT JOIN LATERAL (
         SELECT SUM(l.hours) FILTER (WHERE l.verification_status = 'approved') AS approved_hours,
                SUM(l.hours) FILTER (WHERE l.verification_status = 'pending') AS pending_hours,
                COUNT(*) FILTER (WHERE l.verification_status = 'pending') AS pending_entries
           FROM logs l JOIN users u ON u.id = l.user_id
          WHERE u.school_id = s.id AND u.role = 'student' AND l.date >= $2
       ) h ON true
       WHERE s.organization_id = $1
       ORDER BY s.created_at DESC`,
      [userRows[0].organization_id, schoolYearStart()],
    )
    // A limited login (#1833) doesn't get the schools' join codes.
    if (req.limitedKind) for (const r of rows) delete r.pin
    return res.json({ schools: rows })
  } catch (error) {
    console.error('organization schools list failed:', error)
    return res.status(500).json({ error: 'Could not fetch schools.' })
  }
})

// GET /api/organization/schools/compare (#529): the same few numbers for every
// school the organization owns, side by side — students, how many logged
// anything in the last 30 days, hours this school year (from Aug 1, rejected
// entries left out) and how many have met their hour requirement. Counts only,
// never a student's name.
// GET /api/organization/impact?period=year|all — the impact report for all
// of this org's schools, with a line per school (#563). Counts only.
router.get('/impact', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const period = PERIODS.includes(req.query.period) ? req.query.period : 'year'
  // ?from=&to= (#610): any date range, for grant and board reports.
  const range = rangeFromQuery(req.query)
  if (range?.error) return res.status(400).json({ error: range.error })
  try {
    const { rows: me } = await query(
      'SELECT o.id, o.name FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1',
      [req.auth.sub],
    )
    if (!me[0]) return res.status(404).json({ error: 'Organization not found.' })
    const { rows: schools } = await query('SELECT id FROM schools WHERE organization_id = $1', [me[0].id])
    const ids = schools.map((s) => s.id)
    const [impact, perSchool] = await Promise.all([impactFor(ids, period, new Date(), range), impactBySchool(ids, period, new Date(), range)])
    return res.json({ name: me[0].name, ...impact, schools: perSchool })
  } catch (error) {
    console.error('organization impact failed:', error)
    return res.status(500).json({ error: 'Could not build the impact report.' })
  }
})

// Partner list (#611): the organization's approved nonprofits, shared with
// all its schools. POST takes one partner or { partners: [...] } (a CSV import).
async function myOrg(req) {
  const { rows } = await query(
    'SELECT o.id, o.partners_as_places FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1',
    [req.auth.sub],
  )
  return rows[0] || null
}
async function partnersResponse(org) {
  return { partners: await listPartners(org.id), asPlaces: org.partners_as_places, max: MAX_PARTNERS }
}
const partnerError = (res, error, what) => {
  if (error instanceof PartnerError) return res.status(error.status).json({ error: error.message })
  console.error(`org partners ${what} failed:`, error)
  return res.status(500).json({ error: 'Could not update the partner list.' })
}

router.get('/partners', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    return res.json(await partnersResponse(org))
  } catch (error) { return partnerError(res, error, 'list') }
})

// GET /api/organization/partners/report?from=&to= (#696): hours each partner
// received from the org's students; this school year by default. Counts only.
router.get('/partners/report', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    const range = rangeFromQuery(req.query)
    if (range?.error) return res.status(400).json({ error: range.error })
    const year = schoolYearRange()
    const from = range ? range.from : year.from
    const to = range ? range.to : new Date(new Date(`${year.to}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10)
    const lastDay = range ? range.lastDay : year.to
    return res.json({ from, to: lastDay, ...(await partnerReport(org.id, from, to)) })
  } catch (error) {
    console.error('partner report failed:', error)
    return res.status(500).json({ error: 'Could not build the partner report.' })
  }
})

router.post('/partners', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    const list = Array.isArray(req.body?.partners) ? req.body.partners : [req.body || {}]
    if (list.length === 0) return res.status(400).json({ error: 'That file has no partners in it.' })
    if (list.length > MAX_PARTNERS) return res.status(400).json({ error: `Import up to ${MAX_PARTNERS} partners at a time.` })
    const result = await addPartners(org.id, list)
    return res.status(201).json({ ...result, ...(await partnersResponse(org)) })
  } catch (error) { return partnerError(res, error, 'add') }
})

router.patch('/partners/:id', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    await updatePartner(org.id, req.params.id, req.body || {})
    return res.json(await partnersResponse(org))
  } catch (error) { return partnerError(res, error, 'update') }
})

router.delete('/partners/:id', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    await removePartner(org.id, req.params.id)
    return res.json(await partnersResponse(org))
  } catch (error) { return partnerError(res, error, 'remove') }
})

// --- Partner sign-off (#676) ------------------------------------------------
// The org sends a partner a link; the partner confirms entries naming their
// place with one typed signature. See server/partnerSignoff.js.
const signoffLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const SIGNOFF_MAX_REASON = 500

function siteBase() {
  const first = (process.env.FRONTEND_URL || '').split(',').map((x) => x.trim()).find(Boolean)
  return (first || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
}

// POST: make a new link (replacing the old) and email it to the partner's
// contact when there is one. The link is returned so the org can copy it.
router.post('/partners/:id/signoff-link', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: me } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    const orgId = me[0]?.organization_id
    if (!orgId) return res.status(403).json({ error: 'Not allowed.' })
    const made = await createSignoffLink(orgId, req.params.id, req.auth.sub)
    if (!made) return res.status(404).json({ error: 'Partner not found.' })
    const url = `${siteBase()}/partner-signoff/${made.token}`
    const count = (await entriesForPartner({ name: made.partner.name, organization_id: orgId })).length
    let emailed = false
    const to = made.partner.contact_email
    if (to && validator.isEmail(to) && !/@test\.com$/i.test(to)) {
      const { rows: org } = await query('SELECT name FROM organizations WHERE id = $1', [orgId])
      const orgName = org[0]?.name || 'A school district'
      await sendEmail({
        to,
        subject: `${orgName}: please confirm student volunteer hours at ${made.partner.name}`,
        html: `
          <h2>Confirm student volunteer hours</h2>
          <p>Hi${made.partner.contact_name ? ` ${escapeHtml(made.partner.contact_name)}` : ''},</p>
          <p>${escapeHtml(orgName)} lists ${escapeHtml(made.partner.name)} as a partner. Students logged hours there in VolunTrack${count ? ` (${count} ${count === 1 ? 'entry' : 'entries'} waiting)` : ''}. You can confirm them all with one signature, or send any back with a reason. No account needed.</p>
          <p><a href="${escapeHtml(url)}">Review the hours</a></p>
          <p style="color:#666;font-size:13px">The link works for ${LINK_DAYS} days. Please don't forward it.</p>
          ${emailFooterHtml()}`,
      }).then(() => { emailed = true }).catch((error) => console.error('partner signoff email failed:', error))
    }
    return res.json({ url, emailed, entries: count, expiresInDays: LINK_DAYS })
  } catch (error) {
    console.error('partner signoff link failed:', error)
    return res.status(500).json({ error: 'Could not make a sign-off link.' })
  }
})

// GET (public): the entries waiting at the link's partner.
router.get('/partner-signoff/:token', signoffLimiter, requireDb, async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    const partner = await partnerForToken(req.params.token)
    if (!partner) return res.status(404).json({ error: 'This link has expired or was replaced. Ask the district for a new one.' })
    const entries = await entriesForPartner(partner)
    return res.json({
      partner: partner.name,
      organization: partner.org_name,
      expiresAt: partner.expires_at,
      entries: entries.map((e) => ({ id: e.id, date: e.date, activity: e.activity, hours: e.hours, student: shortName(e.student_name), school: e.school_name })),
    })
  } catch (error) {
    console.error('partner signoff read failed:', error)
    return res.status(500).json({ error: 'Could not load the hours.' })
  }
})

// POST (public) { signerName, signerTitle?, confirm: true, approve: [ids],
// reject: [{ id, reason }] }: one signature covers every decision. Only
// entries still waiting at this partner are changed.
router.post('/partner-signoff/:token', signoffLimiter, requireDb, async (req, res) => {
  try {
    const partner = await partnerForToken(req.params.token)
    if (!partner) return res.status(404).json({ error: 'This link has expired or was replaced. Ask the district for a new one.' })
    const signerName = String(req.body?.signerName || '').trim().replace(/\s+/g, ' ').slice(0, 100)
    const signerTitle = String(req.body?.signerTitle || '').trim().replace(/\s+/g, ' ').slice(0, 100)
    if (signerName.length < 2) return res.status(400).json({ error: 'Type your full name to sign.' })
    if (req.body?.confirm !== true) return res.status(400).json({ error: 'Tick the box to confirm.' })
    const approveIds = Array.isArray(req.body?.approve) ? [...new Set(req.body.approve.map(String))] : []
    const rejects = Array.isArray(req.body?.reject) ? req.body.reject : []
    for (const r of rejects) {
      if (!r || !String(r.reason || '').trim()) return res.status(400).json({ error: 'Give a reason for each entry you send back.' })
    }
    if (approveIds.length + rejects.length === 0) return res.status(400).json({ error: 'Choose at least one entry.' })
    const waiting = new Map((await entriesForPartner(partner)).map((e) => [e.id, e]))
    const signedBy = `${signerName}${signerTitle ? `, ${signerTitle}` : ''} (${partner.name})`
    let approved = 0
    let rejected = 0
    for (const id of approveIds) {
      if (!waiting.has(id)) continue
      const { rowCount } = await query(
        `UPDATE logs SET verification_status = 'approved', verified_by = NULL, review_note = NULL, verification_token = NULL
          WHERE id = $1 AND verification_status IN ('none', 'pending')`,
        [id],
      )
      if (rowCount === 0) continue
      approved += 1
      const e = waiting.get(id)
      emitHours('hours.approved', id)
      recordLogEvent({ logId: id, event: 'approved', byKind: 'partner', byName: signedBy })
      const { rows: u } = await query('SELECT language FROM users WHERE id = $1', [e.student_id])
      const lang = emailLang(u[0]?.language)
      notify(e.student_id, { kind: 'hours_approved', title: et(lang, '{place} confirmed your hours: {what}', { place: partner.name, what: `${e.activity || ''} (${e.hours}h)` }), link: '/reports' })
    }
    for (const r of rejects) {
      const id = String(r.id)
      const reason = String(r.reason).trim().slice(0, SIGNOFF_MAX_REASON)
      if (!waiting.has(id) || approveIds.includes(id)) continue
      const { rowCount } = await query(
        `UPDATE logs SET verification_status = 'rejected', verified_by = NULL, review_note = $2, verification_token = NULL
          WHERE id = $1 AND verification_status IN ('none', 'pending')`,
        [id, reason],
      )
      if (rowCount === 0) continue
      rejected += 1
      const e = waiting.get(id)
      emitHours('hours.rejected', id)
      recordLogEvent({ logId: id, event: 'rejected', byKind: 'partner', byName: signedBy, note: reason })
      const { rows: u } = await query('SELECT language FROM users WHERE id = $1', [e.student_id])
      const lang = emailLang(u[0]?.language)
      notify(e.student_id, { kind: 'hours_rejected', title: et(lang, '{place} sent back: {what}', { place: partner.name, what: `${e.activity || ''} (${e.hours}h)` }), body: et(lang, 'Reason: {reason}', { reason }), link: '/reports' })
    }
    return res.json({ ok: true, approved, rejected })
  } catch (error) {
    console.error('partner signoff failed:', error)
    return res.status(500).json({ error: 'Could not save your decisions.' })
  }
})

// PUT { asPlaces }: whether partner names count as approved places at every school.
router.put('/partners/settings', limiter, requireDb, requireAuth('org'), async (req, res) => {
  if (typeof req.body?.asPlaces !== 'boolean') return res.status(400).json({ error: 'asPlaces must be true or false.' })
  try {
    const org = await myOrg(req)
    if (!org) return res.status(404).json({ error: 'Organization not found.' })
    await query('UPDATE organizations SET partners_as_places = $2 WHERE id = $1', [org.id, req.body.asPlaces])
    forgetPartnerPlaces(org.id)
    return res.json(await partnersResponse({ ...org, partners_as_places: req.body.asPlaces }))
  } catch (error) { return partnerError(res, error, 'settings') }
})

// Who gets the monthly impact email for the whole organization (#573).
async function orgImpactRecipients(req, res, action) {
  try {
    const { rows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    const orgId = rows[0]?.organization_id
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const recipients = action === 'add' ? await addRecipient('organization', orgId, req.body?.email, req.auth.sub)
      : action === 'remove' ? await removeRecipient('organization', orgId, req.params.id)
        : await listRecipients('organization', orgId)
    return res.json({ recipients })
  } catch (error) {
    if (error instanceof RecipientError) return res.status(error.status).json({ error: error.message })
    console.error('org impact recipients failed:', error)
    return res.status(500).json({ error: 'Could not update the list.' })
  }
}
router.get('/impact-recipients', limiter, requireDb, requireAuth('org'), (req, res) => orgImpactRecipients(req, res, 'list'))
router.post('/impact-recipients', limiter, requireDb, requireAuth('org'), (req, res) => orgImpactRecipients(req, res, 'add'))
router.delete('/impact-recipients/:id', limiter, requireDb, requireAuth('org'), (req, res) => orgImpactRecipients(req, res, 'remove'))
// School vs school challenge (#575): the org's running challenge and board.
async function myOrgId(req) {
  const { rows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
  return rows[0]?.organization_id || null
}

router.get('/challenge', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await myOrgId(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const challenge = await activeOrgChallenge(orgId)
    return res.json({ challenge, scoreboard: challenge ? await scoreboard(orgId, challenge) : [] })
  } catch (error) {
    console.error('org challenge read failed:', error)
    return res.status(500).json({ error: 'Could not load the challenge.' })
  }
})

router.post('/challenge', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const title = String(req.body?.title || '').trim()
  const metric = METRICS.includes(req.body?.metric) ? req.body.metric : 'total'
  const startsOn = String(req.body?.startsOn || '')
  const endsOn = String(req.body?.endsOn || '')
  const DATE = /^\d{4}-\d{2}-\d{2}$/
  if (!title || title.length > 120) return res.status(400).json({ error: 'Give the challenge a title (up to 120 characters).' })
  if (!DATE.test(startsOn) || !DATE.test(endsOn) || endsOn < startsOn) return res.status(400).json({ error: 'Pick a start date and an end date after it.' })
  try {
    const orgId = await myOrgId(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    if (await activeOrgChallenge(orgId)) return res.status(409).json({ error: 'End the current challenge before starting a new one.' })
    await query(
      `INSERT INTO org_challenges (id, organization_id, title, metric, starts_on, ends_on, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [uid('ochal'), orgId, title, metric, startsOn, endsOn, req.auth.sub],
    )
    const challenge = await activeOrgChallenge(orgId)
    return res.status(201).json({ challenge, scoreboard: await scoreboard(orgId, challenge) })
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'End the current challenge before starting a new one.' })
    console.error('org challenge create failed:', error)
    return res.status(500).json({ error: 'Could not start the challenge.' })
  }
})

router.post('/challenge/:id/end', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await myOrgId(req)
    const { rowCount } = await query(
      'UPDATE org_challenges SET ended_at = now() WHERE id = $1 AND organization_id = $2 AND ended_at IS NULL',
      [req.params.id, orgId],
    )
    if (rowCount === 0) return res.status(404).json({ error: 'Challenge not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('org challenge end failed:', error)
    return res.status(500).json({ error: 'Could not end the challenge.' })
  }
})

router.get('/schools/compare', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const { rows: userRows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
    const orgId = userRows[0]?.organization_id
    if (!orgId) return res.status(400).json({ error: 'No organization linked to your account.' })
    const now = new Date()
    const yearStart = `${now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1}-08-01`
    const { rows } = await query(
      `SELECT s.id, s.name,
              COUNT(DISTINCT u.id)::int AS students,
              COUNT(DISTINCT u.id) FILTER (WHERE l.created_at >= now() - interval '30 days')::int AS active,
              COALESCE(SUM(l.hours) FILTER (WHERE l.date >= $2), 0)::float AS year_hours
         FROM schools s
         LEFT JOIN users u ON u.school_id = s.id AND u.role = 'student'
         LEFT JOIN logs l ON l.user_id = u.id AND COALESCE(l.verification_status, 'none') <> 'rejected'
        WHERE s.organization_id = $1
        GROUP BY s.id
        ORDER BY s.name`,
      [orgId, yearStart],
    )
    const schools = await Promise.all(rows.map(async (r) => {
      const progress = await schoolProgress(r.id).catch(() => null)
      const withGoal = progress ? progress.students.filter((s) => s.target) : []
      return {
        id: r.id,
        name: r.name,
        students: r.students,
        active: r.active,
        yearHours: Math.round(r.year_hours * 10) / 10,
        withGoal: withGoal.length,
        met: withGoal.filter((s) => s.remaining <= 0).length,
      }
    }))
    return res.json({ yearStart, schools })
  } catch (error) {
    console.error('organization compare failed:', error)
    return res.status(500).json({ error: 'Could not compare schools.' })
  }
})

// Aug 1 of the current school year, as YYYY-MM-DD.
function schoolYearStart(now = new Date()) {
  return `${now.getUTCMonth() >= 7 ? now.getUTCFullYear() : now.getUTCFullYear() - 1}-08-01`
}

async function orgIdOf(req) {
  const { rows } = await query('SELECT organization_id FROM users WHERE id = $1', [req.auth.sub])
  return rows[0]?.organization_id || null
}

// GET|PUT /api/organization/profile (#1799): the organization's name and
// public details. The contact email and customer ID are shown, not edited
// here (changing who we bill goes through us).
const profileOut = (o) => ({
  name: o.name,
  contactEmail: o.contact_email || '',
  accountCode: o.account_code || '',
  about: o.profile_about || '',
  website: o.profile_website || '',
  phone: o.profile_phone || '',
  address: o.profile_address || '',
  createdAt: o.created_at,
})
const PROFILE_COLS = 'name, contact_email, account_code, profile_about, profile_website, profile_phone, profile_address, created_at'

// ---------------------------------------------------------------------------
// Extra logins (#1801, #1833): the organization's main account adds read-only
// logins for an auditor / district viewer (district reports only, no student
// contact details) or a billing admin (invoices and plan only). They are
// 'org' accounts with users.access_level set; limitedAccessGuard keeps each
// to its routes. Only the main account (access_level NULL) manages them.
// ---------------------------------------------------------------------------
const MAX_ORG_HELPERS = 10

async function mainOrgId(req) {
  const { rows } = await query('SELECT organization_id, access_level FROM users WHERE id = $1', [req.auth.sub])
  if (!rows[0]?.organization_id || rows[0].access_level) return null
  return rows[0].organization_id
}

router.get('/helpers', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await mainOrgId(req)
    if (!orgId) return res.status(403).json({ error: 'Only your organization’s main account can do this.' })
    const { rows } = await query(
      `SELECT id, name, email, access_level, created_at FROM users
        WHERE organization_id = $1 AND role = 'org' AND access_level IS NOT NULL ORDER BY created_at DESC`,
      [orgId],
    )
    return res.json({ helpers: rows, max: MAX_ORG_HELPERS })
  } catch (error) {
    console.error('org helpers list failed:', error)
    return res.status(500).json({ error: 'Could not load the logins.' })
  }
})

router.post('/helpers', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const name = String(req.body?.name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = req.body?.password
  const level = readOrgHelperLevel(req.body?.access)
  if (!name || name.length > 100) return res.status(400).json({ error: 'Name is required.' })
  if (!email || !validator.isEmail(email) || email.length > 254) return res.status(400).json({ error: 'Valid email required.' })
  if (!password || String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  if (isWeakPassword(password)) return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  if (!level) return res.status(400).json({ error: 'Pick what this login can do.' })
  try {
    const orgId = await mainOrgId(req)
    if (!orgId) return res.status(403).json({ error: 'Only your organization’s main account can do this.' })
    const { rows: count } = await query(
      `SELECT COUNT(*)::int AS n FROM users WHERE organization_id = $1 AND role = 'org' AND access_level IS NOT NULL`, [orgId])
    if (count[0].n >= MAX_ORG_HELPERS) return res.status(409).json({ error: `You can add up to ${MAX_ORG_HELPERS} logins.` })
    const taken = await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])
    if (taken.rowCount > 0) return res.status(409).json({ error: 'An account with that email already exists.' })
    const userId = uid('usr')
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, organization_id, access_level)
       VALUES ($1, 'org', $2, $3, $4, $5, $6)`,
      [userId, name, email, await hashPassword(password), orgId, level],
    )
    emailAccountId(userId) // #1502, not awaited
    recordAudit(req, { action: AUDIT.ACCESS_LEVEL_CHANGED, objectType: 'user', objectId: userId, meta: { added: true, access: level, organizationId: orgId } })
    return res.status(201).json({ ok: true, id: userId })
  } catch (error) {
    console.error('org helper add failed:', error)
    return res.status(500).json({ error: 'Could not add the login.' })
  }
})

router.put('/helpers/:id', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const level = readOrgHelperLevel(req.body?.access)
  if (!level) return res.status(400).json({ error: 'Pick what this login can do.' })
  try {
    const orgId = await mainOrgId(req)
    if (!orgId) return res.status(403).json({ error: 'Only your organization’s main account can do this.' })
    const { rowCount } = await query(
      `UPDATE users SET access_level = $3 WHERE id = $1 AND organization_id = $2 AND role = 'org' AND access_level IS NOT NULL`,
      [req.params.id, orgId, level],
    )
    if (!rowCount) return res.status(404).json({ error: 'Login not found.' })
    forgetLimits(req.params.id)
    recordAudit(req, { action: AUDIT.ACCESS_LEVEL_CHANGED, objectType: 'user', objectId: req.params.id, meta: { access: level, organizationId: orgId } })
    return res.json({ ok: true, access: level })
  } catch (error) {
    console.error('org helper change failed:', error)
    return res.status(500).json({ error: 'Could not change that.' })
  }
})

router.delete('/helpers/:id', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await mainOrgId(req)
    if (!orgId) return res.status(403).json({ error: 'Only your organization’s main account can do this.' })
    const { rowCount } = await query(
      `DELETE FROM users WHERE id = $1 AND organization_id = $2 AND role = 'org' AND access_level IS NOT NULL`,
      [req.params.id, orgId],
    )
    if (!rowCount) return res.status(404).json({ error: 'Login not found.' })
    recordAudit(req, { action: AUDIT.ACCESS_LEVEL_CHANGED, objectType: 'user', objectId: req.params.id, meta: { removed: true, organizationId: orgId } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('org helper remove failed:', error)
    return res.status(500).json({ error: 'Could not remove the login.' })
  }
})

router.get('/profile', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await orgIdOf(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const { rows } = await query(`SELECT ${PROFILE_COLS} FROM organizations WHERE id = $1`, [orgId])
    if (!rows[0]) return res.status(404).json({ error: 'Organization not found.' })
    return res.json({ profile: profileOut(rows[0]) })
  } catch (error) {
    console.error('organization profile read failed:', error)
    return res.status(500).json({ error: 'Could not load your profile.' })
  }
})

router.put('/profile', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const { profile, error } = readOrgProfile(req.body || {})
  if (error) return res.status(400).json({ error })
  try {
    const orgId = await orgIdOf(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const { rows } = await query(
      `UPDATE organizations SET name = $2, profile_about = $3, profile_website = $4, profile_phone = $5, profile_address = $6
        WHERE id = $1 RETURNING ${PROFILE_COLS}`,
      [orgId, profile.name, profile.about, profile.website, profile.phone, profile.address],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Organization not found.' })
    return res.json({ profile: profileOut(rows[0]) })
  } catch (err) {
    console.error('organization profile save failed:', err)
    return res.status(500).json({ error: 'Could not save your profile.' })
  }
})

// Events across the district: the organization's own, its schools'
// advisers', and its partners' (the same set as the embed widget).
const DISTRICT_EVENTS_SQL = `(t.organization_id = $1
  OR (u.school_id IN (SELECT id FROM schools WHERE organization_id = $1) AND u.role IN ('school', 'school_staff'))
  OR lower(u.email) IN (SELECT lower(contact_email) FROM org_partners WHERE organization_id = $1 AND contact_email IS NOT NULL))`

// GET /api/organization/calendar?month=YYYY-MM (#1799): every district event
// that month, with who posted it, its school, and sign-up counts (all
// sign-ups, and those from the district's own students). Counts only.
router.get('/calendar', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const orgId = await orgIdOf(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const { rows: [{ d }] } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)
    const range = monthRange(req.query.month, d)
    const { rows } = await query(
      `SELECT t.id, t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location, t.is_online, t.slots_total, t.status,
              t.cancelled_at IS NOT NULL AS cancelled, t.creator_name,
              COALESCE(t.organization_id = $1, false) AS from_org,
              sc.name AS school_name,
              (SELECT COUNT(*)::int FROM public_task_signups su WHERE su.task_id = t.id AND su.status IN ('pending', 'approved')) AS signed_up,
              (SELECT COUNT(*)::int FROM public_task_signups su JOIN users st ON st.id = su.user_id
                 WHERE su.task_id = t.id AND su.status IN ('pending', 'approved')
                   AND st.school_id IN (SELECT id FROM schools WHERE organization_id = $1)) AS our_students,
              (SELECT COUNT(*)::int FROM public_task_signups su WHERE su.task_id = t.id AND su.checked_in_at IS NOT NULL) AS checked_in
         FROM public_tasks t JOIN users u ON u.id = t.created_by
         LEFT JOIN schools sc ON sc.id = u.school_id AND sc.organization_id = $1
        WHERE t.date BETWEEN $2 AND $3 AND ${DISTRICT_EVENTS_SQL}
        ORDER BY t.date, t.time NULLS LAST
        LIMIT 500`,
      [orgId, range.from, range.to],
    )
    return res.json({ ...range, today: d, events: rows })
  } catch (error) {
    console.error('organization calendar failed:', error)
    return res.status(500).json({ error: 'Could not load the calendar.' })
  }
})

// GET /api/organization/roster?from=&to=&school=&task= (#1799): sign-ups and
// check-ins by the district's own students, across all its schools, for any
// event (not only district ones). Names and school, never emails. Audited.
router.get('/roster', limiter, requireDb, requireAuth('org'), async (req, res) => {
  const day = (v) => (isValidDateString(String(v || '')) ? String(v) : null)
  try {
    const orgId = await orgIdOf(req)
    if (!orgId) return res.status(404).json({ error: 'Organization not found.' })
    const { rows: [{ d }] } = await query(`SELECT to_char((now() AT TIME ZONE 'America/Chicago')::date, 'YYYY-MM-DD') AS d`)
    const from = day(req.query.from) || d
    const to = day(req.query.to) || (await query(`SELECT to_char($1::date + 30, 'YYYY-MM-DD') AS t`, [from])).rows[0].t
    if (to < from) return res.status(400).json({ error: 'The end date is before the start date.' })
    const params = [orgId, from, to]
    let extra = ''
    if (req.query.school) { params.push(String(req.query.school)); extra += ` AND st.school_id = $${params.length}` }
    if (req.query.task) { params.push(String(req.query.task)); extra += ` AND t.id = $${params.length}` }
    const { rows } = await query(
      `SELECT su.id, su.status, su.checked_in_at, su.checked_out_at, su.attendance_status,
              t.id AS task_id, t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time,
              st.name AS student_name, sc.id AS school_id, sc.name AS school_name
         FROM public_task_signups su
         JOIN public_tasks t ON t.id = su.task_id
         JOIN users st ON st.id = su.user_id AND st.role = 'student'
         JOIN schools sc ON sc.id = st.school_id AND sc.organization_id = $1
        WHERE t.date BETWEEN $2 AND $3${extra}
        ORDER BY t.date, t.time NULLS LAST, t.title, sc.name, st.name
        LIMIT 1000`,
      params,
    )
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, organizationId: orgId, objectType: 'org_roster', meta: { from, to, rows: rows.length } })
    const out = rows.map((r) => ({
      id: r.id, taskId: r.task_id, title: r.title, date: r.date, time: r.time,
      student: r.student_name, schoolId: r.school_id, school: r.school_name,
      state: rosterStatus(r), checkedInAt: r.checked_in_at, checkedOutAt: r.checked_out_at,
    }))
    return res.json({ from, to, signups: out, truncated: rows.length === 1000 })
  } catch (error) {
    console.error('organization roster failed:', error)
    return res.status(500).json({ error: 'Could not load the sign-ups.' })
  }
})

export default router
