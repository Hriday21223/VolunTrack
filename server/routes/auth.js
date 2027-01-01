import express from 'express'
import { validateAvatar } from '../avatar.js'
import { inviterForCode, INVITE_ROLES } from './invites.js'
import rateLimit from '../limiter.js'
import { signInKey } from '../rateKey.js'
import validator from 'validator'
import bcrypt from '../bcrypt.js'
import * as OTPAuth from 'otpauth'
import crypto from 'crypto'
import { query, hasDatabase } from '../db.js'
import { uid, generateToken, generateNumericCode } from '../ids.js'
import { issueSignupCode, useSignupCode, SIGNUP_CODE_TTL_MINUTES, SIGNUP_CODE_MAX_ATTEMPTS, SIGNUP_CODE_RESEND_SECONDS } from '../signupCodes.js'
import { signupPlatform } from '../platform.js'
import { escapeHtml } from '../html.js'
import { noteSignIn, sessionClaims, listDevices, signOutDevice, spendSignOutLink, signOutLinkUser, hasSignedInApp } from '../signInAlerts.js'
import { hashPassword, verifyPassword, signToken, signTempToken, verifyTempToken, requireAuth,
         signEnrollmentToken, requireAuthOrEnrollment, mfaRequiredForRole, endSessions, refusePaused, signParentHelpToken } from '../auth.js'
import { isWeakPassword, WEAK_PASSWORD_MESSAGE } from '../validate.js'
import { signInPolicyForEmail, policyForUser } from '../policy.js'
import { gradeAllowed, emailKey } from '../requirements.js'
import { verifyTurnstile, turnstileResult } from '../turnstile.js'
import { turnstileUnlessMonitor } from '../monitor.js'
import { recordAuditNow, AUDIT } from '../audit.js'
import { sendWelcomeEmail, sendParentConsentEmail, sendSignupCodeEmail, sendAccountDeletedEmail,
         sendEmailChangeCodeEmail, sendEmailChangedNotice, sendEmailOtpEmail, hasEmail, forLog, sendSecurityChangeEmail, sendNewBackupCodesEmail } from '../email.js'
import { emailAccountId } from '../accountIdEmail.js'
import { hasPasskeys } from '../passkeys.js'
import { checkSignupAge, turns13On, MIN_AGE } from '../ageRules.js'
import { loginEmailFrom, isChildEmail, usernameOf, cleanUsername, usernameToCheck, USERNAME_ROLES, LOGIN_USERNAME_ROLES } from '../childAccounts.js'
import { usernameTaken } from '../usernames.js'
import { APP_LANGUAGES, requestAppLang, requestLang } from '../emailStrings.js'
import { useSocialTicket, linkSocialLogin, randomPassword } from './authSocial.js'
import { upcomingEventsFor, notifyEventsCancelledByDeletion } from './school.js'

import { legalVersionFor } from '../legal.js'
import { accountTypeProblem } from '../accountType.js'
const router = express.Router()
import { asciiAddress } from '../inputSafety.js'
import { signInPasskeyOptions } from './passkeys.js'
import { earlyAccessProblem, spendEarlyAccess, giveBackEarlyAccess } from '../earlyAccess.js'
import { accountForResetToken, spendResetToken } from '../pictureKeyReset.js'
import { readPicks, readNewKey, stepsFor, pictureKeyUsable, MAX_TRIES as PICTURE_MAX_TRIES, LOCK_MINUTES as PICTURE_LOCK_MINUTES } from '../pictureKey.js'

// Consecutive wrong TOTP codes before an account is briefly locked.
const TOTP_MAX_ATTEMPTS = 8

// Rate limit auth endpoints to prevent brute force attacks
// 20 tries per address and email (signInKey), plus 300 per address in all:
// a class signing in together on school Wi-Fi shares one address.
const authLimiter = [
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  }),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyGenerator: signInKey,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  }),
]

// Input validation helpers
function validateEmail(email) {
  const trimmed = email.trim().toLowerCase()
  // Plain letters only (#1398), see server/inputSafety.js.
  // Checked before lower-casing, which turns some look-alikes into plain letters.
  if (!asciiAddress(email.trim()) || !validator.isEmail(trimmed)) {
    return null
  }
  // Additional length check to prevent excessively long emails
  if (trimmed.length > 254) {
    return null
  }
  return trimmed
}

function validateName(name) {
  const trimmed = name.trim()
  // Allow letters, spaces, hyphens, apostrophes - common in names
  if (!validator.isLength(trimmed, { min: 1, max: 100 })) {
    return null
  }
  if (!/^[\p{L}\s\-''.]+$/u.test(trimmed)) {
    return null
  }
  return trimmed
}

function validatePassword(password) {
  if (!validator.isLength(password, { min: 8, max: 128 })) {
    return null
  }
  return password
}

function validateGrade(grade) {
  if (!grade) return null
  const trimmed = grade.trim()
  if (!validator.isLength(trimmed, { max: 20 })) {
    return null
  }
  return trimmed
}

function validateStudentIdNumber(id) {
  if (!id) return null
  const trimmed = id.trim()
  if (!validator.isLength(trimmed, { max: 40 })) {
    return null
  }
  return trimmed
}

function validateSyncPin(pin) {
  if (!pin) return null
  const trimmed = pin.trim()
  if (!/^\d{5}$/.test(trimmed)) {
    return null
  }
  return trimmed
}

// A sync PIN is the whole credential for POST /sync-login, so it lives only
// long enough to type into the other device (#313). One without an expiry
// was set before this existed and counts as expired.
const SYNC_PIN_TTL_MINUTES = 15

function syncPinLive(row) {
  return Boolean(row.sync_pin && row.sync_pin_expires_at && new Date(row.sync_pin_expires_at) > new Date())
}

// Frees the numbers held by expired PINs, so the uniqueness check doesn't
// refuse a PIN nobody can use any more.
async function clearExpiredSyncPins() {
  await query(
    `UPDATE users SET sync_pin = NULL, sync_pin_expires_at = NULL
      WHERE sync_pin IS NOT NULL AND (sync_pin_expires_at IS NULL OR sync_pin_expires_at <= now())`,
  )
}

const SET_SYNC_PIN = `UPDATE users SET sync_pin = $1, sync_pin_expires_at = now() + interval '${SYNC_PIN_TTL_MINUTES} minutes'
                       WHERE id = $2 RETURNING *`

export function publicUser(row) {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    email: row.email,
    // A parent-made child account signs in with this instead (#1372).
    username: usernameOf(row.email),
    // A username a student or parent picked to sign in with (#1619).
    loginName: row.username || null,
    // Their own short ID to quote to the help desk (#1158).
    accountCode: row.account_code || null,
    schoolId: row.school_id,
    schoolPaymentStatus: row.school_payment_status ?? null,
    // 'club' (free, never payment-locked) or 'school' (#506).
    schoolPlan: row.school_plan ?? null,
    // A co-admin is asked once whether they're a counselor (#972).
    caseloadAsked: row.role === 'school_staff' ? Boolean(row.caseload_asked_at) : true,
    // Set when the school belongs to an organization, which pays for it (#962).
    schoolOrgName: row.school_org_name ?? null,
    schoolOrgPaymentStatus: row.school_org_payment_status ?? null,
    // Why the school (or its organization) is locked, while it is (#1320).
    schoolLockReason: row.school_payment_status !== 'paid' ? row.school_lock_reason ?? null : null,
    schoolLockInvoices: row.school_payment_status !== 'paid' ? row.school_lock_invoices ?? null : null,
    schoolOrgLockReason: row.school_org_payment_status !== 'paid' ? row.school_org_lock_reason ?? null : null,
    // View-only while a payment is pending at the bank (#1323).
    schoolLimited: Boolean(row.school_org_name ? row.school_org_unlocked_for_pending : row.school_unlocked_for_pending),
    // The school's own logo and colour, shown in the app's side menu (#930).
    schoolName: row.school_name ?? null,
    schoolContactEmail: row.school_contact_email ?? null,
    schoolLogoUrl: row.school_logo_url ?? null,
    schoolBrandColor: row.school_brand_color ?? null,
    // So this device's sign-in page can show the school next time (#934).
    schoolCode: row.school_code ?? null,
    grade: row.grade,
    studentIdNumber: row.student_id_number,
    // Their profile picture (#1657), a small JPEG data URL or null.
    avatar: row.avatar || null,
    // Self-declared at sign-up (parent-approved). The app keeps public-facing
    // asks, like the review popup, away from these accounts.
    under13: row.under_13 === true,
    // An expired PIN no longer signs anyone in, so it isn't shown either.
    syncPin: syncPinLive(row) ? row.sync_pin : null,
    syncPinExpiresAt: syncPinLive(row) ? row.sync_pin_expires_at : null,
    totpEnabled: row.totp_enabled,
    // How many backup codes are still unused (#1716); never the codes.
    backupCodesLeft: backupCodesLeft(row.backup_codes),
    hasPictureKey: Boolean(row.picture_key_hash),
    emailOtpEnabled: Boolean(row.email_otp_enabled),
    // 'sso' accounts have no password, so the UI asks them to confirm
    // sensitive actions (account deletion) a different way.
    authProvider: row.auth_provider ?? 'password',
    // Non-null means this account must enrol in MFA by that date; the UI uses
    // it to nag during the grace window.
    mfaRequiredAt: row.mfa_required_at ?? null,
    // App language last sent by PUT /me/language (null = never), so the app
    // can tell when this device's choice still needs sending.
    language: row.language ?? null,
    // The Terms / Privacy version they accepted (#689). The live-check robot
    // counts as current so the notice never blocks its checks.
    // Welcome tours already seen on any device (#736).
    toursSeen: Array.isArray(row.tours_seen) ? row.tours_seen : [],
    // Whether an away-lock unlock PIN is set (#871); never the PIN itself.
    hasUnlockPin: Boolean(row.unlock_pin_hash),
    accountTypeChanged: Boolean(row.account_type_changed_at),
    // A student their adviser lets post events (#1801).
    clubLeader: row.role === 'student' && Boolean(row.club_leader_at),
    // Read-only and limited logins (#1833, src/lib/limitedAccess.js): the
    // server enforces them; the dashboards only hide what it would refuse.
    accessLevel: ['school_staff', 'org'].includes(row.role) ? (row.access_level || null) : null,
    graduated: row.role === 'student' && Boolean(row.graduated_at),
    // Google, Apple and school sign-in accounts have none.
    hasPassword: Boolean(row.password_hash),
    legalVersion: row.email && process.env.MONITOR_EMAIL && row.email.toLowerCase() === process.env.MONITOR_EMAIL.toLowerCase() ? legalVersionFor(row.role) : (row.legal_version ?? null),
    createdAt: row.created_at,
  }
}

export const USER_WITH_SCHOOL_SELECT = `
  SELECT u.*, s.payment_status AS school_payment_status, s.plan AS school_plan,
         s.name AS school_name, s.brand_logo_url AS school_logo_url, s.brand_color AS school_brand_color,
         s.pin AS school_code, s.student_contact_email AS school_contact_email,
         -- A school in an organization is paid for by it (#962).
         so.name AS school_org_name, so.payment_status AS school_org_payment_status,
         -- Why it's locked (#1320): the school's own, or its organization's.
         s.lock_reason AS school_lock_reason, s.lock_invoices AS school_lock_invoices, so.lock_reason AS school_org_lock_reason,
         s.unlocked_for_pending AS school_unlocked_for_pending, so.unlocked_for_pending AS school_org_unlocked_for_pending
  FROM users u LEFT JOIN schools s ON s.id = u.school_id
               LEFT JOIN organizations so ON so.id = s.organization_id
`

function requireDb(_req, res, next) {
  if (!hasDatabase()) {
    return res.status(503).json({ error: 'Server database is not configured.' })
  }
  next()
}

// Checks a self sign-up (student, Volunteer Task Maker or parent). Shared by
// /register/send-code, so a code is only emailed for a sign-up that would
// otherwise succeed, and /register itself. → { error } or the cleaned fields.
function readSignup(body) {
  const name = validateName(body.name || '')
  const email = validateEmail(body.email || '')
  const password = validatePassword(body.password || '')
  const grade = validateGrade(body.grade || '')
  const studentIdNumber = validateStudentIdNumber(body.studentIdNumber || '')
  const role = ['volunteer', 'parent'].includes(body.role) ? body.role : 'student'

  if (!name) return { error: 'Name is required and must be valid.' }
  if (!email) return { error: 'Enter a valid email address.' }
  if (isChildEmail(email)) return { error: 'Enter a valid email address.' }
  if (!password) return { error: 'Password must be at least 8 characters.' }
  if (isWeakPassword(password)) return { error: WEAK_PASSWORD_MESSAGE }
  // An optional username to sign in with (#1619), students and parents only.
  const usernameRaw = String(body.username || '').trim()
  const username = USERNAME_ROLES.includes(role) && usernameRaw ? cleanUsername(usernameRaw) : null
  if (USERNAME_ROLES.includes(role) && usernameRaw && !username) return { error: 'Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).' }

  // Every self sign-up gives a date of birth, used only for the age rules in
  // server/ageRules.js and never stored. A student under 13 needs a parent or
  // guardian to approve by email before the account can be used (see
  // parentConsent.js). Only this route asks: a student a school adds, or one
  // arriving through school SSO, is covered by the school's own consent.
  const ageCheck = checkSignupAge(role, body.dateOfBirth)
  if (ageCheck.error) return { error: ageCheck.error }
  // `under13: true` from the form is honoured too: it is set when this device
  // already entered an under-13 date, and it can only make the check stricter.
  const under13 = role === 'student' && (ageCheck.under13 || body.under13 === true)
  const parentEmail = under13 ? validateEmail(body.parentEmail || '') : ''
  if (under13) {
    if (!parentEmail) return { error: "Enter your parent or guardian's email address." }
    // emailKey: kid+mom@gmail.com is the child's own inbox, not a parent's.
    if (emailKey(parentEmail) === emailKey(email)) return { error: "Your parent or guardian's email must be different from yours." }
    // Without a way to reach the parent the account could never be unlocked.
    if (!hasEmail()) return { error: 'We cannot send the approval email right now. Please try again later.', status: 503 }
  }
  return { name, email, password, grade, studentIdNumber, role, under13, parentEmail, turns13: under13 ? turns13On(body.dateOfBirth) : null, username }
}


// The emailed sign-up code (#310): six digits, good for 10 minutes and one
// use, and dead after SIGNUP_CODE_MAX_ATTEMPTS wrong guesses — 5 tries at a
// million values is what makes six digits enough.

// Under-13 requests nobody approved are not kept: 14 days, then the account
// goes — before the email check, so the address can be used again. Sign-up
// codes go a day after expiring; until then a late entry is told it expired.
async function pruneStaleSignups() {
  await query(
    `DELETE FROM users
      WHERE parental_consent_status = 'pending'
        AND parent_consent_requested_at < now() - interval '${PARENT_CONSENT_TTL_DAYS} days'`,
  ).catch((e) => console.error('pending-consent prune failed:', e.message))
  await query("DELETE FROM signup_codes WHERE expires_at < now() - interval '1 day'")
    .catch((e) => console.error('sign-up code prune failed:', e.message))
}

// Sends the code. This, not /register, carries the CAPTCHA: it is the request
// that makes us email an address, and /register can't succeed without a code
// that came from here.
router.post('/register/send-code', authLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const signup = readSignup(req.body)
  if (signup.error) return res.status(signup.status || 400).json({ error: signup.error })
  const { email } = signup

  try {
    await pruneStaleSignups()
    const existing = await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'That email is already used. Sign in, or enter a different email.' })
    }
    if (signup.username && await usernameTaken(signup.username)) return res.status(409).json({ error: 'That username is taken. Try another one.' })
    // Invite-only until launch (server/earlyAccess.js): checked, not spent.
    const early = await earlyAccessProblem(req.body?.earlyAccessCode, signup.role)
    if (early) return res.status(early.status).json({ error: early.error, earlyAccess: true })
    const issued = await issueSignupCode(email, requestLang(req), { kind: 'person', nudge: !signup.under13 })
    if (!issued.ok) return res.status(issued.status).json({ error: issued.error })
    return res.json({ ok: true, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES })
  } catch (error) {
    console.error('send sign-up code failed:', error)
    return res.status(500).json({ error: 'Could not send the verification code.' })
  }
})

router.post('/register', authLimiter, requireDb, async (req, res) => {
  // Coming from Google or Apple (#661): the provider already verified the
  // email, so the ticket stands in for the emailed code, and the account gets
  // a random password (they sign in with the provider, or reset it later).
  const viaSocial = typeof req.body?.socialTicket === 'string' && req.body.socialTicket.length > 0
  if (viaSocial) req.body = { ...req.body, password: randomPassword() }
  const signup = readSignup(req.body)
  if (signup.error) return res.status(signup.status || 400).json({ error: signup.error })
  const { name, email, password, grade, studentIdNumber, role, under13, parentEmail, turns13, username } = signup

  let earlyId = null
  try {
    await pruneStaleSignups()
    const existing = await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'That email is already used. Sign in, or enter a different email.' })
    }
    // Checked before the code is spent, so a taken name doesn't cost it.
    if (username && await usernameTaken(username)) return res.status(409).json({ error: 'That username is taken. Try another one.' })
    // Invite-only until launch: one use of the code, given back if the
    // account can't be made. Spent before the emailed code, so a used-up
    // invite doesn't cost them that code.
    const early = await spendEarlyAccess(req.body?.earlyAccessCode, role)
    if (early.problem) return res.status(early.problem.status).json({ error: early.problem.error, earlyAccess: true })
    earlyId = early.id
    let social = null
    if (viaSocial) {
      social = await useSocialTicket(req.body.socialTicket, email)
      if (!social) {
        giveBackEarlyAccess(earlyId)
        return res.status(400).json({ error: 'That sign-up link expired. Try Google or Apple again.' })
      }
    } else {
      const codeProblem = await useSignupCode(email, req.body.emailCode)
      if (codeProblem) {
        giveBackEarlyAccess(earlyId)
        return res.status(codeProblem.status).json({ error: codeProblem.error })
      }
    }
    const hash = await hashPassword(password)
    const id = uid('usr')
    const { rows } = await query(
      `INSERT INTO users (id, role, name, email, password_hash, grade, student_id_number, signup_platform, language, legal_version, legal_accepted_at, username)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), $11)
       RETURNING *`,
      // The app's language at sign-up (#604), so the first emails already use it.
      // The sign-up form's "I agree" box covers the current Terms / Privacy (#689).
      [id, role, name, email, hash, grade || null, studentIdNumber || null, signupPlatform(req), requestAppLang(req) !== 'en' ? requestAppLang(req) : null, legalVersionFor(role), username],
    )
    earlyId = null // the account exists; the use stays spent
    if (early.id) query('UPDATE users SET early_access_code_id = $1 WHERE id = $2', [early.id, id]).catch(() => {})
    if (social) await linkSocialLogin(rows[0].id, social)
    const user = publicUser(rows[0])
    // Signed up through a friend's invite link (#493): remember who, so the
    // friend's count goes up. A bad or stale code is ignored — it must never
    // stop the sign-up.
    if (req.body.inviteCode && INVITE_ROLES.includes(role)) {
      try {
        const inviter = await inviterForCode(req.body.inviteCode)
        if (inviter && inviter.id !== id) await query('UPDATE users SET invited_by = $1 WHERE id = $2', [inviter.id, id])
      } catch (error) {
        console.error('invite link not recorded:', error.message)
      }
    }
    if (under13) {
      const token = generateToken()
      await query(
        `UPDATE users
            SET under_13 = true, parental_consent_status = 'pending', parent_consent_email = $1,
                parent_consent_token = $2, parent_consent_requested_at = now(), parent_consent_sent_at = now(),
                turns_13_on = $4
          WHERE id = $3`,
        [parentEmail, token, id, turns13],
      )
      await sendParentConsentEmail({ to: parentEmail, childName: user.name, childEmail: user.email, token, language: requestLang(req) })
      // No session and no welcome email: nothing is usable until the parent approves.
      return res.status(201).json({ pendingParentalConsent: true })
    }
    await sendWelcomeEmail({ to: user.email, name: user.name, role: user.role, language: requestLang(req) })
    emailAccountId(user.id, requestLang(req)) // #1502, not awaited
    noteSignIn(req, user, { alert: false }) // new-device email (#886); not awaited
    return res.status(201).json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    if (earlyId) giveBackEarlyAccess(earlyId)
    if (error.code === '23505' && String(error.constraint || '').includes('username')) return res.status(409).json({ error: 'That username is taken. Try another one.' })
    console.error('register failed:', error)
    return res.status(500).json({ error: 'Could not create account.' })
  }
})

// How long an under-13 sign-up waits for its parent before it is deleted.
export const PARENT_CONSENT_TTL_DAYS = 14

// Re-send the parent's approval email when the child tries to sign in, at
// most once an hour so the sign-in form can't be used to flood an inbox.
async function resendParentConsent(row) {
  if (!row.parent_consent_email || !row.parent_consent_token || !hasEmail()) return false
  const last = row.parent_consent_sent_at ? new Date(row.parent_consent_sent_at).getTime() : 0
  if (Date.now() - last < 60 * 60 * 1000) return false
  try {
    await query('UPDATE users SET parent_consent_sent_at = now() WHERE id = $1', [row.id])
    await sendParentConsentEmail({ to: row.parent_consent_email, childName: row.name, childEmail: row.email, token: row.parent_consent_token, language: row.language })
    return true
  } catch (error) {
    console.error('parent consent resend failed:', error.message)
    return false
  }
}

// The second step an account owes after its password, or null if none.
// `methods` lists what it can answer with; `requiresTotp` stays true for any
// second factor so a client from before passkeys still stops at a 2FA step
// rather than treating the response as a failed sign-in.
async function secondFactorChallenge(row, { signIn = false } = {}) {
  const methods = []
  if (row.totp_enabled) methods.push('totp')
  // The passkey challenge comes along (#1471), saving the page a round trip
  // before the prompt; making it also tells whether there are passkeys at
  // all (null = none), so that's not asked separately (#1473). If making it
  // fails, the page asks for it as before.
  let passkeyOptions = null
  try {
    passkeyOptions = await signInPasskeyOptions(row.id)
    if (passkeyOptions) methods.push('passkey')
  } catch (e) {
    console.error('passkey options with sign-in failed:', e.message)
    if (await hasPasskeys(row.id)) methods.push('passkey')
  }
  // Only where an emailed code is allowed at all (emailOtpAllowed): for
  // school, staff, org and admin accounts it must never stand in for the
  // authenticator or passkey their role requires.
  if (row.email_otp_enabled && emailOtpAllowed(row)) methods.push('email')
  if (methods.length === 0) return null
  // Picture key: only as a backup for a passkey or authenticator.
  if (pictureKeyUsable(row, methods.includes('passkey'))) methods.push('picture')
  // Approving on the phone app (Dec 22, 2026, routes/phoneApproval.js): only
  // at a real sign-in, for accounts that already have a second step and may
  // use an easy one, and only when one of its phone apps is signed in.
  if (signIn && emailOtpAllowed(row)) {
    try {
      if (await hasSignedInApp(row.id)) methods.push('phone')
    } catch (e) { console.error('phone approval check failed:', e.message) }
  }
  const challenge = { requiresTotp: true, methods, tempToken: signTempToken(publicUser(row), signIn ? { signIn: true } : null) }
  if (passkeyOptions) challenge.passkeyOptions = passkeyOptions
  return challenge
}

// After a second step checks out (#1820), before any session: the same gates
// as the other ways in (passkey, phone approval), checked again because the
// temp token outlives the password step by up to five minutes, and the
// parent-help step-up (#1370) ends in its own short token, never a session.
// Sends the answer itself and returns true when the caller must stop.
async function stopAfterSecondStep(req, res, row, payload) {
  if (refusePaused(row, res)) return true
  if (payload.forAction === 'parent-help') {
    res.json({ stepUpToken: signParentHelpToken(row.id) })
    return true
  }
  const locked = await accountLockGate(row)
  if (locked) {
    res.status(locked.status).json(locked.body)
    return true
  }
  return false
}

// --- Two-step sign-in by emailed code (#470) --------------------------------
// The easy second step for students, volunteers and parents. It's weaker than
// an authenticator or passkey (whoever reads the inbox can also reset the
// password), but it still stops a stolen or guessed password on its own.
// Same limits as the other emailed codes: 10 minutes, 5 tries, one a minute.
export function emailOtpAllowed(row) {
  return !isChildEmail(row.email) && !mfaRequiredForRole(row.role) && row.auth_provider !== 'sso' && Boolean(row.password_hash)
}

// Stores a fresh code for `purpose` and emails it. → null when sent, else
// { status, error }. The upsert's WHERE is the one-a-minute resend limit.
async function issueEmailOtp(row, purpose) {
  const code = generateNumericCode(6)
  const { rowCount } = await query(
    `INSERT INTO email_otp_codes (user_id, purpose, code_hash, expires_at, attempts, sent_at)
     VALUES ($1, $2, $3, now() + interval '${SIGNUP_CODE_TTL_MINUTES} minutes', 0, now())
     ON CONFLICT (user_id) DO UPDATE
       SET purpose = EXCLUDED.purpose, code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at,
           attempts = 0, sent_at = now()
       WHERE email_otp_codes.sent_at < now() - interval '${SIGNUP_CODE_RESEND_SECONDS} seconds'`,
    [row.id, purpose, await bcrypt.hash(code, 10)],
  )
  if (rowCount === 0) return { status: 429, error: 'We just sent a code. Wait a minute before asking for another.' }
  if (!hasEmail() && process.env.NODE_ENV !== 'production') {
    console.log(`[dev] No email provider configured — ${purpose} code for ${forLog(row.email)}: ${code}`)
    return null
  }
  // The @test.com fixtures are never emailed (test.com is someone else's
  // domain). Outside production the code goes to the server log instead.
  if (/@test\.com$/i.test(String(row.email || ''))) {
    if (process.env.NODE_ENV !== 'production') console.log(`[dev] ${purpose} code for ${forLog(row.email)}: ${code} — not emailed (@test.com)`)
    else console.log(`[email otp] ${purpose} code — not emailed (@test.com)`)
    return null
  }
  const sent = await sendEmailOtpEmail({ to: row.email, code, minutes: SIGNUP_CODE_TTL_MINUTES, language: row.language, purpose })
  if (!sent.sent) {
    await query('DELETE FROM email_otp_codes WHERE user_id = $1', [row.id])
    return { status: 502, error: 'We could not send the email. Try again in a moment.' }
  }
  return null
}

// Checks and spends a code. → null when it matched, else { status, error }.
async function useEmailOtp(userId, purpose, code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) return { status: 400, error: 'Enter the 6-digit code we emailed you.' }
  const { rows } = await query('SELECT * FROM email_otp_codes WHERE user_id = $1 AND purpose = $2', [userId, purpose])
  const row = rows[0]
  if (!row) return { status: 400, error: 'No code is waiting. Ask for a new one.' }
  if (new Date(row.expires_at) < new Date()) {
    await query('DELETE FROM email_otp_codes WHERE user_id = $1', [userId])
    return { status: 410, error: 'That code expired. Ask for a new one.' }
  }
  // Counted before checking, in one step, so a burst of guesses can't get
  // more than the allowed tries at this second factor.
  const { rows: counted } = await query(
    'UPDATE email_otp_codes SET attempts = attempts + 1 WHERE user_id = $1 AND purpose = $2 AND attempts < $3 RETURNING attempts',
    [userId, purpose, SIGNUP_CODE_MAX_ATTEMPTS],
  )
  if (!counted[0]) return { status: 429, error: 'Too many wrong codes. Ask for a new one.' }
  if (!(await bcrypt.compare(code.trim(), row.code_hash))) {
    const left = SIGNUP_CODE_MAX_ATTEMPTS - counted[0].attempts
    return { status: 401, error: left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new one.' }
  }
  const spent = await query('DELETE FROM email_otp_codes WHERE user_id = $1 AND code_hash = $2', [userId, row.code_hash])
  if (spent.rowCount === 0) return { status: 400, error: 'No code is waiting. Ask for a new one.' }
  return null
}

// POST /api/auth/email-otp/send { tempToken } — at sign-in, after the password.
router.post('/email-otp/send', authLimiter, requireDb, async (req, res) => {
  const payload = typeof req.body.tempToken === 'string' ? verifyTempToken(req.body.tempToken) : null
  if (!payload) return res.status(401).json({ error: 'Session expired. Please log in again.' })
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    const row = rows[0]
    // A sync-PIN sign-in's emailed code works for any account (syncEmail).
    if (!row || (!payload.syncEmail && (!row.email_otp_enabled || !emailOtpAllowed(row)))) {
      return res.status(400).json({ error: 'Email codes are not turned on for this account.' })
    }
    const problem = await issueEmailOtp(row, 'login')
    if (problem?.status === 429) res.set('Retry-After', '60')
    if (problem) return res.status(problem.status).json({ error: problem.error })
    return res.json({ ok: true, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES })
  } catch (error) {
    console.error('email otp send failed:', error)
    return res.status(500).json({ error: 'Could not send the code.' })
  }
})

// POST /api/auth/email-otp/challenge { tempToken, code } — finishes sign-in.
router.post('/email-otp/challenge', authLimiter, requireDb, async (req, res) => {
  const payload = typeof req.body.tempToken === 'string' ? verifyTempToken(req.body.tempToken) : null
  if (!payload) return res.status(401).json({ error: 'Session expired. Please log in again.' })
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    const row = rows[0]
    // A sync-PIN sign-in's emailed code works for any account (syncEmail).
    if (!row || (!payload.syncEmail && (!row.email_otp_enabled || !emailOtpAllowed(row)))) {
      return res.status(400).json({ error: 'Email codes are not turned on for this account.' })
    }
    const problem = await useEmailOtp(row.id, 'login', req.body.code)
    if (problem) return res.status(problem.status).json({ error: problem.error })
    if (await stopAfterSecondStep(req, res, row, payload)) return
    const user = publicUser(row)
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('email otp challenge failed:', error)
    return res.status(500).json({ error: 'Could not verify code.' })
  }
})

// POST /api/auth/email-otp/enable/start — Settings: email a code to prove the
// inbox works before the option is switched on.
router.post('/email-otp/enable/start', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!emailOtpAllowed(row)) {
      return res.status(400).json({ error: 'This account needs an authenticator app or passkey for two-step sign-in.' })
    }
    const problem = await issueEmailOtp(row, 'enable')
    if (problem) return res.status(problem.status).json({ error: problem.error })
    return res.json({ ok: true, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES })
  } catch (error) {
    console.error('email otp enable start failed:', error)
    return res.status(500).json({ error: 'Could not send the code.' })
  }
})

// POST /api/auth/email-otp/enable/confirm { code }
router.post('/email-otp/enable/confirm', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!emailOtpAllowed(row)) {
      return res.status(400).json({ error: 'This account needs an authenticator app or passkey for two-step sign-in.' })
    }
    const problem = await useEmailOtp(row.id, 'enable', req.body.code)
    if (problem) return res.status(problem.status).json({ error: problem.error })
    const updated = (await query('UPDATE users SET email_otp_enabled = true WHERE id = $1 RETURNING *', [row.id])).rows[0]
    return res.json({ ok: true, user: publicUser(updated) })
  } catch (error) {
    console.error('email otp enable failed:', error)
    return res.status(500).json({ error: 'Could not turn it on.' })
  }
})

// POST /api/auth/email-otp/disable { password } — turning protection off
// takes the password, as turning off the authenticator does.
router.post('/email-otp/disable', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!password) return res.status(400).json({ error: 'Your password is required to turn this off.' })
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!row.password_hash || !(await verifyPassword(password, row.password_hash))) {
      return res.status(403).json({ error: 'Incorrect password.' })
    }
    const updated = (await query('UPDATE users SET email_otp_enabled = false WHERE id = $1 RETURNING *', [row.id])).rows[0]
    await query('DELETE FROM email_otp_codes WHERE user_id = $1', [row.id])
    noteSecurityChange(row, 'email_otp_off')
    return res.json({ ok: true, user: publicUser(updated) })
  } catch (error) {
    console.error('email otp disable failed:', error)
    return res.status(500).json({ error: 'Could not turn it off.' })
  }
})

// --- Account: sign out everywhere, data download (#886) ---------------------

// Signs every other device out and hands this one a fresh token, so the
// person stays signed in here (a token from this second outlives the cutoff).
router.post('/me/sign-out-everywhere', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    await endSessions(req.auth.sub)
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [req.auth.sub])
    if (!rows[0]) return res.status(404).json({ error: 'Account not found.' })
    const user = publicUser(rows[0])
    return res.json({ ok: true, token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('sign out everywhere failed:', error)
    return res.status(500).json({ error: 'Could not sign out your other devices.' })
  }
})

// "Your devices" in Settings: where this account has signed in.
router.get('/me/devices', requireDb, requireAuth(), async (req, res) => {
  try {
    return res.json({ devices: await listDevices(req.auth.sub, req.auth.dk) })
  } catch (error) {
    console.error('list devices failed:', error)
    return res.status(500).json({ error: 'Could not load your devices.' })
  }
})

// Signs one other device out; this one uses the normal Sign out.
router.post('/me/devices/:id/sign-out', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const id = String(req.params.id || '')
    if (!/^[a-f0-9]{20}$/.test(id)) return res.status(404).json({ error: 'Device not found.' })
    const result = await signOutDevice(req.auth.sub, id, req.auth.dk)
    if (result === 'missing') return res.status(404).json({ error: 'Device not found.' })
    if (result === 'current') return res.status(400).json({ error: 'This is the device you’re using. Use Sign out instead.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('device sign out failed:', error)
    return res.status(500).json({ error: 'Could not sign that device out.' })
  }
})

// The link in a new-sign-in email. Two-step like the unsubscribe links: the
// GET only shows a button (mail scanners open links), the POST acts.
const SIGNOUT_PAGE_STYLE = 'font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5;color:#1f2937'
const signOutPage = (body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>VolunTrack</title><body style="${SIGNOUT_PAGE_STYLE}">${body}</body></html>`
const signOutLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false })

router.get('/sign-out-everywhere/:token', signOutLimiter, requireDb, async (req, res) => {
  try {
    const userId = await signOutLinkUser(req.params.token)
    if (!userId) return res.status(404).type('html').send(signOutPage('<p>This link has expired or was already used. You can still sign out everywhere from Settings, or change your password with “Forgot password” on the sign-in page.</p>'))
    return res.type('html').send(signOutPage(`<p><strong>Sign out of VolunTrack on every device?</strong></p><p>Everyone signed in to this account, including you, will need to sign in again.</p><form method="post" action="/api/auth/sign-out-everywhere/${escapeHtml(req.params.token)}"><button type="submit" style="font-size:1rem;padding:0.5rem 1rem">Sign out everywhere</button></form>`))
  } catch (error) {
    console.error('sign-out link (GET) failed:', error)
    return res.status(500).type('html').send(signOutPage('<p>Something went wrong. Please try again later.</p>'))
  }
})

router.post('/sign-out-everywhere/:token', signOutLimiter, requireDb, async (req, res) => {
  try {
    const ok = await spendSignOutLink(req.params.token)
    if (!ok) return res.status(404).type('html').send(signOutPage('<p>This link has expired or was already used.</p>'))
    const site = (process.env.FRONTEND_URL || '').split(',')[0].trim() || 'https://volunteer-track-two.vercel.app'
    return res.type('html').send(signOutPage(`<p><strong>Done: every device is signed out.</strong></p><p>Now change your password so nobody can sign back in: use <a href="${escapeHtml(site)}/forgot-password">Forgot password</a>.</p>`))
  } catch (error) {
    console.error('sign-out link (POST) failed:', error)
    return res.status(500).type('html').send(signOutPage('<p>Something went wrong. Please try again later.</p>'))
  }
})

// Download my data: one JSON file with what VolunTrack keeps about this
// account. Each source is (table, column that names the account). Rows about
// other people that this account only touched — logs it signed, notes about
// students, who blocked or follows them — are left out, and so is anything
// secret (hashes, tokens, keys, codes) or bulky (drawn signatures, files).
const EXPORT_SOURCES = [
  ['admin_booking_pages', 'admin_id'], ['admin_bookings', 'booked_by'], ['admin_shifts', 'user_id'], ['admin_pay_payments', 'user_id'], ['admin_pay_rates', 'user_id'],
  ['school_challenge_members', 'user_id'], ['school_badges', 'user_id'], ['challenge_badges', 'user_id'], ['kind_words_shown', 'user_id'],
  ['logs', 'user_id'], ['goals', 'user_id'], ['reminders', 'user_id'], ['regular_shifts', 'user_id'],
  ['task_expenses', 'user_id'], ['micro_task_proofs', 'user_id'], ['mentor_messages', 'sender_id'],
  ['saved_tasks', 'user_id'], ['public_task_signups', 'user_id'], ['task_ratings', 'user_id'],
  ['task_questions', 'asker_id'], ['reference_requests', 'user_id'], ['portfolios', 'user_id'], ['year_shares', 'user_id'],
  ['notifications', 'user_id'], ['parent_child_links', 'parent_id'], ['parent_child_links', 'child_id'],
  ['family_weekly_goals', 'parent_id'], ['family_weekly_goals', 'child_id'], ['emergency_contacts', 'parent_id'],
  ['log_cheers', 'parent_id'], ['organizer_follows', 'user_id'], ['user_blocks', 'blocker_id'],
  ['club_members', 'user_id'], ['club_assignment_entries', 'user_id'], ['public_tasks', 'created_by'],
  ['task_cohosts', 'user_id'], ['task_thanks', 'sender_id'], ['school_messages', 'sender_id'], ['event_chat_messages', 'sender_id'],
  ['api_keys', 'created_by'], ['webhook_endpoints', 'created_by'], ['passkeys', 'user_id'],
  ['push_devices', 'user_id'], ['user_social_logins', 'user_id'], ['wallet_cards', 'user_id'],
  ['pdf_uploads', 'user_id'], ['school_transfers', 'user_id'], ['school_student_invites', 'user_id'],
  ['requirement_completions', 'user_id'], ['known_devices', 'user_id'], ['help_chats', 'user_id'],
  ['school_chats', 'student_id'], ['school_chat_messages', 'sender_id'],
  ['daily_checkins', 'user_id'], ['journal_entries', 'user_id'], ['shoutouts', 'student_id'], ['shoutouts', 'sender_id'],
]
const EXPORT_DROP = /hash|token|secret|_enc$|password|otp|pin$|_pin|backup|^key$|_key$|credential|public_key|p256dh|^auth$|signature|proof_data|pdf_data|image_data|photo_data|^receipt$|^organizer_logo$/i
const EXPORT_MAX_CHARS = 20000

function exportRow(row) {
  const out = {}
  for (const [k, v] of Object.entries(row)) {
    if (EXPORT_DROP.test(k)) continue
    out[k] = typeof v === 'string' && v.length > EXPORT_MAX_CHARS ? `[left out: ${v.length} characters]` : v
  }
  return out
}

router.get('/me/export', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const id = req.auth.sub
    const { rows: me } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [id])
    if (!me[0]) return res.status(404).json({ error: 'Account not found.' })
    const data = {
      about: 'Everything VolunTrack keeps about your account, as of the date below. Passwords, PINs, codes and keys are stored only in scrambled form and are left out. Questions: see the Privacy page.',
      exportedAt: new Date().toISOString(),
      account: exportRow(me[0]),
    }
    if (me[0].school_id && ['school', 'school_staff'].includes(me[0].role)) {
      const { rows } = await query('SELECT * FROM schools WHERE id = $1', [me[0].school_id])
      if (rows[0]) data.school = exportRow(rows[0])
    }
    for (const [table, column] of EXPORT_SOURCES) {
      try {
        const { rows } = await query(`SELECT * FROM ${table} WHERE ${column} = $1 LIMIT 5000`, [id])
        if (rows.length) data[column === 'user_id' || column === 'created_by' ? table : `${table} (${column})`] = rows.map(exportRow)
      } catch { /* a table this database doesn't have yet */ }
    }
    res.set('Cache-Control', 'no-store')
    res.set('Content-Disposition', `attachment; filename="voluntrack-data-${new Date().toISOString().slice(0, 10)}.json"`)
    return res.json(data)
  } catch (error) {
    console.error('data export failed:', error)
    return res.status(500).json({ error: 'Could not prepare your data.' })
  }
})

// --- Away lock (#869) -------------------------------------------------------
// After 3 minutes away the app covers itself (src/components/AwayLock.jsx) and
// asks for the password again. It needs a live session, so it isn't a
// password oracle for strangers, and no CAPTCHA: the person is already signed
// in. The second step, if the account has one, is the same as at sign-in:
// the answer carries a tempToken for /totp/challenge, passkeys or email OTP.
// Five wrong passwords in a row and the client signs the account out.
const REAUTH_MAX_FAILS = 5
// userId -> { n, at }: wrong tries in a row. A run older than
// REAUTH_FAIL_WINDOW_MS starts over, so one slip a week never adds up to a
// sign-out, and the map doesn't keep stale entries forever.
const REAUTH_FAIL_WINDOW_MS = 15 * 60 * 1000
const reauthFails = new Map()
function noteReauthFail(userId) {
  const now = Date.now()
  for (const [id, f] of reauthFails) if (now - f.at > REAUTH_FAIL_WINDOW_MS) reauthFails.delete(id)
  const prev = reauthFails.get(userId)
  const n = (prev ? prev.n : 0) + 1
  reauthFails.set(userId, { n, at: now })
  return n
}

// PUT { pin, password } sets or changes the unlock PIN; DELETE removes it.
// The current password is required when the account has one, so a person at
// an unattended, unlocked session can't set a PIN of their own.
router.put('/me/unlock-pin', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const pin = String(req.body?.pin ?? '')
    if (!/^[0-9]{4,8}$/.test(pin)) return res.status(400).json({ error: 'The PIN must be 4 to 8 digits.' })
    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.auth.sub])
    if (!rows[0]) return res.status(404).json({ error: 'Account not found.' })
    if (rows[0].password_hash && !(await verifyPassword(String(req.body?.password || ''), rows[0].password_hash))) {
      return res.status(401).json({ error: 'Your current password is not right.' })
    }
    await query('UPDATE users SET unlock_pin_hash = $1 WHERE id = $2', [await bcrypt.hash(pin, 10), req.auth.sub])
    return res.json({ ok: true, hasUnlockPin: true })
  } catch (error) {
    console.error('set unlock pin failed:', error)
    return res.status(500).json({ error: 'Could not save the PIN.' })
  }
})

// Removing it needs the current password too (#1091), the same as setting
// it, so a mis-tap or someone at an unlocked session can't take it off.
router.delete('/me/unlock-pin', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.auth.sub])
    if (!rows[0]) return res.status(404).json({ error: 'Account not found.' })
    if (rows[0].password_hash && !(await verifyPassword(String(req.body?.password || ''), rows[0].password_hash))) {
      return res.status(401).json({ error: 'Could not remove the PIN. Please type your current password to remove it.' })
    }
    await query('UPDATE users SET unlock_pin_hash = NULL WHERE id = $1', [req.auth.sub])
    return res.json({ ok: true, hasUnlockPin: false })
  } catch (error) {
    console.error('remove unlock pin failed:', error)
    return res.status(500).json({ error: 'Could not remove the PIN.' })
  }
})

// --- Picture key (server/pictureKey.js) --------------------------------------
// PUT { picks, sets, password } sets it; DELETE { password } removes it. Both need
// the current password when the account has one, and the account must
// already have a passkey or an authenticator app: it's their backup.
router.put('/me/picture-key', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const k = readNewKey(req.body?.picks, req.body?.sets)
    if (!k) return res.status(400).json({ error: 'Pick a picture in each of the 4 steps.' })
    const { rows } = await query('SELECT id, email, name, language, password_hash, totp_enabled FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!row.totp_enabled && !(await hasPasskeys(row.id))) {
      return res.status(400).json({ error: 'Add a passkey or an authenticator app first. The picture key is a backup for them.' })
    }
    if (row.password_hash && !(await verifyPassword(String(req.body?.password || ''), row.password_hash))) {
      return res.status(401).json({ error: 'Your current password is not right.' })
    }
    await query('UPDATE users SET picture_key_hash = $1, picture_key_sets = $2, picture_key_failed = 0, picture_key_locked_until = NULL WHERE id = $3', [await bcrypt.hash(k.key, 10), k.sets ? JSON.stringify(k.sets) : null, row.id])
    noteSecurityChange(row, 'picture_key_added')
    return res.json({ ok: true, hasPictureKey: true })
  } catch (error) {
    console.error('set picture key failed:', error)
    return res.status(500).json({ error: 'Could not save the picture key.' })
  }
})

router.delete('/me/picture-key', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query('SELECT id, email, name, language, password_hash FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (row.password_hash && !(await verifyPassword(String(req.body?.password || ''), row.password_hash))) {
      return res.status(401).json({ error: 'Your current password is not right.' })
    }
    await query('UPDATE users SET picture_key_hash = NULL, picture_key_sets = NULL, picture_key_failed = 0, picture_key_locked_until = NULL WHERE id = $1', [row.id])
    noteSecurityChange(row, 'picture_key_removed')
    return res.json({ ok: true, hasPictureKey: false })
  } catch (error) {
    console.error('remove picture key failed:', error)
    return res.status(500).json({ error: 'Could not remove the picture key.' })
  }
})

// The reset link our team's helper sends (server/pictureKeyReset.js): GET
// says whose it is and whether a password is needed; POST { token, picks,
// password } sets the new picture key and spends the link.
router.get('/picture-key/reset/:token', authLimiter, requireDb, async (req, res) => {
  try {
    const u = await accountForResetToken(req.params.token)
    if (!u) return res.status(404).json({ error: 'This link has expired or was already used. Ask us for a new one.' })
    return res.json({ name: String(u.name || '').split(' ')[0], needsPassword: Boolean(u.password_hash) })
  } catch (error) {
    console.error('picture key reset info failed:', error)
    return res.status(500).json({ error: 'Could not open this link.' })
  }
})

router.post('/picture-key/reset', authLimiter, requireDb, async (req, res) => {
  try {
    const token = String(req.body?.token || '')
    const k = readNewKey(req.body?.picks, req.body?.sets)
    if (!k) return res.status(400).json({ error: 'Pick a picture in each of the 4 steps.' })
    const u = await accountForResetToken(token)
    if (!u) return res.status(404).json({ error: 'This link has expired or was already used. Ask us for a new one.' })
    if (u.password_hash && !(await verifyPassword(String(req.body?.password || ''), u.password_hash))) {
      return res.status(401).json({ error: 'Your current password is not right.' })
    }
    if (!(await spendResetToken(u.id, token, await bcrypt.hash(k.key, 10), k.sets))) {
      return res.status(404).json({ error: 'This link has expired or was already used. Ask us for a new one.' })
    }
    noteSecurityChange(u, 'picture_key_added')
    return res.json({ ok: true })
  } catch (error) {
    console.error('picture key reset failed:', error)
    return res.status(500).json({ error: 'Could not save the picture key.' })
  }
})

// POST { tempToken } → { sets }: the pictures each of the 4 steps shows at
// sign-in. Always the same ones for an account (server/pictureKey.js).
router.post('/picture-key/steps', authLimiter, requireDb, async (req, res) => {
  const payload = typeof req.body?.tempToken === 'string' ? verifyTempToken(req.body.tempToken) : null
  if (!payload) return res.status(401).json({ error: 'Session expired. Please log in again.' })
  try {
    const { rows } = await query('SELECT picture_key_hash, picture_key_sets FROM users WHERE id = $1', [payload.sub])
    if (!rows[0]?.picture_key_hash) return res.status(400).json({ error: 'This account has no picture key.' })
    return res.json({ sets: stepsFor(rows[0]) })
  } catch (error) {
    console.error('picture key steps failed:', error)
    return res.status(500).json({ error: 'Could not load the picture key.' })
  }
})

// One try at the picture key, at sign-in or on a lock screen → { ok }, { left }
// or { locked }. MAX_TRIES wrong in a row locks it for LOCK_MINUTES.
const PICTURE_LOCKED = 'Too many wrong tries. You can use your passkey or a backup code now.'
async function checkPictureKey(row, key) {
  if (row.picture_key_locked_until && new Date(row.picture_key_locked_until) > new Date()) return { locked: true }
  if (await bcrypt.compare(key, row.picture_key_hash)) {
    await query('UPDATE users SET picture_key_failed = 0, picture_key_locked_until = NULL WHERE id = $1', [row.id]).catch(() => {})
    return { ok: true }
  }
  // Counted in the UPDATE itself, so tries sent at once can't share a count.
  const { rows } = await query(
    `UPDATE users
        SET picture_key_failed = picture_key_failed + 1,
            picture_key_locked_until = CASE WHEN picture_key_failed + 1 >= $2::int
                                            THEN now() + make_interval(mins => $3::int)
                                            ELSE picture_key_locked_until END
      WHERE id = $1
    RETURNING picture_key_failed`,
    [row.id, PICTURE_MAX_TRIES, PICTURE_LOCK_MINUTES],
  )
  const used = rows[0]?.picture_key_failed || PICTURE_MAX_TRIES
  if (used >= PICTURE_MAX_TRIES) {
    await query('UPDATE users SET picture_key_failed = 0 WHERE id = $1', [row.id]).catch(() => {})
    return { locked: true }
  }
  return { left: PICTURE_MAX_TRIES - used }
}

// POST { tempToken, picks }: the picture key as the second step. Its own
// count: MAX_TRIES wrong in a row locks it for LOCK_MINUTES (the passkey,
// authenticator and backup codes keep working).
router.post('/picture-key/challenge', authLimiter, requireDb, async (req, res) => {
  const payload = typeof req.body?.tempToken === 'string' ? verifyTempToken(req.body.tempToken) : null
  if (!payload) return res.status(401).json({ error: 'Session expired. Please log in again.' })
  const key = readPicks(req.body?.picks)
  if (!key) return res.status(400).json({ error: 'Pick a picture in each of the 4 steps.' })
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!pictureKeyUsable(row, await hasPasskeys(row.id))) return res.status(400).json({ error: 'This account has no picture key.' })
    const check = await checkPictureKey(row, key)
    if (check.locked) return res.status(429).json({ error: PICTURE_LOCKED })
    if (!check.ok) return res.status(401).json({ error: 'That’s not your picture key.', triesLeft: check.left })
    if (await stopAfterSecondStep(req, res, row, payload)) return
    const user = publicUser(row)
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('picture key challenge failed:', error)
    return res.status(500).json({ error: 'Could not check the picture key.' })
  }
})

// Two routes, so the request can't pick which check applies (CodeQL #44):
// /reauth takes the password (then the second step), /reauth/pin the unlock
// PIN. Both share the five-try count.
async function reauthAccount(req, res) {
  const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [req.auth.sub])
  const row = rows[0]
  if (!row) { res.status(401).json({ error: 'Please sign in again.', signOut: true }); return null }
  return row
}
function reauthWrong(res, row, error) {
  const fails = noteReauthFail(row.id)
  if (fails >= REAUTH_MAX_FAILS) {
    reauthFails.delete(row.id)
    return res.status(401).json({ error: 'Too many wrong tries.', signOut: true })
  }
  return res.status(401).json({ error, triesLeft: REAUTH_MAX_FAILS - fails })
}

router.post('/reauth', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    // Google, Apple and school sign-in accounts hold no VolunTrack password.
    if (!row.password_hash) return res.json({ noPassword: true })
    // Any length is checked (a short guess still counts as a wrong try).
    const password = String(req.body?.password || '')
    if (!password) return res.status(400).json({ error: 'Password is required.' })
    if (password.length > 128 || !(await verifyPassword(password, row.password_hash))) return reauthWrong(res, row, 'Wrong password.')
    reauthFails.delete(row.id)
    const secondFactor = await secondFactorChallenge(row)
    if (secondFactor) return res.json(secondFactor)
    const user = publicUser(row)
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('reauth failed:', error)
    return res.status(500).json({ error: 'Could not check your password.' })
  }
})

// Unlock with the authenticator app or a passkey alone (#913). The session is
// live, so either one (something only this person has) stands in for the
// password and second step, as the unlock PIN does. Not an emailed code:
// whoever is at the unlocked computer may have the inbox open too.
// GET → which of the two the account has; POST → those plus a 5-minute
// tempToken for the usual /totp/challenge or passkey challenge routes, which
// keep their own wrong-try limits.
async function quickUnlockMethods(row) {
  const methods = []
  if (row.totp_enabled) methods.push('totp')
  // The passkey challenge comes along (#1471), saving the page a round trip
  // before the prompt; making it also tells whether there are passkeys at
  // all (null = none), so that's not asked separately (#1473). If making it
  // fails, the page asks for it as before.
  let passkeyOptions = null
  try {
    passkeyOptions = await signInPasskeyOptions(row.id)
    if (passkeyOptions) methods.push('passkey')
  } catch (e) {
    console.error('passkey options with sign-in failed:', e.message)
    if (await hasPasskeys(row.id)) methods.push('passkey')
  }
  return methods
}
router.get('/reauth/second-step', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    const methods = await quickUnlockMethods(row)
    // The picture key has its own route below, so it's only listed here.
    if (pictureKeyUsable(row, methods.includes('passkey'))) methods.push('picture')
    return res.json({ methods })
  } catch (error) {
    console.error('reauth methods failed:', error)
    return res.status(500).json({ error: 'Could not check your sign-in options.' })
  }
})
router.post('/reauth/second-step', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    const methods = await quickUnlockMethods(row)
    if (!methods.length) return res.status(400).json({ error: 'Set up an authenticator app or a passkey in Settings first.' })
    return res.json({ methods, tempToken: signTempToken(publicUser(row)) })
  } catch (error) {
    console.error('reauth second step failed:', error)
    return res.status(500).json({ error: 'Could not start the check.' })
  }
})

// Unlock with the picture key: GET → the pictures each step shows, POST
// { picks } → unlocked. Like the unlock PIN it shares the five-try limit, and
// a wrong try also counts toward the key's own lock (checkPictureKey).
router.get('/reauth/picture', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    if (!pictureKeyUsable(row, await hasPasskeys(row.id))) return res.status(400).json({ error: 'This account has no picture key.' })
    return res.json({ sets: stepsFor(row) })
  } catch (error) {
    console.error('reauth picture steps failed:', error)
    return res.status(500).json({ error: 'Could not load the picture key.' })
  }
})
router.post('/reauth/picture', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const key = readPicks(req.body?.picks)
  if (!key) return res.status(400).json({ error: 'Pick a picture in each of the 4 steps.' })
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    if (!pictureKeyUsable(row, await hasPasskeys(row.id))) return res.status(400).json({ error: 'This account has no picture key.' })
    const check = await checkPictureKey(row, key)
    if (check.locked) return res.status(429).json({ error: PICTURE_LOCKED })
    if (!check.ok) return reauthWrong(res, row, 'That’s not your picture key.')
    reauthFails.delete(row.id)
    const user = publicUser(row)
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('reauth picture failed:', error)
    return res.status(500).json({ error: 'Could not check the picture key.' })
  }
})

// Unlock PIN (#871): stands in for the password and second step. It shares
// the five-try limit, so 4 digits give a guesser 5 in 10,000.
router.post('/reauth/pin', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const row = await reauthAccount(req, res)
    if (!row) return
    if (!row.unlock_pin_hash) return res.status(400).json({ error: 'No unlock PIN is set.' })
    const pin = String(req.body?.pin ?? '')
    if (!/^[0-9]{4,8}$/.test(pin) || !(await bcrypt.compare(pin, row.unlock_pin_hash))) return reauthWrong(res, row, 'Wrong PIN.')
    reauthFails.delete(row.id)
    const user = publicUser(row)
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('reauth pin failed:', error)
    return res.status(500).json({ error: 'Could not check your PIN.' })
  }
})

// A sign-in box without an @ holds a username: a student's, parent's or
// admin's own (#1619, #1673), else a parent-made child account's (#1372). Anything else as typed.
async function loginEmailFor(input) {
  const typed = String(input || '').trim()
  if (typed && !typed.includes('@')) {
    const name = cleanUsername(typed)
    if (name) {
      try {
        const { rows } = await query('SELECT email FROM users WHERE username = $1 AND role = ANY($2)', [name, LOGIN_USERNAME_ROLES])
        if (rows[0]) return validateEmail(rows[0].email)
      } catch (error) {
        console.error('username lookup failed:', error.message)
      }
    }
  }
  return validateEmail(loginEmailFrom(typed))
}

router.post('/login', authLimiter, requireDb, turnstileUnlessMonitor({ parallel: true }), async (req, res) => {
  const email = await loginEmailFor(req.body.email)
  const password = validatePassword(req.body.password || '')

  if (!email) {
    return res.status(400).json({ error: 'Enter your email or username.' })
  }
  if (!password) {
    return res.status(400).json({ error: 'Password is required.' })
  }

  try {
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.email = $1`, [email])
    const row = rows[0]
    // A student's school rule (below) is read while the password is checked,
    // and the CAPTCHA was sent to Cloudflare before either (#1473): the three
    // waits overlap instead of adding up. Nothing is answered until the
    // CAPTCHA has passed, so a bot without one learns nothing.
    const policyCheck = row && row.role === 'student' && row.auth_provider !== 'sso'
      ? signInPolicyForEmail(email).then((v) => ({ v }), (e) => ({ e }))
      : null
    // Always verified, even with no such account, so both take as long.
    const ok = (await verifyPassword(password, row?.password_hash)) && Boolean(row)
    if (!(await turnstileResult(req, res))) return
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' })
    }
    if (refusePaused(row, res)) return
    // A school can require that its students arrive through its own IdP. The
    // check sits after the password verify on purpose: answering "this account
    // must use SSO" before knowing the password is right would turn the login
    // form into an oracle for which addresses belong to which school.
    //
    // Only password accounts are affected — an SSO account has no password to
    // get here with — and the rule is deliberately not extended to the email
    // domain allowlist, which is enforced where an account joins a tenant
    // rather than at every sign-in. Applied at login, an allowlist added later
    // would lock out the students already on the roster under their old
    // addresses.
    // Scoped to students: a school admin or staff member shares the school_id
    // that resolves this policy, and the toggle that sets it lives inside the
    // dashboard they would be locking themselves out of. The rule is about the
    // roster, and the UI says as much.
    if (policyCheck) {
      const got = await policyCheck
      if (got.e) throw got.e
      const signIn = got.v
      if (signIn?.policy?.signIn?.ssoOnly) {
        return res.status(403).json({
          error: `${signIn.schoolName || 'Your school'} requires you to sign in with your school account. Use the school sign-in option instead of a password.`,
          ssoRequired: true,
        })
      }
    }

    // An under-13 account stays locked until its parent approves. Checked
    // after the password, like the SSO rule above, so it can't be used to
    // probe which addresses have signed up.
    if (row.parental_consent_status === 'pending') {
      const resent = await resendParentConsent(row)
      return res.status(403).json({
        error: resent
          ? 'A parent or guardian needs to approve this account first. We just emailed them again.'
          : 'A parent or guardian needs to approve this account first. Ask them to check their email.',
        parentalConsentPending: true,
      })
    }

    const user = publicUser(row)
    const secondFactor = await secondFactorChallenge(row, { signIn: true })
    if (secondFactor) return res.json(secondFactor)

    // Privileged roles must have TOTP. SSO accounts are exempt: they hold no
    // VolunTrack password, so MFA belongs to their school's IdP, and an
    // enrolment flow they cannot complete would just lock them out.
    const needsMfa = mfaRequiredForRole(row.role) && row.auth_provider !== 'sso'
    if (needsMfa && row.mfa_required_at) {
      const deadline = new Date(row.mfa_required_at)
      if (deadline <= new Date()) {
        // Past the deadline: hand back a token that opens only the two
        // enrolment routes, never a session.
        return res.json({
          requiresMfaEnrollment: true,
          enrollmentToken: signEnrollmentToken(user),
          deadline: row.mfa_required_at,
          user,
        })
      }
      // Still in the grace window — sign in, but tell the client to nag.
      noteSignIn(req, user) // new-device email (#886); not awaited
      return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user, mfaEnrollmentDue: row.mfa_required_at })
    }

    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('login failed:', error)
    return res.status(500).json({ error: 'Could not sign in.' })
  }
})

// PUT /api/auth/me/legal { version } — the signed-in account accepts the
// current Terms of Service and Privacy Policy (#689). Only the current
// version can be accepted, so a stale tab can't accept an old one.
router.put('/me/legal', requireDb, requireAuth(), async (req, res) => {
  if (req.body?.version !== legalVersionFor(req.auth.role)) return res.status(400).json({ error: 'Please reload the page to see the latest Terms and Privacy Policy.' })
  try {
    const { rows } = await query(
      `UPDATE users SET legal_version = $2, legal_accepted_at = now() WHERE id = $1 RETURNING id`,
      [req.auth.sub, legalVersionFor(req.auth.role)],
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const { rows: me } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [req.auth.sub])
    return res.json({ ok: true, user: publicUser(me[0]) })
  } catch (error) {
    console.error('legal accept failed:', error)
    return res.status(500).json({ error: 'Could not save that. Please try again.' })
  }
})

// POST /api/auth/me/account-type { to, password, dateOfBirth } — wrong kind of account
// (Dec 21, 2026): an empty student, parent or event host account switches to
// one of the others. The checks are in server/accountType.js; the UPDATE
// repeats the "still empty" part so a log saved at the same moment wins.
router.post('/me/account-type', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const to = String(req.body?.to || '')
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  try {
    const { rows } = await query(
      `SELECT id, role, password_hash, school_id, organization_id, username, turns_13_on, parental_consent_status, account_type_changed_at,
              (SELECT COUNT(*)::int FROM logs WHERE user_id = u.id) AS logs,
              (SELECT COUNT(*)::int FROM public_tasks WHERE created_by = u.id) AS tasks,
              (SELECT COUNT(*)::int FROM public_task_signups WHERE user_id = u.id) AS signups,
              (SELECT COUNT(*)::int FROM parent_child_links WHERE parent_id = u.id OR child_id = u.id) AS links
         FROM users u WHERE u.id = $1`,
      [req.auth.sub],
    )
    const row = rows[0]
    const problem = accountTypeProblem(row, to, row || {})
    if (problem) return res.status(row ? 409 : 404).json({ error: problem })
    // Parent and event host accounts are for adults: the same age check as
    // their sign-up (the date isn't kept).
    if (MIN_AGE[to]) {
      const age = checkSignupAge(to, req.body?.dateOfBirth)
      if (age.error) return res.status(400).json({ error: age.error })
    }
    if (row.password_hash) {
      if (!password) return res.status(400).json({ error: 'Enter your password.' })
      if (!(await verifyPassword(password, row.password_hash))) return res.status(403).json({ error: 'Incorrect password.' })
    }
    // The other kind of account has its own Terms, so they're asked to agree
    // to those on their next page (legal_version cleared).
    const { rowCount } = await query(
      `UPDATE users u SET role = $2, legal_version = NULL, legal_accepted_at = NULL, account_type_changed_at = now()
        WHERE u.id = $1 AND u.role = $3 AND u.school_id IS NULL AND u.organization_id IS NULL AND u.account_type_changed_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM logs WHERE user_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM public_tasks WHERE created_by = u.id)
          AND NOT EXISTS (SELECT 1 FROM public_task_signups WHERE user_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM parent_child_links WHERE parent_id = u.id OR child_id = u.id)`,
      [row.id, to, row.role],
    )
    if (!rowCount) return res.status(409).json({ error: 'Your account changed while you were doing this. Reload and try again.' })
    const { rows: me } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [row.id])
    const user = publicUser(me[0])
    // The role is in the session token, so a new one is issued.
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('account type change failed:', error)
    return res.status(500).json({ error: 'Could not change your account type.' })
  }
})

router.get('/me', requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ user: publicUser(rows[0]) })
  } catch (error) {
    console.error('me failed:', error)
    return res.status(500).json({ error: 'Could not load account.' })
  }
})

// The app language the caller picked ('en' | 'es'), so emails sent to them —
// the parent weekly digest, the come-back nudge — use it (#416). The app
// sends it fire-and-forget; nothing else reads it.
router.put('/me/language', requireDb, requireAuth(), async (req, res) => {
  const language = req.body?.language
  if (!APP_LANGUAGES.includes(language)) {
    return res.status(400).json({ error: 'That language is not supported.' })
  }
  try {
    const { rowCount } = await query('UPDATE users SET language = $1 WHERE id = $2', [language, req.auth.sub])
    if (rowCount === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ language })
  } catch (error) {
    console.error('language update failed:', error)
    return res.status(500).json({ error: 'Could not save your language.' })
  }
})

// POST /api/auth/username-available { username } -> { available } (#1824).
// Sign-up and a parent making a child's account ask while the name is typed
// (debounced on the device). Usernames only, never email addresses (an
// address with an @ is refused unread), the same format rule and lookup as
// sign-up (usernameTaken: users.username and child-account names, stored
// lower-case), and nothing but a yes or no. A small per-address limit keeps
// it from being used to list names; the check at sign-up stays the one that
// counts.
const usernameCheckLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many checks. Please try again later.' },
})
router.post('/username-available', usernameCheckLimiter, requireDb, async (req, res) => {
  const raw = req.body?.username
  const name = typeof raw === 'string' ? usernameToCheck(raw) : null
  if (!name) return res.json({ available: false })
  try {
    return res.json({ available: !(await usernameTaken(name)) })
  } catch (error) {
    console.error('username check failed:', error.message)
    return res.status(500).json({ error: 'Could not check that username.' })
  }
})

// PUT /api/auth/me/username { username } — pick, change or (null) remove the
// username a student, parent or admin signs in with (#1619, #1673). Unique across every
// account, parent-made child accounts' usernames included.
router.put('/me/username', authLimiter, requireDb, requireAuth(...LOGIN_USERNAME_ROLES), async (req, res) => {
  const raw = req.body?.username
  const name = raw == null || String(raw).trim() === '' ? null : cleanUsername(raw)
  if (raw != null && String(raw).trim() !== '' && !name) {
    return res.status(400).json({ error: 'Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).' })
  }
  try {
    const { rows: me } = await query('SELECT email, auth_provider FROM users WHERE id = $1', [req.auth.sub])
    if (!me[0]) return res.status(404).json({ error: 'Account not found.' })
    if (isChildEmail(me[0].email)) return res.status(400).json({ error: 'You already sign in with a username.' })
    if (me[0].auth_provider === 'sso') return res.status(400).json({ error: 'You sign in through your school, so a username isn’t needed.' })
    if (name) {
      if (await usernameTaken(name, req.auth.sub)) return res.status(409).json({ error: 'That username is taken. Try another one.' })
    }
    await query('UPDATE users SET username = $1 WHERE id = $2', [name, req.auth.sub])
    return res.json({ username: name })
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'That username is taken. Try another one.' })
    console.error('username update failed:', error.message)
    return res.status(500).json({ error: 'Could not save your username.' })
  }
})

// PUT /api/auth/me/tour — remember that this account has seen a welcome tour (#736).
const TOURS = ['student', 'organizer', 'school', 'parent', 'org', 'admin']
router.put('/me/tour', requireDb, requireAuth(), async (req, res) => {
  const tour = req.body?.tour
  if (!TOURS.includes(tour)) return res.status(400).json({ error: 'Unknown tour.' })
  try {
    const { rows } = await query(
      `UPDATE users SET tours_seen = CASE WHEN $1 = ANY(tours_seen) THEN tours_seen ELSE array_append(tours_seen, $1) END
        WHERE id = $2 RETURNING tours_seen`,
      [tour, req.auth.sub],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ toursSeen: rows[0].tours_seen })
  } catch (error) {
    console.error('tour update failed:', error)
    return res.status(500).json({ error: 'Could not save.' })
  }
})

// Update the caller's own profile fields — narrow on purpose: name, grade,
// and student ID number only. School linking has its own dedicated flow
// (join codes / invites in server/routes/school.js) and isn't touched here.
router.patch('/profile', requireDb, requireAuth(), async (req, res) => {
  const name = req.body.name !== undefined ? validateName(req.body.name || '') : undefined
  if (req.body.name !== undefined && !name) {
    return res.status(400).json({ error: 'Name is required and must be valid.' })
  }
  const grade = req.body.grade !== undefined ? validateGrade(req.body.grade || '') : undefined
  const studentIdNumber = req.body.studentIdNumber !== undefined ? validateStudentIdNumber(req.body.studentIdNumber || '') : undefined
  // '' or null removes it; otherwise a small JPEG/PNG/WebP data URL (#1657).
  const avatar = req.body.avatar !== undefined ? validateAvatar(req.body.avatar) : undefined
  if (avatar === false) {
    return res.status(400).json({ error: 'That picture could not be used. Try a different one.' })
  }

  try {
    // A student at a school that set its grades (#581) picks one of them.
    if (grade) {
      const resolved = await policyForUser(req.auth.sub)
      if (resolved?.schoolId && !gradeAllowed(resolved.policy, grade)) {
        return res.status(400).json({ error: `Pick one of ${resolved.schoolName || 'your school'}’s grades.` })
      }
    }
    await query(
      `UPDATE users SET
         name = COALESCE($1, name),
         grade = CASE WHEN $2::boolean THEN $3 ELSE grade END,
         student_id_number = CASE WHEN $4::boolean THEN $5 ELSE student_id_number END,
         avatar = CASE WHEN $7::boolean THEN $8 ELSE avatar END
       WHERE id = $6`,
      [name || null, grade !== undefined, grade || null, studentIdNumber !== undefined, studentIdNumber || null, req.auth.sub,
        avatar !== undefined, avatar || null],
    )
    const { rows } = await query(`${USER_WITH_SCHOOL_SELECT} WHERE u.id = $1`, [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ user: publicUser(rows[0]) })
  } catch (error) {
    console.error('profile update failed:', error)
    return res.status(500).json({ error: 'Could not update profile.' })
  }
})

// Change password (requires current password for verification)
// --- Changing the account's email (#464) ------------------------------------
// Two steps, like sign-up: the password re-check plus a code sent to the new
// address prove it's the owner asking and that the new inbox is theirs. Same
// limits as the sign-up code (10 minutes, 5 tries, one resend a minute).
// SSO accounts get their address from the school's sign-in, so not here.

// POST /api/auth/email-change/start { newEmail, password }
router.post('/email-change/start', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const newEmail = validateEmail(req.body.newEmail || '')
  if (!newEmail || isChildEmail(newEmail)) return res.status(400).json({ error: 'Enter a valid email address.' })
  // Same shape as DELETE /account: read the password once, refuse it missing,
  // then verify it — so no request value can skip the check.
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!password) return res.status(400).json({ error: 'Your password is required to change your email.' })
  const devLog = !hasEmail() && process.env.NODE_ENV !== 'production'
  if (!hasEmail() && !devLog) {
    return res.status(503).json({ error: 'We cannot send the verification email right now. Please try again later.' })
  }
  try {
    const { rows } = await query('SELECT id, email, language, password_hash, auth_provider FROM users WHERE id = $1', [req.auth.sub])
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (row.auth_provider === 'sso' || !row.password_hash) {
      return res.status(400).json({ error: "Your email comes from your school's sign-in, so it can't be changed here. Ask your school." })
    }
    if (!(await verifyPassword(password, row.password_hash))) {
      return res.status(403).json({ error: 'Incorrect password.' })
    }
    if (newEmail === String(row.email).toLowerCase()) {
      return res.status(400).json({ error: "That's already your email address." })
    }
    const taken = await query('SELECT 1 FROM users WHERE email_key(email) = email_key($1) AND id <> $2', [newEmail, row.id])
    if (taken.rowCount > 0) return res.status(409).json({ error: 'An account with that email already exists.' })

    const code = generateNumericCode(6)
    const codeHash = await bcrypt.hash(code, 10)
    const { rowCount } = await query(
      `INSERT INTO email_change_codes (user_id, new_email, code_hash, expires_at, attempts, sent_at)
       VALUES ($1, $2, $3, now() + interval '${SIGNUP_CODE_TTL_MINUTES} minutes', 0, now())
       ON CONFLICT (user_id) DO UPDATE
         SET new_email = EXCLUDED.new_email, code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at,
             attempts = 0, sent_at = now()
         WHERE email_change_codes.sent_at < now() - interval '${SIGNUP_CODE_RESEND_SECONDS} seconds'`,
      [row.id, newEmail, codeHash],
    )
    if (rowCount === 0) return res.status(429).json({ error: 'We just sent a code. Wait a minute before asking for another.' })
    if (devLog) {
      console.log(`[dev] No email provider configured — email-change code for ${forLog(newEmail)}: ${code}`)
    } else {
      const sent = await sendEmailChangeCodeEmail({ to: newEmail, code, minutes: SIGNUP_CODE_TTL_MINUTES, language: row.language })
      if (!sent.sent) {
        await query('DELETE FROM email_change_codes WHERE user_id = $1', [row.id])
        return res.status(502).json({ error: 'We could not send the verification email. Check the address and try again.' })
      }
    }
    return res.json({ ok: true, newEmail, expiresInMinutes: SIGNUP_CODE_TTL_MINUTES })
  } catch (error) {
    console.error('email change start failed:', error)
    return res.status(500).json({ error: 'Could not send the verification code.' })
  }
})

// POST /api/auth/email-change/confirm { code }
router.post('/email-change/confirm', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : ''
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code we emailed you.' })
  try {
    const { rows } = await query('SELECT * FROM email_change_codes WHERE user_id = $1', [req.auth.sub])
    const pending = rows[0]
    if (!pending) return res.status(400).json({ error: 'No email change is waiting. Start again.' })
    if (new Date(pending.expires_at) < new Date()) {
      await query('DELETE FROM email_change_codes WHERE user_id = $1', [req.auth.sub])
      return res.status(410).json({ error: 'That code expired. Ask for a new one.' })
    }
    // Counted before checking, in one step (see useSignupCode).
    const { rows: counted } = await query(
      'UPDATE email_change_codes SET attempts = attempts + 1 WHERE user_id = $1 AND attempts < $2 RETURNING attempts',
      [req.auth.sub, SIGNUP_CODE_MAX_ATTEMPTS],
    )
    if (!counted[0]) return res.status(429).json({ error: 'Too many wrong codes. Ask for a new one.' })
    if (!(await bcrypt.compare(code, pending.code_hash))) {
      const left = SIGNUP_CODE_MAX_ATTEMPTS - counted[0].attempts
      return res.status(401).json({ error: left > 0 ? `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Ask for a new one.' })
    }
    // Spend it first: two racing requests with one good code, only one wins.
    const spent = await query('DELETE FROM email_change_codes WHERE user_id = $1 AND code_hash = $2', [req.auth.sub, pending.code_hash])
    if (spent.rowCount === 0) return res.status(400).json({ error: 'No email change is waiting. Start again.' })

    const { rows: before } = await query('SELECT email, name, language FROM users WHERE id = $1', [req.auth.sub])
    if (!before[0]) return res.status(404).json({ error: 'Account not found.' })
    let updated
    try {
      updated = (await query('UPDATE users SET email = $1 WHERE id = $2 RETURNING *', [pending.new_email, req.auth.sub])).rows[0]
    } catch (error) {
      // Someone signed up with it after the code went out.
      if (error.code === '23505') return res.status(409).json({ error: 'An account with that email already exists.' })
      throw error
    }
    await recordAuditNow(req, { action: AUDIT.EMAIL_CHANGED, subjectUserId: req.auth.sub, objectType: 'account', objectId: req.auth.sub })
    // As with a password change: end other sessions, keep this device signed in.
    await endSessions(req.auth.sub)
    sendEmailChangedNotice({ to: before[0].email, name: before[0].name, newEmail: pending.new_email, language: before[0].language })
      .catch((error) => console.error('email changed notice failed:', error))
    const user = publicUser(updated)
    return res.json({ ok: true, user, token: signToken(user, { extra: sessionClaims(req, user.id) }) })
  } catch (error) {
    console.error('email change confirm failed:', error)
    return res.status(500).json({ error: 'Could not change your email.' })
  }
})

router.put('/password', requireDb, requireAuth(), async (req, res) => {
  const currentPassword = req.body.currentPassword
  const newPassword = validatePassword(req.body.newPassword || '')

  if (!currentPassword) {
    return res.status(400).json({ error: 'Current password is required.' })
  }
  if (!newPassword) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' })
  }
  if (isWeakPassword(newPassword)) {
    return res.status(400).json({ error: WEAK_PASSWORD_MESSAGE })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })

    const ok = await verifyPassword(currentPassword, rows[0].password_hash)
    if (!ok) return res.status(403).json({ error: 'Current password is incorrect.' })

    if (newPassword === currentPassword) return res.status(400).json({ error: 'Choose a new password that is different from the current one.' })
    const hash = await hashPassword(newPassword)
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.auth.sub])
    // Whoever knew the old password may still hold a session; end them all and
    // hand this device a fresh one so it stays signed in.
    await endSessions(req.auth.sub)
    noteSecurityChange(rows[0], 'password')

    const user = publicUser({ ...rows[0], password_hash: hash })
    return res.json({ ok: true, user, token: signToken(user, { extra: sessionClaims(req, user.id) }) })
  } catch (error) {
    console.error('password change failed:', error)
    return res.status(500).json({ error: 'Could not update password.' })
  }
})

// Set or update sync PIN
router.put('/sync-pin', requireDb, requireAuth(), async (req, res) => {
  const syncPin = validateSyncPin(req.body.syncPin || '')
  
  if (!syncPin) {
    return res.status(400).json({ error: 'Sync PIN must be exactly 5 digits.' })
  }

  try {
    // Check if PIN is already taken by another user
    await clearExpiredSyncPins()
    const existing = await query('SELECT 1 FROM users WHERE sync_pin = $1 AND id != $2', [syncPin, req.auth.sub])
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'This sync PIN is already in use.' })
    }

    const { rows } = await query(SET_SYNC_PIN, [syncPin, req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    return res.json({ user: publicUser(rows[0]) })
  } catch (error) {
    console.error('sync-pin update failed:', error)
    return res.status(500).json({ error: 'Could not update sync PIN.' })
  }
})

// The account locks /login applies after the password: a school that requires
// its own sign-in for students, and an under-13 account still waiting for a
// parent's OK. Every other way in (sync PIN, passkey) must apply them too, or
// the lock is simply routed around. Returns { status, body } or null.
export async function accountLockGate(row) {
  if (row.role === 'student' && row.auth_provider !== 'sso') {
    const signIn = await signInPolicyForEmail(row.email)
    if (signIn?.policy?.signIn?.ssoOnly) {
      return {
        status: 403,
        body: {
          error: `${signIn.schoolName || 'Your school'} requires you to sign in with your school account. Use the school sign-in option instead of a password.`,
          ssoRequired: true,
        },
      }
    }
  }
  if (row.parental_consent_status === 'pending') {
    return {
      status: 403,
      body: { error: 'A parent or guardian needs to approve this account first. Ask them to check their email.', parentalConsentPending: true },
    }
  }
  return null
}

// Both PIN routes below issue a session the same way /login does, so they
// have to respect the same gates — the account locks above, and TOTP (with
// the mandatory-MFA requirement for privileged roles) — or they're routed
// around. Returns a response body to send instead of a session, or null.
async function secondFactorGate(row) {
  const locked = await accountLockGate(row)
  if (locked) return locked
  const secondFactor = await secondFactorChallenge(row)
  if (secondFactor) return { status: 200, body: secondFactor }
  // Past its enrolment deadline, a privileged account gets no session at all.
  // /login hands back an enrolment token for its setup flow; these routes have
  // no such flow, so they send the user to the normal sign-in page instead.
  const needsMfa = mfaRequiredForRole(row.role) && row.auth_provider !== 'sso'
  if (needsMfa && row.mfa_required_at && new Date(row.mfa_required_at) <= new Date()) {
    return {
      status: 403,
      body: { error: 'This account must finish two-factor setup. Sign in with your email and password.' },
    }
  }
  return null
}

// Set sync PIN using email + password (no JWT required — for users whose
// browser session doesn't have a token due to localStorage-only login).
router.post('/sync-pin-auth', authLimiter, requireDb, async (req, res) => {
  const email = validateEmail(loginEmailFrom(req.body.email))
  const password = req.body.password
  const syncPin = validateSyncPin(req.body.syncPin || '')

  if (!email) return res.status(400).json({ error: 'Enter a valid email address.' })
  if (!password) return res.status(400).json({ error: 'Password is required.' })
  if (!syncPin) return res.status(400).json({ error: 'Sync PIN must be exactly 5 digits.' })

  try {
    const { rows } = await query('SELECT * FROM users WHERE email = $1', [email])
    // Same answer, in the same time, whether or not the account exists (as /login).
    const ok = (await verifyPassword(password, rows[0]?.password_hash)) && rows.length > 0
    if (!ok) return res.status(401).json({ error: 'Invalid email or password.' })
    if (refusePaused(rows[0], res)) return

    // Gate before the PIN is written: a PIN set on a password alone would be
    // a standing second-factor bypass for POST /sync-login. The client
    // finishes the TOTP challenge and then sets the PIN via PUT /sync-pin.
    const gate = await secondFactorGate(rows[0])
    if (gate) return res.status(gate.status).json(gate.body)

    await clearExpiredSyncPins()
    const existing = await query('SELECT 1 FROM users WHERE sync_pin = $1 AND id != $2', [syncPin, rows[0].id])
    if (existing.rowCount > 0) return res.status(409).json({ error: 'This sync PIN is already in use.' })

    const { rows: updated } = await query(SET_SYNC_PIN, [syncPin, rows[0].id])
    const user = publicUser(updated[0])
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('sync-pin-auth failed:', error)
    return res.status(500).json({ error: 'Could not update sync PIN.' })
  }
})

// Login with sync PIN (for mobile app sync). The PIN is the only credential —
// no email — so it is 100,000 guesses away from *some* account with a PIN set,
// and a per-IP rate limit alone doesn't hold against a bot rotating IPs.
router.post('/sync-login', authLimiter, requireDb, verifyTurnstile(), async (req, res) => {
  const syncPin = validateSyncPin(req.body.syncPin || '')
  
  if (!syncPin) {
    return res.status(400).json({ error: 'Sync PIN must be exactly 5 digits.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE sync_pin = $1 AND sync_pin_expires_at > now()', [syncPin])
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid or expired sync PIN. Make a new one in Settings.' })
    }
    // Clear the sync PIN so it can't be reused — including when a second
    // factor is still outstanding, since the PIN has now been spent. The
    // WHERE makes the spend atomic: of two requests with one PIN, only the
    // one that clears it goes on to get a session.
    const spent = await query('UPDATE users SET sync_pin = NULL, sync_pin_expires_at = NULL WHERE id = $1 AND sync_pin = $2', [rows[0].id, syncPin])
    if (spent.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid or expired sync PIN. Make a new one in Settings.' })
    }
    const user = publicUser({ ...rows[0], sync_pin: null, sync_pin_expires_at: null })

    // A sync PIN is never the whole sign-in (the owner's rule, Nov 24): the
    // account's own second step if it has one (authenticator, passkey,
    // emailed code)...
    const gate = await secondFactorGate(rows[0])
    if (gate) return res.status(gate.status).json(gate.body)

    // ...and otherwise a 6-digit code emailed to the account, sent now. The
    // temp token's syncEmail claim lets /email-otp/send and /challenge take
    // it although the account hasn't turned emailed codes on.
    // The PIN is already spent, so a resend refused for being under a minute
    // (429) isn't a dead end: the code from a moment ago is still waiting.
    const problem = await issueEmailOtp(rows[0], 'login')
    // A 429 is fine only when the code waiting is a sign-in code (the one
    // from a moment ago). Otherwise (the email couldn't be sent, or another
    // kind of code, e.g. an email change, is still waiting) no code is on
    // its way, so give the PIN back for another try instead of wasting it.
    let usable = !problem
    if (problem?.status === 429) {
      const { rows: waiting } = await query("SELECT 1 FROM email_otp_codes WHERE user_id = $1 AND purpose = 'login' AND expires_at > now()", [rows[0].id])
      usable = waiting.length > 0
    }
    if (!usable) {
      await query(
        `UPDATE users SET sync_pin = $2, sync_pin_expires_at = $3
          WHERE id = $1 AND sync_pin IS NULL AND $3 > now()
            AND NOT EXISTS (SELECT 1 FROM users o WHERE o.sync_pin = $2)`,
        [rows[0].id, syncPin, rows[0].sync_pin_expires_at],
      ).catch((e) => console.error('sync PIN give-back failed:', e.message))
      // The wait is the one-a-minute resend limit, not the sign-in limiter's window.
      if (problem.status === 429) res.set('Retry-After', '60')
      return res.status(problem.status).json({ error: problem.error })
    }
    return res.json({ requiresTotp: true, methods: ['email'], emailSent: true, tempToken: signTempToken(user, { syncEmail: true }) })
  } catch (error) {
    console.error('sync-login failed:', error)
    return res.status(500).json({ error: 'Could not sign in with sync PIN.' })
  }
})

// ---------------------------------------------------------------------------
// TOTP Two-Factor Authentication
// ---------------------------------------------------------------------------

// Shared with server/routes/passkeys.js: a passkey stands where a TOTP code
// does, so an account whose only second factor is a passkey gets the same
// codes to fall back on when that device is lost.
export function backupCodesLeft(stored) {
  try { const list = JSON.parse(stored || '[]'); return Array.isArray(list) ? list.length : 0 } catch { return 0 }
}

export function generateBackupCodes(count = 10) {
  const codes = []
  for (let i = 0; i < count; i++) {
    codes.push(crypto.randomBytes(4).toString('hex'))
  }
  return codes
}

export async function hashBackupCodes(codes) {
  const hashed = []
  for (const code of codes) {
    hashed.push(await bcrypt.hash(code, 10))
  }
  return JSON.stringify(hashed)
}

// POST /api/auth/totp/setup — generate secret + backup codes (not yet enabled)
router.post('/totp/setup', authLimiter, requireDb, requireAuthOrEnrollment, async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const row = rows[0]
    if (row.totp_enabled) {
      return res.status(400).json({ error: '2FA is already enabled. Disable it first.' })
    }

    const totp = new OTPAuth.TOTP({
      issuer: 'VolunTrack',
      label: row.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: new OTPAuth.Secret({ size: 20 }),
    })

    const uri = totp.toString()
    const secretBase32 = totp.secret.base32

    const backupCodes = generateBackupCodes(10)
    const hashed = await hashBackupCodes(backupCodes)

    // Store the secret temporarily (not enabled yet)
    await query(
      'UPDATE users SET totp_secret = $1, backup_codes = $2 WHERE id = $3',
      [secretBase32, hashed, req.auth.sub],
    )

    return res.json({ secret: secretBase32, uri, backupCodes })
  } catch (error) {
    console.error('totp setup failed:', error)
    return res.status(500).json({ error: 'Could not set up 2FA.' })
  }
})

// POST /api/auth/totp/verify-setup — confirm a code to enable 2FA
router.post('/totp/verify-setup', authLimiter, requireDb, requireAuthOrEnrollment, async (req, res) => {
  const code = String(req.body.code || '').trim()
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter a 6-digit code.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const row = rows[0]
    if (row.totp_enabled) {
      return res.status(400).json({ error: '2FA is already enabled.' })
    }
    if (!row.totp_secret) {
      return res.status(400).json({ error: 'No 2FA setup in progress. Run /totp/setup first.' })
    }

    const totp = new OTPAuth.TOTP({
      issuer: 'VolunTrack',
      label: row.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(row.totp_secret),
    })

    const delta = totp.validate({ token: code, window: 1 })
    if (delta === null) {
      return res.status(401).json({ error: 'Invalid code. Try again.' })
    }

    // Enrolment satisfied, so the deadline no longer applies. The code just
    // used counts as spent (#1398), so it can't also sign in.
    await query('UPDATE users SET totp_enabled = true, mfa_required_at = NULL, totp_last_step = $2 WHERE id = $1',
      [req.auth.sub, Math.floor(Date.now() / 30000) + delta])
    // Reflect the write: `row` predates the UPDATE, so spreading it alone
    // would hand the client a deadline that no longer exists and leave the
    // UI nagging about enrolment the user has just completed.
    const enabled = publicUser({ ...row, totp_enabled: true, mfa_required_at: null })

    // A user who got here on an enrolment token has no session yet — issuing
    // one now is what makes the forced-enrolment path usable instead of a
    // dead end. They have just proven possession of the TOTP secret.
    if (req.enrolling) {
      return res.json({ ok: true, user: enabled, token: signToken(enabled, { extra: sessionClaims(req, enabled.id) }) })
    }
    return res.json({ ok: true, user: enabled })
  } catch (error) {
    console.error('totp verify-setup failed:', error)
    return res.status(500).json({ error: 'Could not verify 2FA code.' })
  }
})

// POST /api/auth/totp/challenge — verify TOTP during login (uses temp token)
router.post('/totp/challenge', authLimiter, requireDb, async (req, res) => {
  const { tempToken, code } = req.body
  if (!tempToken || typeof tempToken !== 'string') {
    return res.status(400).json({ error: 'Missing temporary token.' })
  }
  if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
    return res.status(400).json({ error: 'Enter a 6-digit code.' })
  }

  const payload = verifyTempToken(tempToken)
  if (!payload) {
    return res.status(401).json({ error: 'Session expired. Please log in again.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const row = rows[0]

    if (!row.totp_enabled || !row.totp_secret) {
      return res.status(400).json({ error: '2FA is not enabled on this account.' })
    }

    // Bound to the account, not the IP: 6 digits is only ~1e6 possibilities,
    // which a botnet spreading attempts across addresses would walk through
    // while staying under any per-IP limit.
    if (row.totp_locked_until && new Date(row.totp_locked_until) > new Date()) {
      return res.status(429).json({ error: 'Too many incorrect codes. Try again in a few minutes.' })
    }

    const totp = new OTPAuth.TOTP({
      issuer: 'VolunTrack',
      label: row.email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(row.totp_secret),
    })

    const delta = totp.validate({ token: code.trim(), window: 1 })
    if (delta === null) {
      const attempts = (row.totp_failed_attempts || 0) + 1
      // Explicit casts: $2 is both assigned to an integer column and compared,
      // and without them Postgres fails with "inconsistent types deduced for
      // parameter $2" — which a swallowed error would turn into a lockout
      // that silently never engages.
      await query(
        `UPDATE users
            SET totp_failed_attempts = $2::int,
                totp_locked_until = CASE WHEN $2::int >= $3::int
                                         THEN now() + interval '15 minutes'
                                         ELSE totp_locked_until END
          WHERE id = $1`,
        [row.id, attempts, TOTP_MAX_ATTEMPTS],
      ).catch((e) => console.error('totp lockout update failed:', e.message))
      return res.status(401).json({ error: 'Invalid code. Try again.' })
    }

    // A code stays valid for its whole 30 seconds, so without this anyone who
    // saw it typed could sign in with it again straight away.
    // The step is claimed in the same UPDATE that checks it (#1398), so two
    // requests sent at once with the same code can't both get in.
    const step = Math.floor(Date.now() / 30000) + delta
    if (row.totp_last_step != null && step <= Number(row.totp_last_step)) {
      return res.status(401).json({ error: 'That code was already used. Wait for the next one.' })
    }

    // Success clears the counter, so a user who fumbles a code then gets it
    // right isn't left one mistake away from a lockout.
    const claimed = await query(
      `UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL, totp_last_step = $2
        WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)
        RETURNING id`,
      [row.id, step],
    )
    if (claimed.rowCount === 0) {
      return res.status(401).json({ error: 'That code was already used. Wait for the next one.' })
    }

    if (await stopAfterSecondStep(req, res, row, payload)) return
    const user = publicUser(row)
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user })
  } catch (error) {
    console.error('totp challenge failed:', error)
    return res.status(500).json({ error: 'Could not verify code.' })
  }
})

// POST /api/auth/totp/backup-codes { password } or { code } — a new set of
// backup codes (#1716), replacing every old one. Needs the password, or for
// an account with none, a code from its authenticator app. The new codes
// are shown once in this answer; the account is told by email.
router.post('/totp/backup-codes', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const { rows: [row] } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    if (!(row.totp_enabled || await hasPasskeys(row.id))) {
      return res.status(400).json({ error: 'Turn on two-step sign-in first.' })
    }
    if (row.password_hash) {
      const password = req.body?.password
      if (!password || typeof password !== 'string') return res.status(400).json({ error: 'Enter your password.' })
      if (!(await verifyPassword(password, row.password_hash))) return res.status(403).json({ error: 'Incorrect password.' })
    } else {
      const code = String(req.body?.code || '').trim()
      if (!row.totp_enabled || !row.totp_secret || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' })
      }
      const totp = new OTPAuth.TOTP({ issuer: 'VolunTrack', label: row.email, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(row.totp_secret) })
      if (totp.validate({ token: code, window: 1 }) === null) return res.status(401).json({ error: 'Invalid code. Try again.' })
    }
    const codes = generateBackupCodes(10)
    await query('UPDATE users SET backup_codes = $1 WHERE id = $2', [await hashBackupCodes(codes), row.id])
    noteSecurityChange(row, 'backup_codes')
    return res.json({ backupCodes: codes, backupCodesLeft: codes.length })
  } catch (error) {
    console.error('backup codes refresh failed:', error)
    return res.status(500).json({ error: 'Could not make new backup codes.' })
  }
})

// POST /api/auth/totp/disable — disable 2FA (requires password)
router.post('/totp/disable', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const password = req.body.password
  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'Password is required to disable 2FA.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [req.auth.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const row = rows[0]

    if (!row.totp_enabled) {
      return res.status(400).json({ error: '2FA is not enabled.' })
    }

    const ok = await verifyPassword(password, row.password_hash)
    if (!ok) return res.status(403).json({ error: 'Incorrect password.' })

    // Turning MFA off on a privileged account must re-arm the requirement,
    // not silently exempt it forever. A short window, since this account was
    // already enrolled and is choosing to step back.
    const rearm = mfaRequiredForRole(row.role) && row.auth_provider !== 'sso'
    // The backup codes stay while a passkey is still a second factor —
    // they're its only way back in if that device is lost.
    const keepCodes = await hasPasskeys(row.id)
    await query(
      `UPDATE users
          SET totp_enabled = false, totp_secret = NULL,
              backup_codes = CASE WHEN $3 THEN backup_codes ELSE NULL END,
              mfa_required_at = CASE WHEN $2 THEN now() + interval '7 days' ELSE NULL END
        WHERE id = $1`,
      [req.auth.sub, rearm, keepCodes],
    )
    const updated = { ...row, totp_enabled: false, totp_secret: null, backup_codes: keepCodes ? row.backup_codes : null }
    noteSecurityChange(row, 'totp_off')
    return res.json({ ok: true, user: publicUser(updated) })
  } catch (error) {
    console.error('totp disable failed:', error)
    return res.status(500).json({ error: 'Could not disable 2FA.' })
  }
})

// POST /api/auth/totp/backup-recovery — use a backup code in place of the
// TOTP code during login. Like /totp/challenge, this requires a valid
// tempToken from a successful password login: a backup code only ever
// substitutes for the second factor, never for the password.
router.post('/totp/backup-recovery', authLimiter, requireDb, async (req, res) => {
  const { tempToken } = req.body
  const code = String(req.body.code || '').trim().toLowerCase()

  if (!tempToken || typeof tempToken !== 'string') {
    return res.status(400).json({ error: 'Session expired. Please log in again.' })
  }
  if (!code) return res.status(400).json({ error: 'Backup code is required.' })

  const payload = verifyTempToken(tempToken)
  if (!payload) {
    return res.status(401).json({ error: 'Session expired. Please log in again.' })
  }

  try {
    const { rows } = await query('SELECT * FROM users WHERE id = $1', [payload.sub])
    if (rows.length === 0) return res.status(404).json({ error: 'Account not found.' })
    const row = rows[0]

    // Codes back up whichever second factor the account has — an
    // authenticator app or a passkey.
    if (!row.backup_codes || !(row.totp_enabled || await hasPasskeys(row.id))) {
      return res.status(400).json({ error: '2FA is not enabled on this account.' })
    }

    // Shares /totp/challenge's per-account lockout, deliberately: a separate
    // counter would just let an attacker who has run the live-code lockout
    // out of attempts switch to guessing backup codes instead, and the
    // per-IP limiter alone is walkable with rotating addresses.
    if (row.totp_locked_until && new Date(row.totp_locked_until) > new Date()) {
      return res.status(429).json({ error: 'Too many incorrect codes. Try again in a few minutes.' })
    }

    const hashedCodes = JSON.parse(row.backup_codes)
    let matchedIndex = -1

    for (let i = 0; i < hashedCodes.length; i++) {
      if (await bcrypt.compare(code, hashedCodes[i])) {
        matchedIndex = i
        break
      }
    }

    if (matchedIndex === -1) {
      const attempts = (row.totp_failed_attempts || 0) + 1
      // See /totp/challenge for why the casts are explicit.
      await query(
        `UPDATE users
            SET totp_failed_attempts = $2::int,
                totp_locked_until = CASE WHEN $2::int >= $3::int
                                         THEN now() + interval '15 minutes'
                                         ELSE totp_locked_until END
          WHERE id = $1`,
        [row.id, attempts, TOTP_MAX_ATTEMPTS],
      ).catch((e) => console.error('totp lockout update failed:', e.message))
      return res.status(401).json({ error: 'Invalid backup code.' })
    }

    // Remove the used backup code. Conditional on the list being unchanged
    // since it was read, so two requests racing with the same code can't
    // both spend it: the second finds the list already shorter and fails.
    hashedCodes.splice(matchedIndex, 1)
    const spent = await query(
      'UPDATE users SET backup_codes = $1 WHERE id = $2 AND backup_codes = $3',
      [JSON.stringify(hashedCodes), row.id, row.backup_codes],
    )
    if (spent.rowCount === 0) return res.status(401).json({ error: 'Invalid backup code.' })
    await query(
      'UPDATE users SET totp_failed_attempts = 0, totp_locked_until = NULL WHERE id = $1',
      [row.id],
    ).catch((e) => console.error('totp counter reset failed:', e.message))

    // That was the last one (#1716): make a new set at once and email it to
    // the account's own address, so they're never left without a way back in.
    let stored = JSON.stringify(hashedCodes)
    let newCodesEmailed = false
    if (hashedCodes.length === 0) {
      const fresh = generateBackupCodes(10)
      const hashed = await hashBackupCodes(fresh)
      const { rowCount } = await query('UPDATE users SET backup_codes = $1 WHERE id = $2 AND backup_codes = $3', [hashed, row.id, stored])
      if (rowCount) {
        stored = hashed
        newCodesEmailed = true
        sendNewBackupCodesEmail({ to: row.email, name: row.name, language: row.language, codes: fresh })
          .catch((e) => console.error('new backup codes email failed:', e.message))
      }
    }

    // A backup code stands in for the second step, so it ends the same way
    // (#1820): the parent-help step-up gets its token, not a session.
    if (await stopAfterSecondStep(req, res, row, payload)) return
    const user = publicUser({ ...row, backup_codes: stored })
    noteSignIn(req, user) // new-device email (#886); not awaited
    return res.json({ token: signToken(user, { extra: sessionClaims(req, user.id) }), user, backupCodesLeft: user.backupCodesLeft, newCodesEmailed })
  } catch (error) {
    console.error('totp backup-recovery failed:', error)
    return res.status(500).json({ error: 'Could not verify backup code.' })
  }
})

// Roles that may erase themselves here. Deliberately narrow: public_tasks
// .created_by CASCADEs, and schools/organizations have no owner column, so a
// school or org account deleting itself would take its tasks with it and
// orphan the school its students are attached to. Those go through support.
const SELF_DELETABLE_ROLES = ['student', 'volunteer', 'parent']

// GET /api/auth/account/deletion-impact — what deleting would cancel, so the
// Settings screen can warn an organizer before they confirm.
router.get('/account/deletion-impact', authLimiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const events = await upcomingEventsFor(req.auth.sub)
    return res.json({
      upcomingEvents: events.length,
      peopleSignedUp: events.reduce((n, e) => n + e.people.length, 0),
    })
  } catch (error) {
    console.error('deletion impact failed:', error)
    return res.status(500).json({ error: 'Could not check your events.' })
  }
})

// DELETE /api/auth/account — erase the caller's own account and everything
// that hangs off it. Until this existed, "delete account" only cleared the
// browser (src/hooks/useAuth.jsx), so every row stayed in Postgres. See #183.
router.delete('/account', authLimiter, requireDb, requireAuth(), async (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const confirmEmail = String(req.body?.email || '').trim().toLowerCase()

  try {
    const { rows } = await query(
      'SELECT id, role, email, name, language, password_hash, school_id, organization_id FROM users WHERE id = $1',
      [req.auth.sub],
    )
    const row = rows[0]
    if (!row) return res.status(404).json({ error: 'Account not found.' })

    if (!SELF_DELETABLE_ROLES.includes(row.role)) {
      return res.status(403).json({
        error: 'School, organization, and admin accounts cannot be deleted here. Contact us so the records attached to them are transferred or closed properly.',
      })
    }

    // A stolen token must not be enough to erase someone's record, so the
    // password is re-checked here exactly as /totp/disable does. SSO accounts
    // have none; typing the address is the equivalent deliberate step.
    if (row.password_hash) {
      if (!password) return res.status(400).json({ error: 'Your password is required to delete your account.' })
      if (!(await verifyPassword(password, row.password_hash))) {
        return res.status(403).json({ error: 'Incorrect password.' })
      }
    } else if (confirmEmail !== String(row.email || '').toLowerCase()) {
      return res.status(400).json({ error: 'Type your email address to confirm deletion.' })
    }

    // Awaited, unlike every other audit call: actor_id references the row we
    // are about to delete, so a fire-and-forget insert could land after the
    // DELETE and fail its foreign key. The event has to outlive the account —
    // actor_id nulls out, actor_role and actor_hash remain.
    await recordAuditNow(req, {
      action: AUDIT.ACCOUNT_DELETED,
      subjectUserId: row.id,
      schoolId: row.school_id,
      organizationId: row.organization_id,
      objectType: 'account',
      objectId: row.id,
      meta: { role: row.role },
    })

    // Two things carry this person's details without cascading: reviews
    // (user_id has no foreign key, so a published one kept their name on the
    // public site) and supervisor requests (student_user_id is SET NULL, which
    // left their name and email and the supervisor's on the row).
    await query('DELETE FROM reviews WHERE user_id = $1', [row.id])
    await query('DELETE FROM supervisor_verifications WHERE student_user_id = $1', [row.id])

    // Everything else the account owns cascades: logs, goals, pdf_uploads, task
    // signups, reminders, push subscriptions, parent links. What survives is
    // exactly what the privacy policy says survives — audit events with the
    // identity dropped, proof files in a school's own bucket, and transcripts
    // already exported.
    // Deleting cascades away every task this account posted, signups and
    // all. Gather who is signed up for upcoming ones first, then tell them
    // once the account is really gone (#461).
    const events = await upcomingEventsFor(row.id)
    // Their logged hours go with the account, so copy them out first and
    // email them with the goodbye (#463). Parents log no hours.
    const logs = row.role === 'parent' ? null : (await query(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date, activity, category, hours, location, org_name,
              supervisor_name, verification_status, notes
         FROM logs WHERE user_id = $1 ORDER BY date, created_at`,
      [row.id],
    )).rows
    await query('DELETE FROM users WHERE id = $1', [row.id])
    if (events.length > 0) notifyEventsCancelledByDeletion(events)
    // Fire-and-forget: the account is already gone, so a mail hiccup must not
    // turn a finished deletion into an error.
    sendAccountDeletedEmail({ to: row.email, name: row.name, language: row.language, logs, cancelledEvents: events.length })
      .catch((error) => console.error('account deleted email failed:', error))
    return res.json({ ok: true, cancelledEvents: events.length })
  } catch (error) {
    console.error('account deletion failed:', error)
    return res.status(500).json({ error: 'Could not delete your account.' })
  }
})

export default router

// Tells the account's own address about a security change (#1402). Never
// awaited and never throws, so the change itself always succeeds.
export function noteSecurityChange(row, change) {
  if (!row?.email) return
  sendSecurityChangeEmail({ to: row.email, name: row.name, language: row.language, change })
    .catch((error) => console.error(`security notice (${change}) failed:`, error.message))
}
