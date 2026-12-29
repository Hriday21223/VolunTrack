import { test } from 'node:test'
import assert from 'node:assert/strict'
import { logStatus, filterChildLogs, summarizeLogs, familyCalendar } from '../src/lib/parentReports.js'
import { cleanParentAlerts, readParentAlertsPatch, parentAlertAllowed } from '../server/parentAlertPrefs.js'

const logs = [
  { id: 'a', date: '2026-11-03', activity: 'Food bank sort', category: 'Hunger', hours: 2, verification_status: 'approved', location: 'Downtown' },
  { id: 'b', date: '2026-11-20', activity: 'Library reading', category: 'Education', hours: 1.5, verification_status: 'pending' },
  { id: 'c', date: '2026-12-02', activity: 'Park clean-up', category: 'Environment', hours: 3, verification_status: 'rejected' },
  { id: 'd', date: '2026-12-10', activity: 'Café shift', category: 'Hunger', hours: 4, verificationStatus: 'approved', notes: 'Soup kitchen' },
  { id: 'e', date: '2026-12-11', activity: 'Tutoring', category: 'Education', hours: 1 },
]

test('log status reads both spellings and treats a withdrawn sign-off as sent back', () => {
  assert.equal(logStatus(logs[0]), 'approved')
  assert.equal(logStatus(logs[3]), 'approved')
  assert.equal(logStatus(logs[4]), 'pending')
  assert.equal(logStatus({ verification_status: 'withdrawn' }), 'rejected')
  assert.equal(logStatus({ verification_status: 'none' }), 'pending')
})

test('activity list filters: dates, category, status, search (#1794)', () => {
  const ids = (o) => filterChildLogs(logs, o).map((l) => l.id)
  assert.deepEqual(ids({}), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(ids({ from: '2026-12-01' }), ['c', 'd', 'e'])
  assert.deepEqual(ids({ from: '2026-11-01', to: '2026-11-30' }), ['a', 'b'])
  assert.deepEqual(ids({ category: 'Hunger' }), ['a', 'd'])
  assert.deepEqual(ids({ status: 'pending' }), ['b', 'e'])
  assert.deepEqual(ids({ status: 'rejected' }), ['c'])
  assert.deepEqual(ids({ status: 'nonsense' }), ['a', 'b', 'c', 'd', 'e'])
  assert.deepEqual(ids({ approvedOnly: true, status: 'pending' }), ['a', 'd'])
  assert.deepEqual(ids({ q: 'cafe' }), ['d'])
  assert.deepEqual(ids({ q: 'soup' }), ['d'])
  assert.deepEqual(ids({ q: 'downtown food' }), ['a'])
  assert.deepEqual(ids({ q: 'EDUCATION' }), ['b', 'e'])
  assert.deepEqual(filterChildLogs(null, {}), [])
})

test('report totals leave sent-back hours out', () => {
  const s = summarizeLogs(logs)
  assert.equal(s.entries, 5)
  assert.equal(s.total, 8.5)
  assert.equal(s.approved, 6)
  assert.equal(s.pending, 2.5)
  assert.equal(s.rejected, 1)
  assert.deepEqual(s.byCategory, [{ category: 'Hunger', hours: 6 }, { category: 'Education', hours: 2.5 }])
  assert.deepEqual(s.byMonth, [{ month: '2026-11', hours: 3.5 }, { month: '2026-12', hours: 5 }])
  assert.equal(summarizeLogs([]).total, 0)
})

test('family calendar puts each child’s hours and events on their day', () => {
  const kids = [
    { id: 'k1', name: 'Maya', logs, tasks: { upcoming: [{ signupId: 's1', date: '2026-12-10', title: 'Toy drive' }], recent: [{ signupId: 's1', date: '2026-12-10', title: 'Toy drive' }] } },
    { id: 'k2', name: 'Leo', logs: [{ id: 'z', date: '2026-12-10', hours: 1 }], tasks: null },
  ]
  const days = familyCalendar(kids, '2026-12')
  assert.deepEqual([...days.keys()].sort(), ['2026-12-02', '2026-12-10', '2026-12-11'])
  const tenth = days.get('2026-12-10')
  assert.deepEqual(tenth.logs.map((l) => `${l.childName}:${l.id}`), ['Maya:d', 'Leo:z'])
  assert.equal(tenth.tasks.length, 1)
  assert.equal(tenth.tasks[0].childId, 'k1')
  assert.equal(familyCalendar(kids, '2026-11').get('2026-11-03').logs.length, 1)
})

test('parent alert choices: on unless turned off, only known keys stored', () => {
  assert.deepEqual(cleanParentAlerts(null), { approved: true, rejected: true, deadline: true })
  assert.deepEqual(cleanParentAlerts({ rejected: false }), { approved: true, rejected: false, deadline: true })
  assert.deepEqual(readParentAlertsPatch({ deadline: false }), { deadline: false })
  assert.equal(readParentAlertsPatch({ deadline: 'no' }), null)
  assert.equal(readParentAlertsPatch({ logged: true }), null)
  assert.equal(readParentAlertsPatch({}), null)
  assert.equal(readParentAlertsPatch([true]), null)
  assert.equal(parentAlertAllowed({ approved: false }, 'child_hours_approved'), false)
  assert.equal(parentAlertAllowed({ approved: false }, 'child_hours_rejected'), true)
  assert.equal(parentAlertAllowed({ deadline: false }, 'child_deadline'), false)
  assert.equal(parentAlertAllowed({ deadline: false }, 'parent_cheer'), true)
})
