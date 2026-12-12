import { addressKey } from './addressKey.js'
import { verifyTempToken } from './auth.js'
import { loginEmailFrom } from './childAccounts.js'

// Rate-limit key: a signed-in person's own id, otherwise their address.
// Students at one school usually share a single public address on school
// Wi-Fi, so counting by address alone throttles a whole class at once.
// Runs after the global authenticate, so req.auth is set when signed in.
export const perPersonKey = (req) => (req.auth?.sub ? `user:${req.auth.sub}` : `ip:${addressKey(req.ip)}`)

// Sign-in limits (#1400). Each try is counted against the account it aims at,
// so a class signing in on one school address isn't refused together, while
// guessing at one account stays capped. Pair it with an address-wide cap
// (see authLimiter) so one address can't try endless accounts.
//   - signed in: that account
//   - a second step (authenticator, emailed code, backup code): the account
//     its temporary token names; a bad token counts against the address
//   - an email or username typed in (sign-in, sign-up, password reset): that
//     address, written the way sign-in reads it, so "bob" and
//     "bob@child.voluntrack.invalid" share one count
//   - anything else (the sync PIN, whose PIN is the whole credential): the
//     address alone, so adding a made-up email gives no fresh allowance
const EMAIL_KEYED = new Set(['/api/auth/login', '/api/auth/register', '/api/auth/register/send-code', '/api/send-reset-email', '/api/auth/reset-password'])
export const signInKey = (req) => {
  if (req.auth?.sub) return `user:${req.auth.sub}`
  const ip = `ip:${addressKey(req.ip)}`
  if (typeof req.body?.tempToken === 'string') {
    const payload = verifyTempToken(req.body.tempToken)
    return payload?.sub ? `acct:${payload.sub}` : ip
  }
  const path = String(req.originalUrl || req.url || '').split('?')[0].replace(/\/+$/, '')
  if (!EMAIL_KEYED.has(path)) return ip
  const typed = typeof req.body?.email === 'string' ? req.body.email : (typeof req.body?.username === 'string' ? req.body.username : '')
  const email = loginEmailFrom(typed).trim().toLowerCase().slice(0, 254)
  return `${ip}|${email}`
}

// Everyday use (#1280): how many requests one signed-in person (or one
// address) may make in 15 minutes to the ordinary routes. Set high on
// purpose so busy pages, several tabs and the admin panel's polling never
// see "Too many requests"; it only stops a runaway loop. Limits that guard
// against guessing codes and passwords, or sending email and spam, keep
// their own small numbers.
export const EVERYDAY_MAX = 10000
