// The family pages' filters and sums (#1794): the dashboard's activity list,
// the parent calendar and the parent reports page all read a child's entries
// through these, so what a parent sees, prints and downloads always agree.
// Pure, tested in tests/parentReports.test.js. Read-only: nothing here edits.

export const STATUS_FILTERS = ['approved', 'pending', 'rejected']

/** A log's review state as one of approved | pending | rejected. */
export function logStatus(log) {
  const s = log?.verification_status ?? log?.verificationStatus
  if (s === 'approved') return 'approved'
  if (s === 'rejected' || s === 'withdrawn') return 'rejected'
  return 'pending'
}

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim()

/**
 * Entries that match every filter given. `q` searches the activity, category,
 * place, organization and notes; `status` is one of STATUS_FILTERS;
 * `approvedOnly` wins over `status`. Dates are YYYY-MM-DD strings.
 */
export function filterChildLogs(logs, { from = '', to = '', category = '', q = '', status = '', approvedOnly = false } = {}) {
  const words = fold(q).split(/\s+/).filter(Boolean)
  const want = approvedOnly ? 'approved' : (STATUS_FILTERS.includes(status) ? status : '')
  return (logs || []).filter((l) => {
    const date = String(l.date || '').slice(0, 10)
    if (from && date < from) return false
    if (to && date > to) return false
    if (category && (l.category || '') !== category) return false
    if (want && logStatus(l) !== want) return false
    if (words.length) {
      const hay = fold([l.activity, l.category, l.location, l.orgName ?? l.org_name, l.notes].filter(Boolean).join(' '))
      if (!words.every((w) => hay.includes(w))) return false
    }
    return true
  })
}

const hoursOf = (l) => Number(l.hours) || 0
const round = (n) => Math.round(n * 100) / 100

/**
 * Totals for a report: counted hours (rejected left out, like everywhere
 * else), approved and waiting hours, entry count, and hours by category and
 * by month (YYYY-MM, oldest first).
 */
export function summarizeLogs(logs) {
  let total = 0
  let approved = 0
  let pending = 0
  let rejected = 0
  const byCategory = new Map()
  const byMonth = new Map()
  for (const l of logs || []) {
    const st = logStatus(l)
    if (st === 'rejected') { rejected += 1; continue }
    const h = hoursOf(l)
    total += h
    if (st === 'approved') approved += h
    else pending += h
    const cat = l.category || 'Other'
    byCategory.set(cat, (byCategory.get(cat) || 0) + h)
    const month = String(l.date || '').slice(0, 7)
    if (/^\d{4}-\d{2}$/.test(month)) byMonth.set(month, (byMonth.get(month) || 0) + h)
  }
  return {
    entries: (logs || []).length,
    total: round(total),
    approved: round(approved),
    pending: round(pending),
    rejected,
    byCategory: [...byCategory.entries()].map(([category, hours]) => ({ category, hours: round(hours) })).sort((a, b) => b.hours - a.hours || a.category.localeCompare(b.category)),
    byMonth: [...byMonth.entries()].map(([month, hours]) => ({ month, hours: round(hours) })).sort((a, b) => a.month.localeCompare(b.month)),
  }
}

/**
 * One month of the parent calendar: a Map of YYYY-MM-DD → { logs, tasks },
 * each entry tagged with its child. `month` is YYYY-MM. Event sign-ups come
 * from GET /api/parent/children/:id/tasks ({ upcoming, recent }).
 */
export function familyCalendar(children, month) {
  const days = new Map()
  const slot = (date) => {
    if (!days.has(date)) days.set(date, { logs: [], tasks: [] })
    return days.get(date)
  }
  for (const child of children || []) {
    for (const l of child.logs || []) {
      const date = String(l.date || '').slice(0, 10)
      if (date.slice(0, 7) === month) slot(date).logs.push({ ...l, childId: child.id, childName: child.name })
    }
    const seen = new Set()
    for (const t of [...(child.tasks?.upcoming || []), ...(child.tasks?.recent || [])]) {
      const date = String(t.date || '').slice(0, 10)
      if (date.slice(0, 7) !== month || seen.has(t.signupId)) continue
      seen.add(t.signupId)
      slot(date).tasks.push({ ...t, childId: child.id, childName: child.name })
    }
  }
  return days
}
