// A time limit on pay-ahead invoices (#1320, the owner's wish): after making
// them, a school or organization has CLAIM_DAYS to send the bank confirmation
// number (*I've paid this*). A number our team couldn't match starts the clock
// again. WARN_DAYS before the end they're emailed; when it runs out with no
// number, the unpaid pay-ahead invoices are cancelled (voided) and the account
// is marked unpaid, so it locks, and an organization's schools lock with it.
// Paying by card or the admin marking it paid stops the clock (status paid).
// Pure, so tests/payAheadDeadline.test.js covers it without a database.

export const CLAIM_DAYS = 14
export const WARN_DAYS = 3
// A payment pending at the bank: the main admin is reminded this often.
export const PENDING_ALERT_DAYS = 2
const DAY = 24 * 60 * 60 * 1000

// Whether this invoice still needs a confirmation number: an unpaid pay-ahead
// invoice with no number, or one whose number wasn't matched.
export function needsClaim(inv) {
  return Boolean(inv?.pay_ahead) && inv.status === 'sent' && (!inv.claimed_at || Boolean(inv.claim_rejected_at))
}

// When the time runs out (a Date), or null when there's no clock running.
export function claimDeadline(inv) {
  if (!needsClaim(inv)) return null
  const start = Math.max(new Date(inv.created_at).getTime(), inv.claim_rejected_at ? new Date(inv.claim_rejected_at).getTime() : 0)
  return Number.isFinite(start) ? new Date(start + CLAIM_DAYS * DAY) : null
}

// The same rule in SQL, for invoices aliased `i`.
export const NEEDS_CLAIM_SQL = `(i.pay_ahead AND i.status = 'sent' AND (i.claimed_at IS NULL OR i.claim_rejected_at IS NOT NULL))`
export const DEADLINE_SQL = `(GREATEST(i.created_at, COALESCE(i.claim_rejected_at, i.created_at)) + interval '${CLAIM_DAYS} days')`

// Why an account is locked, kept on schools/organizations.lock_reason (with
// the cancelled invoice numbers in lock_invoices) so the dashboards can say it
// in the customer's language. Only read while payment_status isn't paid.
export const LOCK_PAY_AHEAD_MISSED = 'pay_ahead_missed'
