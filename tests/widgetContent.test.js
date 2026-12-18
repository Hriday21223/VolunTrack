import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studentWidget, summaryWidget, dayLabel, SIGNED_OUT } from '../src/lib/widgetContent.js'

test('student with a goal and a streak', () => {
  const w = studentWidget({ hours: 12.54, goal: 40, streak: { current: 5, freezes: 1 } })
  assert.equal(w.value, '12.5')
  assert.equal(w.label, 'of 40 hours')
  assert.equal(w.sub, '🔥 5-week streak · 🧊1')
  assert.ok(Math.abs(w.progress - 12.54 / 40) < 1e-9)
  assert.equal(w.actionPath, '/log')
})

test('student without a goal or streak', () => {
  const w = studentWidget({ hours: 3, goal: 0, streak: { current: 0 } })
  assert.equal(w.label, 'hours')
  assert.equal(w.sub, 'Set a goal')
  assert.equal(w.progress, -1)
  assert.equal(studentWidget({ hours: 45, goal: 40, streak: null }).sub, 'Goal reached')
})

test('parent, school, organization', () => {
  assert.deepEqual(
    [summaryWidget({ kind: 'parent', children: 1, childName: 'Maya', weekHours: 6.5 }).sub, summaryWidget({ kind: 'parent', children: 2, weekHours: 1 }).sub],
    ['Maya', '2 children'],
  )
  const s = summaryWidget({ kind: 'school', toCheck: 1, weekHours: 42.5 })
  assert.equal(s.label, 'entry to check')
  assert.equal(s.actionPath, '/school/dashboard/students/review')
  assert.equal(summaryWidget({ kind: 'school', toCheck: 0, weekHours: 0 }).actionLabel, '')
  assert.equal(summaryWidget({ kind: 'org', schools: 3, weekHours: 10 }).sub, 'across 3 schools')
})

test('event host: next event or none', () => {
  const h = summaryWidget({ kind: 'host', pending: 2, next: { title: 'Park cleanup', date: '2026-12-19', taken: 8, spots: 10 } }, { today: '2026-12-17', locale: 'en' })
  assert.equal(h.value, 'Sat')
  assert.equal(h.sub, '8 of 10 spots · 2 waiting')
  assert.equal(h.progress, 0.8)
  const none = summaryWidget({ kind: 'host', pending: 0, next: null })
  assert.equal(none.sub, 'No upcoming events')
})

test('day labels', () => {
  assert.equal(dayLabel('2026-12-17', '2026-12-17', 'en'), 'Today')
  assert.equal(dayLabel('2026-12-18', '2026-12-17', 'en'), 'Tomorrow')
  assert.equal(dayLabel('2027-01-05', '2026-12-17', 'en'), 'Jan 5')
})

test('unknown answers draw nothing', () => {
  assert.equal(summaryWidget(null), null)
  assert.equal(summaryWidget({ kind: 'nope' }), null)
  assert.equal(SIGNED_OUT.signedIn, false)
})

test('watchEvents: status text, day and time for the Apple Watch (#1577)', async () => {
  const { watchEvents, timeLabel } = await import('../src/lib/widgetContent.js')
  const list = watchEvents([
    { title: 'Food bank', date: '2026-12-17', time: '18:30', status: 'approved' },
    { title: 'Park cleanup', date: '2026-12-18', time: null, status: 'pending' },
    { title: 'Toy drive', date: '2026-12-20', time: '09:00', status: 'waitlisted', place: 2 },
    { title: 'Shelter', date: '2026-12-21', status: 'cancelled' },
    { title: 'Odd', date: '2026-12-22', status: 'weird' },
  ], { today: '2026-12-17', locale: 'en-US' })
  assert.equal(list[0].when, `Today · ${timeLabel('18:30', 'en-US')}`)
  assert.equal(list[0].statusText, 'Approved')
  assert.equal(list[1].when, 'Tomorrow')
  assert.equal(list[1].statusText, 'Waiting for approval')
  assert.equal(list[2].statusText, 'Waitlist #2')
  assert.equal(list[3].status, 'cancelled')
  assert.equal(list[4].status, 'pending')
  assert.deepEqual(watchEvents(null), [])
})
