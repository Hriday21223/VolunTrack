// Every way in asks for the account's second step (#1820). Pure, so the rules
// for the sign-ins that never see a password (Google / Apple, the single-use
// code the SPA trades at /api/auth/sso/exchange) can be tested on their own.
//
// The password sign-ins (/login, /sync-login, /sync-pin-auth) ask through
// secondFactorChallenge() in routes/auth.js. Google and Apple have no step of
// ours to run, so an account with one is sent to its password instead.
// School SSO accounts (auth_provider = 'sso') hold no VolunTrack password:
// their school's identity provider owns two-step sign-in, as /login already
// treats them (needsMfa skips SSO accounts, emailOtpAllowed() refuses them).

// Who may sign in with Google or Apple at all (#661).
export const SOCIAL_ROLES = ['student', 'volunteer', 'parent']

export const SOCIAL_TWO_STEP = 'This account uses two-step sign-in. Sign in with your password.'
export const SOCIAL_EXISTS = 'An account with this email already exists. Sign in with your password instead.'
export const SOCIAL_SCHOOL = 'Your school manages this account. Use your school sign-in instead.'

/** Any second step turned on: authenticator, emailed codes or a passkey. */
export function hasSecondStepOn(row, { hasPasskey = false } = {}) {
  return Boolean(row && (row.totp_enabled || row.email_otp_enabled || hasPasskey))
}

/**
 * Why `row` can't sign in (or be linked) through Google or Apple, or null.
 * `linking` = the email-match step, which answers "already exists".
 */
export function socialSignInRefusal(row, { hasPasskey = false, linking = false } = {}) {
  if (!row) return SOCIAL_TWO_STEP
  // Signing in around the school's own sign-in would skip its two-step too.
  if (row.auth_provider === 'sso') return SOCIAL_SCHOOL
  if (!SOCIAL_ROLES.includes(row.role) || hasSecondStepOn(row, { hasPasskey })) {
    return linking ? SOCIAL_EXISTS : SOCIAL_TWO_STEP
  }
  return null
}

/**
 * The single-use code from either callback, checked again when it is traded
 * for a session. A school SSO account (auth_provider = 'sso') came through its
 * school's identity provider, which owns its second step. Anything else came
 * through Google or Apple: the callback checked it, but a second step turned
 * on since then must still win.
 */
export function codeExchangeRefusal(row, { hasPasskey = false } = {}) {
  if (!row) return SOCIAL_TWO_STEP
  if (row.auth_provider === 'sso') return null
  return socialSignInRefusal(row, { hasPasskey })
}
