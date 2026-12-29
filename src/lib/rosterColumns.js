// Which columns the school's student list shows (#1823). The student (name
// and email stacked) is always there and frozen on the left; the rest are
// picked with *Columns* and saved on this device only.

export const ROSTER_COLUMNS_KEY = 'voluntrack:roster-columns'

// Optional columns, in the order they are drawn.
export const ROSTER_COLUMNS = ['grade', 'status', 'notes', 'joined', 'username', 'signin']

// Student + three = four columns before anyone picks more.
export const DEFAULT_ROSTER_COLUMNS = ['grade', 'status', 'notes']

// Keep only known columns, once each, in the drawing order.
export function cleanColumns(list) {
  if (!Array.isArray(list)) return [...DEFAULT_ROSTER_COLUMNS]
  return ROSTER_COLUMNS.filter((c) => list.includes(c))
}

export function readRosterColumns(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(ROSTER_COLUMNS_KEY)
    if (!raw) return [...DEFAULT_ROSTER_COLUMNS]
    return cleanColumns(JSON.parse(raw))
  } catch {
    return [...DEFAULT_ROSTER_COLUMNS]
  }
}

export function saveRosterColumns(list, storage = globalThis.localStorage) {
  const clean = cleanColumns(list)
  try { storage?.setItem(ROSTER_COLUMNS_KEY, JSON.stringify(clean)) } catch { /* private mode: this visit only */ }
  return clean
}

export function toggleColumn(list, column) {
  return cleanColumns(list.includes(column) ? list.filter((c) => c !== column) : [...list, column])
}

// The search box matches name, email or username, ignoring case.
export function matchesRosterSearch(student, text) {
  const q = String(text || '').trim().toLowerCase()
  if (!q) return true
  return [student.name, student.email, student.username].some((v) => String(v || '').toLowerCase().includes(q))
}
