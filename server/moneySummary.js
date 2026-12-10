// The main admin's Money page (#1333). Pure: money in by month, what's owed,
// and renewals expected in the next 3 months. Chicago dates throughout, the
// same as the rest of the admin panel. Amounts in dollars, rounded to cents.
import { priceNumber } from './payAhead.js'

export const CHART_MONTHS = 12
export const RENEWAL_MONTHS = 3

const round = (n) => Math.round(n * 100) / 100
const ym = (d) => String(d).slice(0, 7)

/** 'YYYY-MM' for this month and the n-1 before it, oldest first. */
export function lastMonths(today, n = CHART_MONTHS) {
  const [y, m] = today.split('-').map(Number)
  const out = []
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1))
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  return out
}

/** The day `months` months after today (same day of month, clamped). */
export function addMonthsYmd(today, months) {
  const [y, m, d] = today.split('-').map(Number)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  const t = new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)))
  return t.toISOString().slice(0, 10)
}

/**
 * @param paid    [{ day: 'YYYY-MM-DD' (Chicago day paid), amount }]
 * @param refunds [{ day: 'YYYY-MM-DD' (Chicago day sent), amount }]
 */
export function moneyByMonth(paid, refunds, today) {
  const months = lastMonths(today)
  const rows = new Map(months.map((m) => [m, { month: m, received: 0, refunded: 0, count: 0 }]))
  for (const p of paid) {
    const r = rows.get(ym(p.day))
    if (r) { r.received += Number(p.amount) || 0; r.count += 1 }
  }
  for (const p of refunds) {
    const r = rows.get(ym(p.day))
    if (r) r.refunded += Number(p.amount) || 0
  }
  const list = [...rows.values()].map((r) => ({ ...r, received: round(r.received), refunded: round(r.refunded), net: round(r.received - r.refunded) }))
  const thisMonth = list[list.length - 1]
  const year = today.slice(0, 4)
  const sum = (from) => round(from.filter((p) => String(p.day).startsWith(year)).reduce((t, p) => t + (Number(p.amount) || 0), 0))
  const yearReceived = sum(paid)
  const yearRefunded = sum(refunds)
  return {
    months: list,
    thisMonth: { received: thisMonth.received, refunded: thisMonth.refunded, net: thisMonth.net, count: thisMonth.count },
    thisYear: { received: yearReceived, refunded: yearRefunded, net: round(yearReceived - yearRefunded) },
  }
}

/** Unpaid invoices: [{ amount, due_date }] → totals, with the overdue part. */
export function owed(invoices, today) {
  let total = 0
  let overdue = 0
  let overdueCount = 0
  for (const i of invoices) {
    const a = Number(i.amount) || 0
    total += a
    if (i.due_date && String(i.due_date).slice(0, 10) < today) { overdue += a; overdueCount += 1 }
  }
  return { total: round(total), count: invoices.length, overdue: round(overdue), overdueCount }
}

/**
 * Paying accounts whose paid period ends in the next RENEWAL_MONTHS months
 * and have nothing already invoiced for after it; the amount is their set
 * price (an organization priced per school: × its schools).
 * @param accounts [{ kind, id, name, due: 'YYYY-MM-DD', price_amount, price_period, per_school, schools, invoiced }]
 */
export function expectedRenewals(accounts, today) {
  const until = addMonthsYmd(today, RENEWAL_MONTHS)
  const months = lastMonths(addMonthsYmd(today, RENEWAL_MONTHS - 1), RENEWAL_MONTHS)
  const byMonth = new Map(months.map((m) => [m, { month: m, amount: 0, count: 0 }]))
  const list = []
  let noPrice = 0
  for (const a of accounts) {
    if (!a.due || a.due < today || a.due >= until || a.invoiced) continue
    if (a.price_period === 'one_time') continue
    const price = priceNumber(a.price_amount)
    if (!price) { noPrice += 1; continue }
    const amount = round(a.kind === 'organization' && a.per_school ? price * Math.max(1, Number(a.schools) || 0) : price)
    list.push({ kind: a.kind, id: a.id, name: a.name, due: a.due, amount, period: a.price_period || null })
    const b = byMonth.get(ym(a.due))
    if (b) { b.amount = round(b.amount + amount); b.count += 1 }
  }
  list.sort((x, y) => x.due.localeCompare(y.due) || String(x.name).localeCompare(String(y.name)))
  return { total: round(list.reduce((t, r) => t + r.amount, 0)), byMonth: [...byMonth.values()], list, noPrice }
}
