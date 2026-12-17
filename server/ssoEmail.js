import validator from 'validator'

// Same rule as entraTenantId() in routes/authSso.js.
const isEntra = (issuer) => /^https:\/\/login\.microsoftonline\.com\/[^/]+\/?$/.test(String(issuer || ''))

// The email address to trust from an ID token (#1398). Microsoft Entra's
// `email` claim is the mailbox attribute, which a tenant's admins (or an app
// in a tenant) can set to anything, even someone else's address ("nOAuth").
// For Entra we take it only when Microsoft says the domain owner verified it
// (`xms_edov`), else the sign-in name (`preferred_username`), which must be on
// a domain the tenant has proven it owns. Other providers: `email`.
export function trustedSsoEmail(connection, claims) {
  const clean = (v) => String(v || '').trim().toLowerCase()
  const email = clean(claims?.email)
  if (!isEntra(connection?.oidc_issuer)) return email
  const edov = claims?.xms_edov === true || claims?.xms_edov === 'true' || claims?.xms_edov === 1
  if (email && edov) return email
  const upn = clean(claims?.preferred_username)
  return upn && validator.isEmail(upn) ? upn : ''
}
