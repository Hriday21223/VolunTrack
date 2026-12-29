// Child accounts a parent makes for a child with no email (#1372). They sign
// in with a username; the account is stored with a reserved address under
// CHILD_EMAIL_DOMAIN (the .invalid top-level domain can never receive mail,
// RFC 2606), and sendEmail() drops anything sent there, so every place that
// emails an account simply skips them. The child can add a real email later
// in Settings (the usual email change), which turns it into a normal account.

export const CHILD_EMAIL_DOMAIN = 'child.voluntrack.invalid'
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/
// Who may pick their own username to sign in with (#1619).
export const USERNAME_ROLES = ['student', 'parent']
// Who may set one in Settings and sign in with it: also admins (#1673), who
// still need their password and two-step sign-in. Kept apart from
// USERNAME_ROLES, which also decides who can pick one at sign-up.
export const LOGIN_USERNAME_ROLES = [...USERNAME_ROLES, 'admin']

export function cleanUsername(value) {
  const u = String(value || '').trim().toLowerCase()
  return USERNAME_RE.test(u) ? u : null
}

export function usernameEmail(username) {
  const u = cleanUsername(username)
  return u ? `${u}@${CHILD_EMAIL_DOMAIN}` : null
}

export function isChildEmail(email) {
  return String(email || '').toLowerCase().endsWith(`@${CHILD_EMAIL_DOMAIN}`)
}

export function usernameOf(email) {
  return isChildEmail(email) ? String(email).slice(0, -(CHILD_EMAIL_DOMAIN.length + 1)) : null
}

// What the sign-in box holds → the address to look up. Without an @ it's a
// username; anything else is passed on as typed.
export function loginEmailFrom(input) {
  const s = String(input || '').trim()
  if (s && !s.includes('@')) return usernameEmail(s) || s
  return s
}

// What the "is this username free?" check (#1824) will look up: the same
// format rule sign-up uses (cleanUsername, lower-cased), or null. Anything with
// an @ is never looked up, so the check can't tell anyone whether an email
// address has an account.
export function usernameToCheck(value) {
  const s = String(value ?? '')
  if (s.length > 64 || s.includes('@')) return null
  return cleanUsername(s)
}
