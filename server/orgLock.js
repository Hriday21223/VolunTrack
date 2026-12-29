// An organization that hasn't paid is locked (#1314), like a school on the
// school plan: its schools already lock (#962), and now so does its own
// dashboard. What stays open is what it needs to pay and to reach us:
// invoices (I've paid, pay ahead, card), coupons, payment instructions, its
// account and settings, notices, the help desk and contact.
//
// One guard in server.js (after authenticate) instead of a check on every
// route, so a new organization route is locked without anyone remembering
// to. It looks the organization up fresh from the database (not the token),
// so paying unlocks at once.

import { query, hasDatabase } from './db.js'
import { PENDING_LIMITED_MESSAGE } from './schoolActive.js'

// Paths an unpaid organization can't use: everything it manages and every
// report about its schools' students. Matched by prefix.
export const ORG_LOCKED_PREFIXES = [
  '/api/organization/',
  '/api/announcements/org',
  '/api/requirements/',
  '/api/features/org',
  '/api/auth/sso/connections',
  '/api/audit',
  '/api/embed/',
  '/api/storage/',
  '/api/tenant/domains',
  '/api/tenant/branding',
  '/api/webhooks',
  '/api/api-keys',
  '/api/school/',
  '/api/handover',
]

export const ORG_LOCKED_MESSAGE = 'Your organization has not completed payment yet. Your dashboard unlocks as soon as your payment is verified.'

export function orgPathLocked(path) {
  const p = String(path || '').split('?')[0]
  return ORG_LOCKED_PREFIXES.some((prefix) => p === prefix.replace(/\/$/, '') || p.startsWith(prefix))
}

export async function orgLockGuard(req, res, next) {
  if (req.auth?.role !== 'org' || !hasDatabase() || !orgPathLocked(req.originalUrl)) return next()
  try {
    const { rows: [row] } = await query(
      `SELECT o.payment_status, o.unlocked_for_pending FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`,
      [req.auth.sub],
    )
    // No organization row means the route's own checks answer; a paid one
    // (a trial counts as paid) goes on.
    if (!row) return next()
    if (row.payment_status === 'paid') {
      // Pending at the bank (#1323): view-only until the payment clears.
      if (row.unlocked_for_pending && !['GET', 'HEAD'].includes(req.method)) {
        return res.status(403).json({ error: PENDING_LIMITED_MESSAGE, pendingLimited: true })
      }
      return next()
    }
    return res.status(403).json({ error: ORG_LOCKED_MESSAGE, paymentRequired: true })
  } catch (e) {
    console.error('orgLockGuard check failed:', e.message)
    return res.status(500).json({ error: 'Could not verify your organization’s payment.' })
  }
}
