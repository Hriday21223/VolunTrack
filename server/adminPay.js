// Pay for co-admins (#1277): pure rules, tested in tests/adminPay.test.js.
//
// The main admin gives each co-admin a rate by the hour, week, month or year.
// Hourly pay comes from the time they were checked in (admin_shifts). A
// weekly, monthly or yearly rate is paid per work day (Monday to Friday:
// 5 a week, 260 a year), so approved time off (a half day is half) comes off
// it. The app only keeps track: the money goes through the owner's own bank
// or app.

export const BASES = ['hour', 'week', 'month', 'year']
export const BASIS_LABEL = { hour: 'per hour', week: 'per week', month: 'per month', year: 'per year' }
export const METHODS = ['Zelle', 'PayPal', 'Venmo', 'Bank transfer', 'Check', 'Cash', 'Other']
export const MAX_AMOUNT = 1_000_000
// A shift nobody checked out of ends by itself after this long.
export const MAX_SHIFT_HOURS = 12
// No taps, typing or scrolling in the admin panel for this long ends a shift
// at the last activity (#1698), so time away isn't paid.
export const IDLE_MINUTES = 20
export const CODE_MINUTES = 10
export const CODE_TRIES = 5

const DAY = /^\d{4}-\d{2}-\d{2}$/
export const realDay = (s) => DAY.test(String(s || '')) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s)
const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5
export const daysBetween = (from, to) => Math.max(0, dayNum(to) - dayNum(from) + 1)
export const addDays = (s, n) => new Date((dayNum(s) + n) * 864e5).toISOString().slice(0, 10)

const cents = (n) => Math.round(n * 100) / 100

/** A money amount like "18.50" → 18.5, or null. Up to a million, two decimals. */
export function readAmount(raw) {
  const s = String(raw ?? '').replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const n = Number(s)
  return n > 0 && n <= MAX_AMOUNT ? n : null
}

/** { basis, amount, startsOn } from a request, or throws a message. */
export function readRate(body, today) {
  const basis = String(body?.basis || '')
  if (!BASES.includes(basis)) throw new Error('Pick hourly, weekly, monthly or yearly.')
  const amount = readAmount(body?.amount)
  if (amount === null) throw new Error('Type the pay as an amount like 18.50.')
  const startsOn = body?.startsOn ? String(body.startsOn) : today
  if (!realDay(startsOn)) throw new Error('Pick the day the pay starts.')
  return { basis, amount, startsOn }
}

// Saved rates (the owner's own list, e.g. "Standard hourly $18"), so a
// co-admin's pay is picked rather than typed each time.
export const MAX_SAVED_RATES = 20
export function readSavedRate(body) {
  const name = String(body?.name || '').trim().replace(/\s+/g, ' ')
  if (!name) throw new Error('Give the saved rate a name.')
  if (name.length > 40) throw new Error('Keep the name under 40 characters.')
  const basis = String(body?.basis || '')
  if (!BASES.includes(basis)) throw new Error('Pick hourly, weekly, monthly or yearly.')
  const amount = readAmount(body?.amount)
  if (amount === null) throw new Error('Type the pay as an amount like 18.50.')
  return { name, basis, amount }
}

const isWeekday = (n) => { const d = new Date(n * 864e5).getUTCDay(); return d !== 0 && d !== 6 }

/** Monday-to-Friday days from..to, both counted. */
export function workdays(from, to) {
  let n = 0
  for (let d = dayNum(from); d <= dayNum(to); d++) if (isWeekday(d)) n++
  return n
}

/** One work day's pay for a weekly, monthly or yearly rate. */
export function dayRate(basis, amount) {
  if (basis === 'week') return amount / 5
  if (basis === 'month') return (amount * 12) / 260
  if (basis === 'year') return amount / 260
  return 0
}

/** What a weekly, monthly or yearly rate earns over `days` work days. */
export function salaryFor(basis, amount, days) {
  return cents(dayRate(basis, amount) * days)
}

/**
 * Work days off from..to: approved time off [{ startsOn, endsOn, halfDay }],
 * weekends left out, a half day counted as half.
 */
export function daysOff(leaves, from, to) {
  let n = 0
  for (const l of leaves || []) {
    const a = l.startsOn > from ? l.startsOn : from
    const b = l.endsOn < to ? l.endsOn : to
    if (a > b) continue
    n += workdays(a, b) * (l.halfDay ? 0.5 : 1)
  }
  return n
}

/**
 * What a rate earns: hourly for `minutes` of checked-in time; otherwise the
 * work days from..to (not before the pay started) less the days off in them.
 * → { amount, days, off }
 */
export function earnedDetail(rate, { minutes = 0, from = null, to = null, leaves = [] } = {}) {
  if (!rate) return { amount: 0, days: 0, off: 0 }
  if (rate.basis === 'hour') return { amount: cents((rate.amount * minutes) / 60), days: 0, off: 0 }
  if (!from || !to) return { amount: 0, days: 0, off: 0 }
  const start = from < rate.startsOn ? rate.startsOn : from
  if (start > to) return { amount: 0, days: 0, off: 0 }
  const days = workdays(start, to)
  const off = Math.min(days, daysOff(leaves, start, to))
  return { amount: salaryFor(rate.basis, rate.amount, days - off), days, off }
}

export const earned = (rate, opts) => earnedDetail(rate, opts).amount

/** The days a payment made today would cover for a salaried rate. */
export function owedFrom(rate, paidThrough) {
  return paidThrough ? addDays(paidThrough, 1) : rate.startsOn
}

/**
 * What the owner owes now. Hourly: every finished shift not yet paid.
 * Otherwise: the work days since the last payment (or since the pay
 * started) through today, less time off.
 */
export function owed(rate, { unpaidMinutes = 0, paidThrough = null, today, leaves = [] }) {
  if (!rate) return 0
  if (rate.basis === 'hour') return earned(rate, { minutes: unpaidMinutes })
  return earned(rate, { from: owedFrom(rate, paidThrough), to: today, leaves })
}

/** The first and last day of this week (Mon–Sun), month or year around `today`. */
export function rangeFor(range, today) {
  if (range === 'year') return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }
  if (range === 'month') {
    const y = +today.slice(0, 4); const m = +today.slice(5, 7)
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
    return { from: `${today.slice(0, 7)}-01`, to: last }
  }
  const dow = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7 // Monday = 0
  const from = addDays(today, -dow)
  return { from, to: addDays(from, 6) }
}

/** Minutes of a shift, capped at MAX_SHIFT_HOURS; an open one counts up to now. */
export function shiftMinutes(startedAt, endedAt, now = new Date()) {
  const a = new Date(startedAt).getTime()
  const b = endedAt ? new Date(endedAt).getTime() : now.getTime()
  return Math.max(0, Math.min(MAX_SHIFT_HOURS * 60, Math.round((b - a) / 60000)))
}

/** { startedAt, endedAt, note } for a shift the owner adds or fixes, or throws. */
export function readShift(body, now = new Date()) {
  const a = new Date(String(body?.startedAt || ''))
  const b = new Date(String(body?.endedAt || ''))
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new Error('Pick when it started and ended.')
  if (b <= a) throw new Error('It has to end after it starts.')
  if (b.getTime() - a.getTime() > MAX_SHIFT_HOURS * 3600e3) throw new Error(`A shift can be at most ${MAX_SHIFT_HOURS} hours. Add two if it was longer.`)
  if (b.getTime() > now.getTime() + 60e3) throw new Error('It can’t end in the future.')
  if (now.getTime() - a.getTime() > 400 * 864e5) throw new Error('That’s more than a year ago.')
  const note = String(body?.note || '').replace(/\s+/g, ' ').trim().slice(0, 200) || null
  return { startedAt: a.toISOString(), endedAt: b.toISOString(), note }
}

export const money = (n) => Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const hoursText = (minutes) => {
  const h = Math.floor(minutes / 60); const m = minutes % 60
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}
