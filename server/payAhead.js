// Paying ahead (#1273). A school or organization pays for future periods now:
// each period is its own invoice and its own payment, never one combined
// charge. Pure, so tests/payAhead.test.js covers it without a database.

// How far ahead one account may go, and how many pay-ahead invoices may be
// waiting unpaid at once.
export const MAX_AHEAD = { monthly: 12, yearly: 3 }
export const MAX_OPEN_AHEAD = 12
// The owner's optional discount for paying ahead (site_settings
// `pay_ahead_discount`). A surprise: customers never see it until it's on
// their invoices, so nothing a customer can read returns it.
export const MAX_DISCOUNT_PERCENT = 50

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "$499.00", "499", "499 / month" → 499. Null when there's no usable price.
export function priceNumber(text) {
  const n = Number(String(text ?? '').replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

const parse = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''))
  return m ? { y: Number(m[1]), mo: Number(m[2]) - 1, d: Number(m[3]) } : null
}
const fmt = ({ y, mo, d }) => `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const daysIn = (y, mo) => new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()

// The anchor date moved n months on, keeping its day of the month where the
// month has it (Jan 31 → Feb 28 → Mar 31).
export function addMonths(dateStr, n) {
  const a = parse(dateStr)
  const total = a.mo + n
  const y = a.y + Math.floor(total / 12)
  const mo = ((total % 12) + 12) % 12
  return fmt({ y, mo, d: Math.min(a.d, daysIn(y, mo)) })
}

export function addDays(dateStr, n) {
  const a = parse(dateStr)
  const t = new Date(Date.UTC(a.y, a.mo, a.d + n))
  return fmt({ y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate() })
}

export function shortDate(dateStr) {
  const a = parse(dateStr)
  return a ? `${MONTHS[a.mo]} ${a.d}, ${a.y}` : ''
}

// Which invoices of a pay-ahead order get the discount (#1477): every one,
// or only the last, so the months before it are paid in full first.
export const DISCOUNT_APPLIES_TO = ['each', 'last']

// The discount the owner set, cleaned: { percent, minPeriods, appliesTo,
// oncePerCustomer }. Off = percent 0. `oncePerCustomer`: a school or
// organization gets it on one order only, ever, so it can't keep paying
// ahead to save every time.
export function readPayAheadDiscount(body) {
  const percent = Number(body?.percent ?? 0)
  const minPeriods = Number(body?.minPeriods ?? 1)
  const appliesTo = body?.appliesTo ?? 'each'
  if (!Number.isFinite(percent) || percent < 0 || percent > MAX_DISCOUNT_PERCENT) {
    return { error: `The discount must be 0 to ${MAX_DISCOUNT_PERCENT}%.` }
  }
  if (Math.round(percent * 100) !== percent * 100) return { error: 'Use at most two decimal places for the discount.' }
  if (!Number.isInteger(minPeriods) || minPeriods < 1 || minPeriods > MAX_AHEAD.monthly) {
    return { error: `The minimum must be 1 to ${MAX_AHEAD.monthly} periods.` }
  }
  if (!DISCOUNT_APPLIES_TO.includes(appliesTo)) return { error: 'Pick which invoices get the discount.' }
  return { percent, minPeriods, appliesTo, oncePerCustomer: body?.oncePerCustomer === true }
}

// The periods a pay-ahead would bill, before anything is saved.
//   price, period ('monthly'|'yearly'), perSchool + schoolCount (an
//   organization priced per school), coveredThrough (last day already on a
//   non-void invoice), dueDate (the account's next payment date), today,
//   count, openAhead (pay-ahead invoices already waiting), discount,
//   discountUsed (this account already has a discounted pay-ahead order).
export function payAheadPlan({
  price, period, perSchool = false, schoolCount = 0, coveredThrough = null, dueDate = null,
  today, count, openAhead = 0, discount = null, discountUsed = false,
}) {
  const each = priceNumber(price)
  if (!each) return { error: 'Your price hasn’t been set yet. Contact us to pay ahead.' }
  if (!MAX_AHEAD[period]) return { error: 'Paying ahead works for a monthly or yearly price.' }
  const units = perSchool ? Number(schoolCount) || 0 : 1
  if (units < 1) return { error: 'Your organization has no schools to pay for yet.' }
  const room = Math.max(0, Math.min(MAX_AHEAD[period], MAX_OPEN_AHEAD - openAhead))
  if (room === 0) return { error: 'You already have the most pay-ahead invoices waiting. Pay or cancel one first.' }
  const n = Number(count)
  if (!Number.isInteger(n) || n < 1) return { error: 'Pick how many periods to pay ahead.' }
  if (n > room) return { error: `You can pay at most ${room} ${period === 'yearly' ? 'year' : 'month'}${room === 1 ? '' : 's'} ahead right now.` }

  // The first period starts the day after what's already invoiced, else on
  // the next payment date, else today.
  let anchor = today
  if (coveredThrough && parse(coveredThrough)) anchor = addDays(coveredThrough, 1)
  else if (dueDate && parse(dueDate) && String(dueDate).slice(0, 10) > today) anchor = String(dueDate).slice(0, 10)
  if (anchor < today) anchor = today

  const months = period === 'yearly' ? 12 : 1
  const listPrice = Math.round(each * units * 100) / 100
  const earned = discount && discount.percent > 0 && n >= (discount.minPeriods || 1) && !(discount.oncePerCustomer && discountUsed)
  const onlyLast = discount?.appliesTo === 'last'
  const periods = []
  for (let i = 0; i < n; i++) {
    const start = addMonths(anchor, i * months)
    const end = addDays(addMonths(anchor, (i + 1) * months), -1)
    const percent = earned && (!onlyLast || i === n - 1) ? discount.percent : 0
    const amount = percent ? Math.round(listPrice * (100 - percent)) / 100 : listPrice
    periods.push({
      start, end, amount, listPrice, percent,
      // Only on the invoice itself: the discount isn't advertised beforehand.
      discountLabel: percent ? `Thank you for paying ahead — ${percent}% off` : null,
      description: `Pay ahead: ${shortDate(start)} – ${shortDate(end)}${perSchool ? ` (${units} school${units === 1 ? '' : 's'} × $${each.toFixed(2)})` : ''}`,
    })
  }
  return { periods, room, each, units }
}
