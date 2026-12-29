// The adviser calendar (#1797): one month of what a school's adviser has to
// keep in mind — the school's events, club assignments coming due, and the
// deadlines from its requirements and billing. Pure, so the route only reads
// rows (tests/adviserCalendar.test.js).

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

/** 'YYYY-MM' → { month, from, to } (to inclusive), or null when it isn't a month. */
export function monthRange(month) {
  const m = MONTH_RE.exec(String(month || ''))
  if (!m) return null
  const y = Number(m[1])
  if (y < 2000 || y > 2100) return null
  const mm = Number(m[2])
  const last = new Date(Date.UTC(y, mm, 0)).getUTCDate()
  return { month: `${m[1]}-${m[2]}`, from: `${m[1]}-${m[2]}-01`, to: `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}` }
}

const day = (d) => {
  if (!d) return null
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  const s = String(d).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null
}

// Same day: deadlines first, then events, then the rest; then by title.
// Each item's kind decides its label on the device (translated there); `name`
// is the school's own text (an event, assignment or term name).
export const KINDS = ['deadline', 'locked', 'term_end', 'assignment', 'event', 'term_start', 'renewal', 'trial_end', 'invoice']
const KIND_ORDER = Object.fromEntries(KINDS.map((k, i) => [k, i]))

/**
 * range:       from monthRange()
 * policy:      the school's resolved requirements policy (goals, logRules)
 * events:      [{ id, title, date, time, signups, cancelled }]
 * assignments: [{ id, title, club, due_date }]
 * billing:     { renewsOn, trialEndsAt, invoices: [{ number, due_date }] } or null (co-advisers)
 * Returns the month's items sorted by date.
 */
export function buildCalendar({ range, policy = null, events = [], assignments = [], billing = null }) {
  if (!range) return []
  const items = []
  const add = (date, item) => {
    const d = day(date)
    if (d && d >= range.from && d <= range.to) items.push({ date: d, ...item })
  }
  const goals = policy?.goals || {}
  const text = (v) => String(v || '').slice(0, 120)
  if (goals.deadline) add(goals.deadline, { kind: 'deadline', name: '', hours: goals.totalHours || null })
  for (const t of Array.isArray(goals.terms) ? goals.terms : []) {
    add(t.start, { kind: 'term_start', name: text(t.name), hours: t.hours || null })
    add(t.end, { kind: 'term_end', name: text(t.name), hours: t.hours || null })
  }
  const locked = policy?.logRules?.lockedBefore
  if (locked) add(locked, { kind: 'locked', name: '' })

  for (const e of events) {
    if (!e || e.cancelled) continue
    add(e.date, { kind: 'event', id: e.id, name: text(e.title), time: e.time || null, signups: Number(e.signups) || 0 })
  }
  for (const a of assignments) {
    if (!a) continue
    add(a.due_date, { kind: 'assignment', id: a.id, name: text(a.title), club: a.club || null })
  }
  if (billing) {
    if (billing.renewsOn) add(billing.renewsOn, { kind: 'renewal', name: '' })
    if (billing.trialEndsAt) add(billing.trialEndsAt, { kind: 'trial_end', name: '' })
    for (const inv of billing.invoices || []) add(inv.due_date, { kind: 'invoice', name: text(inv.number) })
  }
  return items.sort((a, b) => a.date.localeCompare(b.date)
    || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    || a.name.localeCompare(b.name))
}
