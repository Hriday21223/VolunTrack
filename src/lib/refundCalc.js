// Refund calculator for the admin (#1325), following the refund policy on
// /refunds: what they paid for the period ÷ months in the period × months
// not used. The month the cancellation arrives in counts as used; a period
// that hasn't started yet comes back in full. The sign-up fee and other
// one-time fee lines (and the tax on them) are never refunded.

const round2 = (n) => Math.round(n * 100) / 100

// 'YYYY-MM-DD' → { y, m, d } (no time zones involved).
function parts(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''))
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null
}

// Whole months from a to b, counting a month as finished only once its day
// of the month is reached again (Jan 15 → Mar 14 = 1, → Mar 15 = 2).
function monthsBetween(a, b) {
  let n = (b.y - a.y) * 12 + (b.m - a.m)
  if (b.d < a.d) n -= 1
  return n
}

export function monthsInPeriod({ billingPeriod, periodStart, periodEnd }) {
  const s = parts(periodStart)
  const e = parts(periodEnd)
  if (s && e) {
    // period_end is the last day, so the next day closes the period.
    const after = new Date(Date.UTC(e.y, e.m - 1, e.d + 1))
    const n = monthsBetween(s, { y: after.getUTCFullYear(), m: after.getUTCMonth() + 1, d: after.getUTCDate() })
    if (n >= 1) return n
  }
  if (billingPeriod === 'yearly') return 12
  if (billingPeriod === 'monthly') return 1
  return null
}

// Fee lines (and their share of tax) aren't refunded.
export function keptFees(charges) {
  const fees = Array.isArray(charges?.fees) ? charges.fees.reduce((t, f) => t + (Number(f.amount) || 0), 0) : 0
  const tax = Number(charges?.taxPercent) || 0
  return round2(fees * (1 + tax / 100))
}

/**
 * @returns {{ ok: true, base, fees, months, used, unused, perMonth, refund, notStarted }
 *          | { ok: false, reason }}
 */
export function refundQuote({ paid, billingPeriod, periodStart, periodEnd, cancelOn, charges }) {
  const amount = Number(paid)
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, reason: 'Nothing was paid on this invoice.' }
  if (billingPeriod === 'one_time') return { ok: false, reason: 'A one-time invoice has no period to refund.' }
  const months = monthsInPeriod({ billingPeriod, periodStart, periodEnd })
  if (!months) return { ok: false, reason: 'This invoice has no billing period.' }
  const start = parts(periodStart)
  const cancel = parts(cancelOn)
  if (!start) return { ok: false, reason: 'Pick the day the period started.' }
  if (!cancel) return { ok: false, reason: 'Pick the day they asked to cancel.' }
  const fees = Math.min(keptFees(charges), amount)
  const base = round2(amount - fees)
  const before = cancel.y * 10000 + cancel.m * 100 + cancel.d < start.y * 10000 + start.m * 100 + start.d
  // The month in progress is used: Jan 15 start, cancel Mar 20 → 3 used.
  const used = before ? 0 : Math.min(months, monthsBetween(start, cancel) + 1)
  const unused = months - used
  const perMonth = base / months
  return {
    ok: true,
    base,
    fees,
    months,
    used,
    unused,
    perMonth: round2(perMonth),
    refund: before ? base : round2(perMonth * unused),
    notStarted: before,
  }
}
