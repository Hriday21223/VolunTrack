// Unsubscribe from marketing emails for schools and organizations (#1641).
// The referral invites and the admin's bulk emails are promotional, so each
// one carries a link (and a one-click List-Unsubscribe header, which Gmail
// and Yahoo show) that stops them for that customer. Account emails
// (invoices, receipts, security, sign-in) are never affected.
//
// The link is signed, not stored: an HMAC of the kind and id with a key
// derived from JWT_SECRET, so nobody can unsubscribe a customer they don't
// get email for.
import crypto from 'node:crypto'
import { emailApiBase } from './email.js'

export const OPT_OUT_KINDS = ['school', 'organization']
export const OPT_OUT_TABLE = { school: 'schools', organization: 'organizations' }

function key() {
  const s = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-insecure-secret')
  if (!s) throw new Error('JWT_SECRET is required in production.')
  return crypto.createHash('sha256').update(`marketing-opt-out:${s}`).digest()
}

export function optOutToken(kind, id) {
  return crypto.createHmac('sha256', key()).update(`${kind}:${id}`).digest('base64url')
}

export function verifyOptOut(kind, id, token) {
  if (!OPT_OUT_KINDS.includes(kind) || !id || typeof token !== 'string') return false
  const want = Buffer.from(optOutToken(kind, String(id)))
  const got = Buffer.from(token)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

const qs = (kind, id) => `k=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}&t=${optOutToken(kind, id)}`

// The page people open from the link (asks before changing anything).
export function optOutPageUrl(kind, id) {
  return `${emailApiBase()}/email-preferences?${qs(kind, id)}`
}

// The one-click address mail apps POST to (RFC 8058).
export function optOutOneClickUrl(kind, id) {
  return `${emailApiBase()}/api/customer-emails/unsubscribe?${qs(kind, id)}`
}

// The line at the end of a marketing email.
export function optOutFooterHtml(kind, id) {
  return `<p style="margin-top:16px;font-size:12px;color:#888">You got this because your ${kind === 'school' ? 'school' : 'organization'} uses VolunTrack. <a href="${optOutPageUrl(kind, id)}">Unsubscribe from these emails</a> (invoices and account emails still come).</p>`
}
