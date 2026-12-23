// "Log again" (#1802): a student's last few regular activities, newest first,
// one per activity and organization. Entries from a one-off task or an
// imported transcript aren't repeats. Shared by Log Hours and the dashboard.
export function recentRepeatable(logs, limit = 3) {
  const seen = new Set()
  const out = []
  const recent = [...(logs || [])]
    .filter((l) => l && !l.taskId && !l.importedTranscriptId && String(l.activity || '').trim())
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))
  for (const l of recent) {
    const key = `${l.activity.trim().toLowerCase()}|${(l.orgName || '').trim().toLowerCase()}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(l)
    if (out.length === limit) break
  }
  return out
}

// Where one tap on the dashboard goes: Log Hours copies the entry, dated
// today, and saves it at once (or shows what's still needed).
export function logAgainLink(log, { save = true } = {}) {
  const q = new URLSearchParams({ again: String(log.id) })
  if (save) q.set('save', '1')
  return `/log?${q}`
}

// An old entry with hours but no start and end times: for a one-tap log,
// say it ended now (to the quarter hour) and started that many hours
// before. Null when that would start before midnight, so the times are asked.
export function timesEndingNow(hours, now = new Date()) {
  const minutes = Math.round(Number(hours) * 60)
  if (!(minutes > 0)) return null
  const end = Math.floor((now.getHours() * 60 + now.getMinutes()) / 15) * 15
  const start = end - minutes
  if (start < 0) return null
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return { startTime: clock(start), endTime: clock(end) }
}
