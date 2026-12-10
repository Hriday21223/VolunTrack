// Filters for the admin Schools / Organizations lists and the team's saved
// filters (#1339). Pure, shared by the page and the server (which checks a
// filter before saving it). A filter lives in the address so links and Back
// keep it: ?pay=paid|unpaid|trial&stage=<stage>&due=month&claims=1&risk=1.

export const PAY_OPTIONS = { paid: 'Paid', trial: 'On a free trial', unpaid: 'Not paid', club: 'Free club' }
export const STAGE_IDS = ['interested', 'trial', 'paying', 'renewal_due', 'lost', 'none']
export const MAX_FILTER_NAME = 60
export const MAX_SAVED_FILTERS = 50
export const MAX_SEARCH = 100

/** Any object (a saved filter, the address's params) → a clean filter. */
export function readFilter(raw) {
  const get = (k) => (raw && typeof raw.get === 'function' ? raw.get(k) : raw?.[k])
  const f = {}
  const q = String(get('q') ?? '').trim().slice(0, MAX_SEARCH)
  if (q) f.q = q
  const pay = String(get('pay') ?? '')
  if (PAY_OPTIONS[pay]) f.pay = pay
  const stage = String(get('stage') ?? '')
  if (STAGE_IDS.includes(stage)) f.stage = stage
  const yes = (v) => v === true || v === '1' || v === 'true' || v === 'month'
  if (yes(get('due'))) f.due = true
  if (yes(get('claims'))) f.claims = true
  if (yes(get('risk'))) f.risk = true
  return f
}

export const isEmptyFilter = (f) => Object.keys(f || {}).length === 0

/** The address params for a filter (the search box isn't in the address). */
export function filterParams(f) {
  const p = {}
  if (f.pay) p.pay = f.pay
  if (f.stage) p.stage = f.stage
  if (f.due) p.due = 'month'
  if (f.claims) p.claims = '1'
  if (f.risk) p.risk = '1'
  return p
}

/** Does a school / organization row pass? `stage` is its CRM stage or null. */
export function matchesFilter(entity, f, stage) {
  if (f.due && !entity.renewal_due) return false
  if (f.claims && !(entity.claims_waiting > 0)) return false
  if (f.risk && !entity.at_risk) return false
  if (f.pay) {
    const status = entity.plan === 'club' ? 'club' : entity.payment_status === 'paid' ? (entity.trial_ends_at ? 'trial' : 'paid') : 'unpaid'
    if (status !== f.pay) return false
  }
  if (f.stage && (stage || 'none') !== f.stage) return false
  if (f.q) {
    const q = f.q.toLowerCase()
    if (![entity.name, entity.contact_email, entity.account_code, entity.pin].some((x) => String(x || '').toLowerCase().includes(q))) return false
  }
  return true
}

/** Short words for a filter: "Paid · Stage: Renewal due · “lincoln”". */
export function describeFilter(f, stageLabels = {}) {
  const parts = []
  if (f.pay) parts.push(PAY_OPTIONS[f.pay])
  if (f.stage) parts.push(`Stage: ${f.stage === 'none' ? 'not set' : stageLabels[f.stage] || f.stage}`)
  if (f.due) parts.push('Due this month')
  if (f.claims) parts.push('Says paid')
  if (f.risk) parts.push('At risk')
  if (f.q) parts.push(`“${f.q}”`)
  return parts.join(' · ') || 'Everything'
}
