// The Calendar view of My Tasks (#1796): a month grid with the Task Maker's
// events on their days. Pure (no imports), tested in tests/taskCalendar.test.js.

const pad = (n) => String(n).padStart(2, '0')

// 'YYYY-MM' for a valid month string, else the month of `today` (YYYY-MM-DD).
export function cleanMonth(month, today) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? month : String(today).slice(0, 7)
}

export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

// Weeks (Sunday first) of YYYY-MM-DD strings covering the month; days from
// the months either side are null, so the grid stays aligned.
export function monthGrid(month) {
  const [y, m] = month.split('-').map(Number)
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const cells = Array(first).fill(null)
  for (let d = 1; d <= days; d++) cells.push(`${month}-${pad(d)}`)
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

// { 'YYYY-MM-DD': [task, …] } for the tasks in that month, by time of day.
export function tasksByDay(tasks, month) {
  const out = {}
  for (const t of tasks || []) {
    const day = String(t?.date || '').slice(0, 10)
    if (day.slice(0, 7) !== month) continue
    ;(out[day] ||= []).push(t)
  }
  for (const list of Object.values(out)) list.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
  return out
}
