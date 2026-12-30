// Hours that look unusual (#1842, part of #1805). Pure: no database, tested in
// tests/anomalyFlags.test.js. The route (server/routes/safety.js) loads one
// school's recent entries and hands them here.
//
// These are flags for an adviser to look at, never decisions: nothing here
// rejects, hides or changes an entry. Each flag has a stable `key` (the same
// entries give the same key), so "Looks fine" can hide it for good.

// More than this many hours on one day, added up, is flagged.
export const LONG_DAY_HOURS = 16
// One supervisor whose email was never confirmed signing this many entries.
export const SAME_SUPERVISOR_MIN = 5
export const MAX_FLAGS = 200

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const num = (n) => Math.round((Number(n) || 0) * 100) / 100
const keyOf = (kind, ids) => `${kind}:${[...ids].map(String).sort().join(',')}`

function groupBy(items, keyFn) {
  const m = new Map()
  for (const it of items) {
    const k = keyFn(it)
    if (k == null) continue
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(it)
  }
  return m
}

// logs:     [{ id, userId, date: 'YYYY-MM-DD', activity, hours }]
// checkins: [{ userId, taskId, title, in, out }] (event check-ins with both times)
// signoffs: [{ supervisorKey, supervisorName, logId, userId, proven }]
//           one per approved supervisor sign-off; `proven` = that supervisor's
//           email was confirmed (VolunTrack emailed the link, or they typed
//           the emailed code)
// → [{ key, kind, userIds, logIds, date?, detail }]
export function findAnomalies({ logs = [], checkins = [], signoffs = [] } = {}) {
  const flags = []

  // 1. Likely duplicates: the same student, day, activity and hours twice.
  for (const group of groupBy(logs, (l) => (l.userId && l.date ? `${l.userId}|${l.date}|${norm(l.activity)}|${num(l.hours)}` : null)).values()) {
    if (group.length < 2) continue
    const ids = group.map((l) => l.id)
    flags.push({ key: keyOf('duplicate', ids), kind: 'duplicate', userIds: [group[0].userId], logIds: ids, date: group[0].date, detail: { count: group.length, hours: num(group[0].hours) } })
  }

  // 2. A very long day: all of one student's hours on one date added up.
  for (const group of groupBy(logs, (l) => (l.userId && l.date ? `${l.userId}|${l.date}` : null)).values()) {
    const total = num(group.reduce((sum, l) => sum + (Number(l.hours) || 0), 0))
    if (total <= LONG_DAY_HOURS) continue
    const ids = group.map((l) => l.id)
    flags.push({ key: keyOf('long_day', ids), kind: 'long_day', userIds: [group[0].userId], logIds: ids, date: group[0].date, detail: { hours: total } })
  }

  // 3. Overlapping check-ins: checked in at two events at the same time.
  for (const group of groupBy(checkins, (c) => c.userId || null).values()) {
    const sorted = group
      .map((c) => ({ ...c, a: new Date(c.in).getTime(), b: new Date(c.out).getTime() }))
      .filter((c) => Number.isFinite(c.a) && Number.isFinite(c.b) && c.b > c.a)
      .sort((x, y) => x.a - y.a)
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length && sorted[j].a < sorted[i].b; j += 1) {
        if (sorted[j].taskId === sorted[i].taskId) continue
        flags.push({
          key: keyOf('overlap', [sorted[i].userId, sorted[i].taskId, sorted[j].taskId]),
          kind: 'overlap',
          userIds: [sorted[i].userId],
          logIds: [],
          date: new Date(sorted[i].a).toISOString().slice(0, 10),
          detail: { events: [sorted[i].title || '', sorted[j].title || ''], minutes: Math.round((Math.min(sorted[i].b, sorted[j].b) - sorted[j].a) / 60000) },
        })
      }
    }
  }

  // 4. Many sign-offs by one supervisor whose email was never confirmed.
  for (const group of groupBy(signoffs, (s) => s.supervisorKey || null).values()) {
    if (group.some((s) => s.proven)) continue
    const ids = [...new Set(group.map((s) => s.logId).filter(Boolean))]
    if (ids.length < SAME_SUPERVISOR_MIN) continue
    const users = [...new Set(group.map((s) => s.userId).filter(Boolean))]
    flags.push({ key: keyOf('supervisor', ids), kind: 'unconfirmed_supervisor', userIds: users, logIds: ids, detail: { supervisor: group.find((s) => s.supervisorName)?.supervisorName || '', entries: ids.length, students: users.length } })
  }

  return flags.slice(0, MAX_FLAGS)
}
