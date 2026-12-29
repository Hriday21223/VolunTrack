// District tools for organizations (#1799): the plan summary on the Billing
// tab, the organization's own profile, the month the district calendar shows
// and what a sign-up on the cross-school roster is labelled. Pure, so
// tests/orgDistrict.test.js covers it without a database.

import { priceNumber } from './payAhead.js'
import validator from 'validator'

export const PROFILE_LIMITS = { name: 120, about: 1000, phone: 40, address: 300, website: 200 }

// https only, a real host name, no user:password@ part (the same rule as the
// organizer profile's website). null = none, undefined = not acceptable.
export function cleanWebsite(raw) {
  if (raw == null) return null
  if (typeof raw !== 'string') return undefined
  const v = raw.trim()
  if (!v) return null
  if (v.length > PROFILE_LIMITS.website || !/^https:\/\//i.test(v)) return undefined
  if (!validator.isURL(v, { protocols: ['https'], require_protocol: true, require_tld: true, disallow_auth: true, allow_underscores: false })) return undefined
  return v
}

const round2 = (n) => Math.round(n * 100) / 100
const day = (v) => {
  if (!v) return null
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10)
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v))
  return m ? m[1] : null
}

// What the organization pays, from its row: the price (each school's price
// when it's per school), how many schools, the total per period, and where
// the plan stands. `now` is a Date, for the trial check.
export function orgPlanSummary(row = {}, now = new Date()) {
  const price = priceNumber(row.price_amount)
  const perSchool = Boolean(row.price_per_school)
  const schools = Math.max(0, Number(row.school_count) || 0)
  const period = ['monthly', 'yearly'].includes(row.price_period) ? row.price_period : null
  const trialEnds = row.trial_ends_at ? new Date(row.trial_ends_at) : null
  const onTrial = row.payment_status === 'paid' && trialEnds && !Number.isNaN(trialEnds.getTime()) && trialEnds > now
  const status = onTrial ? 'trial' : row.payment_status === 'paid' ? 'paid' : 'unpaid'
  return {
    priced: price != null,
    price,
    perSchool,
    schools,
    total: price == null ? null : round2(perSchool ? price * schools : price),
    period,
    status,
    trialEndsAt: onTrial ? trialEnds.toISOString() : null,
    renewsOn: day(row.payment_due_date),
    renewalStopped: Boolean(row.renewal_stopped_at),
  }
}

// The profile form: name (required), about, an https website, phone and
// address. Returns { profile } with the cleaned values, or { error }.
export function readOrgProfile(body = {}) {
  const text = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : null)
  const name = text(body.name)
  const about = text(body.about)
  const phone = text(body.phone)
  const address = text(body.address)
  if ([name, about, phone, address].some((v) => v === null)) return { error: 'Each field must be text.' }
  if (!name) return { error: 'Enter your organization’s name.' }
  if (name.length > PROFILE_LIMITS.name) return { error: `The name can be up to ${PROFILE_LIMITS.name} characters.` }
  if (about.length > PROFILE_LIMITS.about) return { error: `About can be up to ${PROFILE_LIMITS.about} characters.` }
  if (phone.length > PROFILE_LIMITS.phone || (phone && !/^[0-9+().\-\s x]+$/i.test(phone))) return { error: 'Enter a phone number with digits only.' }
  if (address.length > PROFILE_LIMITS.address) return { error: `The address can be up to ${PROFILE_LIMITS.address} characters.` }
  const website = cleanWebsite(body.website ?? null)
  if (website === undefined) return { error: 'The website must start with https://' }
  return { profile: { name, about: about || null, website, phone: phone || null, address: address || null } }
}

// ?month=YYYY-MM → the first and last day of that month; anything else is
// the month `today` (YYYY-MM-DD) is in.
export function monthRange(month, today) {
  const ok = (y, mo) => mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100
  const parse = (s, re) => { const r = re.exec(String(s || '')); return r && ok(Number(r[1]), Number(r[2])) ? [Number(r[1]), Number(r[2])] : null }
  const d = new Date()
  const [y, mo] = parse(month, /^(\d{4})-(\d{2})$/) || parse(today, /^(\d{4})-(\d{2})/) || [d.getUTCFullYear(), d.getUTCMonth() + 1]
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  const mm = String(mo).padStart(2, '0')
  return { month: `${y}-${mm}`, from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, '0')}` }
}

// One label per sign-up on the roster, most telling first: checked out,
// checked in, marked absent/excused, then the sign-up's own state.
export function rosterStatus(r = {}) {
  if (r.checked_out_at) return 'checked_out'
  if (r.checked_in_at || r.attendance_status === 'present') return 'checked_in'
  if (r.attendance_status === 'absent') return 'absent'
  if (r.attendance_status === 'excused') return 'excused'
  if (r.status === 'approved') return 'approved'
  if (r.status === 'waitlisted') return 'waitlisted'
  if (r.status === 'rejected') return 'declined'
  return 'pending'
}
