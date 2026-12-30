// Data retention for schools (#1842, part of #1805). Pure: no database,
// tested in tests/dataRetention.test.js; the routes are in
// server/routes/safety.js.
//
// A school may choose how long it keeps its own records about students who
// have left it or graduated: its private notes on them, its message thread
// with them and, for a graduate still on its list, the link to the school
// (their club memberships go with it). The student's own account, hours and
// documents are theirs and are never touched. Nothing is deleted on a
// schedule: the school sees the list first and presses Delete, and only
// students whose date has passed are included.
//
// NULL (the default) keeps everything, as before.

export const MIN_YEARS = 1
export const MAX_YEARS = 7

// → { years: null | 1..7 } or { error }
export function readRetentionYears(input) {
  if (input === null || input === undefined || input === '' || input === 'keep') return { years: null }
  const n = Number(input)
  if (!Number.isInteger(n) || n < MIN_YEARS || n > MAX_YEARS) {
    return { error: `Choose between ${MIN_YEARS} and ${MAX_YEARS} years, or keep everything.` }
  }
  return { years: n }
}

// The day a record about a student who left on `since` may be deleted.
export function deleteOnFor(since, years) {
  if (!since) return null
  const d = new Date(since)
  if (!Number.isFinite(d.getTime()) || !years) return null
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d
}

// candidates: [{ studentId, name, reason: 'left' | 'graduated', since, notes, chats }]
// → { items: [{ ...candidate, deleteOn, due }], due: [studentId] } sorted by deleteOn.
// A candidate with nothing to delete (no notes, no chat, not still linked)
// is left out.
export function planRetention(candidates, years, now = new Date()) {
  if (!years) return { items: [], due: [] }
  const items = []
  for (const c of candidates || []) {
    const deleteOn = deleteOnFor(c.since, years)
    if (!deleteOn) continue
    const hasSomething = (Number(c.notes) || 0) > 0 || (Number(c.chats) || 0) > 0 || c.reason === 'graduated'
    if (!hasSomething) continue
    items.push({ ...c, deleteOn, due: deleteOn.getTime() <= new Date(now).getTime() })
  }
  items.sort((a, b) => a.deleteOn - b.deleteOn || String(a.studentId).localeCompare(String(b.studentId)))
  return { items, due: items.filter((i) => i.due).map((i) => String(i.studentId)).sort() }
}
