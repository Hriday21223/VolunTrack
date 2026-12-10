// Cancelling a plan with a refund (#1331). Pure: which paid invoices get
// money back and how much, under the refund policy (/refunds) — the period in
// progress is prorated by months not used, a paid period that hasn't started
// comes back in full, the sign-up fee and other one-time fee lines never do.
import { refundQuote } from '../src/lib/refundCalc.js'

export const REFUND_LINK_DAYS = 14
export const REFUND_NOTE_MAX = 300

const ymd = (d) => {
  if (!d) return null
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d
  const t = new Date(d)
  if (Number.isNaN(t.getTime())) return null
  // The day it was paid, in the business's time zone.
  return t.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
}

/** 'YYYY-MM-DD', not more than a year either side of today, or null. */
export function readCancelOn(raw, today) {
  const s = String(raw || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T12:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null
  const t = new Date(`${today}T12:00:00Z`)
  if (Math.abs(d - t) > 366 * 86400000) return null
  return s
}

/**
 * @param invoices paid invoices of one account: { id, invoice_number, amount,
 *   billing_period, period_start, period_end, paid_at, charges }
 * @param cancelOn 'YYYY-MM-DD' — the day the cancellation was asked for
 * @returns {{ lines: Array<{ invoiceId, invoiceNumber, paid, months, used, unused, fees, refund, notStarted, periodStart }>, total }}
 */
export function refundPlan(invoices, cancelOn) {
  const lines = []
  for (const inv of invoices) {
    if (!['monthly', 'yearly'].includes(inv.billing_period)) continue
    const periodStart = ymd(inv.period_start) || ymd(inv.paid_at)
    const q = refundQuote({
      paid: inv.amount,
      billingPeriod: inv.billing_period,
      periodStart,
      periodEnd: ymd(inv.period_end),
      cancelOn,
      charges: inv.charges,
    })
    if (!q.ok || q.refund <= 0) continue
    lines.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoice_number,
      paid: Number(inv.amount),
      months: q.months,
      used: q.used,
      unused: q.unused,
      fees: q.fees,
      refund: q.refund,
      notStarted: q.notStarted,
      periodStart,
    })
  }
  lines.sort((a, b) => String(a.invoiceNumber).localeCompare(String(b.invoiceNumber)))
  const total = Math.round(lines.reduce((t, l) => t + l.refund, 0) * 100) / 100
  return { lines, total }
}

/** One plain line per invoice, for emails, the PDF and the admin. */
export function lineText(l) {
  const money = (n) => `$${Number(n).toFixed(2)}`
  if (l.notStarted) return `${l.invoiceNumber}: period not started yet, ${money(l.refund)} back in full`
  const base = l.paid - (l.fees || 0)
  return `${l.invoiceNumber}: ${money(base)} ÷ ${l.months} month${l.months === 1 ? '' : 's'} × ${l.unused} month${l.unused === 1 ? '' : 's'} not used = ${money(l.refund)}`
}
