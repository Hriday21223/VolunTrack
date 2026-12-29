// What a school's Setup → Billing says about its plan (#1797): which plan it
// is on, how many students it has against the limit, the price, when it
// renews and how to move up. Pure, so the route only reads rows
// (tests/billingPlan.test.js).
import { CLUB_STUDENT_LIMIT } from './plans.js'

// How full a club is: 'full' at the limit, 'near' from 80%, else 'ok'.
export function usageLevel(count, limit) {
  if (!limit || count == null) return 'ok'
  if (count >= limit) return 'full'
  if (count >= limit * 0.8) return 'near'
  return 'ok'
}

const PERIODS = ['monthly', 'yearly', 'one_time']
const isoDay = (d) => {
  if (!d) return null
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  const s = String(d).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

/**
 * row: { plan, price_amount, price_period, payment_due_date, payment_status,
 *        trial_ends_at, renewal_stopped_at, organization_id, organization_name }
 * studentCount: students in the school now.
 * nextInvoice: the oldest unpaid invoice ({ invoice_number, amount, due_date }) or null.
 */
export function planSummary(row, studentCount, nextInvoice = null) {
  if (!row) return null
  const count = Number.isFinite(Number(studentCount)) ? Number(studentCount) : 0
  // A school in an organization is paid for by the organization (#962):
  // nothing here for the school itself to pay or renew.
  if (row.organization_id) {
    return {
      kind: 'organization',
      organizationName: row.organization_name || null,
      studentCount: count,
      studentLimit: null,
      usage: 'ok',
      price: null,
      renewsOn: null,
      renewalStopped: false,
      trialEndsAt: null,
      upgrade: 'none',
      nextInvoice: null,
    }
  }
  if (row.plan === 'club') {
    return {
      kind: 'club',
      organizationName: null,
      studentCount: count,
      studentLimit: CLUB_STUDENT_LIMIT,
      usage: usageLevel(count, CLUB_STUDENT_LIMIT),
      price: { free: true, amount: null, period: null },
      renewsOn: null,
      renewalStopped: false,
      trialEndsAt: null,
      upgrade: 'code',
      nextInvoice: null,
    }
  }
  const amount = typeof row.price_amount === 'string' && row.price_amount.trim() ? row.price_amount.trim().slice(0, 40) : null
  const period = PERIODS.includes(row.price_period) ? row.price_period : null
  const trialEndsAt = row.trial_ends_at ? isoDay(row.trial_ends_at) : null
  return {
    kind: 'school',
    organizationName: null,
    studentCount: count,
    studentLimit: null,
    usage: 'ok',
    price: amount ? { free: false, amount, period } : null,
    // A one-time price doesn't renew; otherwise the paid-through date is the renewal date.
    renewsOn: period === 'one_time' ? null : isoDay(row.payment_due_date),
    renewalStopped: Boolean(row.renewal_stopped_at),
    trialEndsAt,
    upgrade: 'none',
    nextInvoice: nextInvoice
      ? { number: nextInvoice.invoice_number || null, amount: nextInvoice.amount ?? null, dueDate: isoDay(nextInvoice.due_date) }
      : null,
  }
}
