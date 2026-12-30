// Email waitlist for launch news (#1805): people without Instagram leave an
// address and get launch news by email later. Pure helpers (tests/waitlist.test.js).
//
// The leave link is signed, not stored: an HMAC of the row id with a key
// derived from JWT_SECRET (like server/customerOptOut.js), so the admin's
// download can print every person's link and nobody can remove someone else.
import crypto from 'node:crypto'

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/
export const MAX_EMAIL = 254

// A trimmed, lowercased address, or null when it isn't one.
export function cleanWaitlistEmail(raw) {
  if (typeof raw !== 'string') return null
  const email = raw.trim().toLowerCase()
  if (!email || email.length > MAX_EMAIL || !EMAIL_RE.test(email)) return null
  return email
}

function key() {
  const s = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-insecure-secret')
  if (!s) throw new Error('JWT_SECRET is required in production.')
  return crypto.createHash('sha256').update(`waitlist-leave:${s}`).digest()
}

export function waitlistToken(id) {
  return crypto.createHmac('sha256', key()).update(String(id)).digest('base64url')
}

export function verifyWaitlistToken(id, token) {
  if (typeof id !== 'string' || !id || id.length > 100 || typeof token !== 'string' || token.length > 100) return false
  const want = Buffer.from(waitlistToken(id))
  const got = Buffer.from(token)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

// The path of the page that removes an address (asks before removing).
export function waitlistLeavePath(id) {
  return `/waitlist?leave=${encodeURIComponent(id)}&t=${waitlistToken(id)}`
}
