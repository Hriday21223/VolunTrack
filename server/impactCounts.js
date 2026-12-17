// "What came of it?" (#1528): an optional count on an entry, like "120 meals"
// or "8 dogs walked", that the student reports themselves. Pure, and imported
// by the app too (src/lib/impactCounts.js), so the form, the totals and
// POST|PATCH /api/logs read a count the same way.
//
// Units are stored in English (like categories) and translated where shown.
// A student can also name their own unit.

export const IMPACT_UNITS = [
  'meals served or packed',
  'people helped',
  'kids tutored or mentored',
  'animals cared for',
  'trees or plants planted',
  'bags of trash picked up',
  'items collected or donated',
  'dollars raised',
]

export const MAX_IMPACT_COUNT = 100000
export const MAX_UNIT_LENGTH = 40

// Which unit to offer first for a category.
const UNIT_FOR_CATEGORY = {
  'Community Service': 'meals served or packed',
  Environmental: 'bags of trash picked up',
  'Education & Tutoring': 'kids tutored or mentored',
  'Health & Wellness': 'people helped',
  'Animal Welfare': 'animals cared for',
  'Disaster Relief': 'people helped',
  'Sports & Coaching': 'kids tutored or mentored',
}

export function suggestedUnit(category) {
  return UNIT_FOR_CATEGORY[category] || 'people helped'
}

/** Any input → { count, unit } or null. A whole number 1–100,000 and a unit. */
export function cleanImpact(input) {
  if (!input || typeof input !== 'object') return null
  const count = Number(input.count)
  if (!Number.isFinite(count) || count < 1 || count > MAX_IMPACT_COUNT) return null
  const raw = typeof input.unit === 'string' ? input.unit.replace(/\s+/g, ' ').trim() : ''
  if (!raw) return null
  const known = IMPACT_UNITS.find((u) => u.toLowerCase() === raw.toLowerCase())
  const unit = known || raw.slice(0, MAX_UNIT_LENGTH).trim()
  // No links or addresses in a public total.
  if (/[<>]|https?:|www\.|@/i.test(unit)) return null
  return { count: Math.round(count), unit }
}

/** Totals per unit over the given logs, biggest first: [{ unit, count, entries }]. */
export function sumImpact(logs) {
  const map = new Map()
  for (const l of logs || []) {
    const c = cleanImpact(l.impact)
    if (!c) continue
    const key = c.unit.toLowerCase()
    const cur = map.get(key) || { unit: c.unit, count: 0, entries: 0 }
    cur.count += c.count
    cur.entries += 1
    map.set(key, cur)
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.unit.localeCompare(b.unit))
}
