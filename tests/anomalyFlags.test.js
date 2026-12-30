import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findAnomalies, SAME_SUPERVISOR_MIN } from '../server/anomalyFlags.js'

const kinds = (flags) => flags.map((f) => f.kind).sort()

test('nothing unusual gives no flags', () => {
  assert.deepEqual(findAnomalies({ logs: [
    { id: 'a', userId: 'u1', date: '2026-12-01', activity: 'Food bank', hours: 2 },
    { id: 'b', userId: 'u1', date: '2026-12-02', activity: 'Food bank', hours: 2 },
  ] }), [])
  assert.deepEqual(findAnomalies(), [])
})

test('the same entry twice is a likely duplicate, with a stable key', () => {
  const logs = [
    { id: 'a', userId: 'u1', date: '2026-12-01', activity: 'Food Bank!', hours: 2 },
    { id: 'b', userId: 'u1', date: '2026-12-01', activity: 'food bank', hours: '2.0' },
    { id: 'c', userId: 'u2', date: '2026-12-01', activity: 'food bank', hours: 2 },
  ]
  const f = findAnomalies({ logs })
  assert.deepEqual(kinds(f), ['duplicate'])
  assert.deepEqual(f[0].logIds.sort(), ['a', 'b'])
  assert.equal(findAnomalies({ logs: [...logs].reverse() })[0].key, f[0].key)
})

test('more than 16 hours in a day is a long day', () => {
  const f = findAnomalies({ logs: [
    { id: 'a', userId: 'u1', date: '2026-12-01', activity: 'A', hours: 10 },
    { id: 'b', userId: 'u1', date: '2026-12-01', activity: 'B', hours: 8 },
  ] })
  assert.deepEqual(kinds(f), ['long_day'])
  assert.equal(f[0].detail.hours, 18)
})

test('check-ins at two events at once overlap; back to back does not', () => {
  const f = findAnomalies({ checkins: [
    { userId: 'u1', taskId: 't1', title: 'Park', in: '2026-12-01T14:00:00Z', out: '2026-12-01T16:00:00Z' },
    { userId: 'u1', taskId: 't2', title: 'Library', in: '2026-12-01T15:00:00Z', out: '2026-12-01T17:00:00Z' },
    { userId: 'u1', taskId: 't3', title: 'Shelter', in: '2026-12-01T17:00:00Z', out: '2026-12-01T18:00:00Z' },
  ] })
  assert.deepEqual(kinds(f), ['overlap'])
  assert.equal(f[0].detail.minutes, 60)
})

test('many sign-offs by one unconfirmed supervisor are flagged; a confirmed one is not', () => {
  const many = (proven) => Array.from({ length: SAME_SUPERVISOR_MIN }, (_, i) => ({ supervisorKey: 'k', supervisorName: 'Pat', logId: `l${i}`, userId: `u${i % 2}`, proven: proven && i === 0 }))
  const f = findAnomalies({ signoffs: many(false) })
  assert.deepEqual(kinds(f), ['unconfirmed_supervisor'])
  assert.equal(f[0].detail.students, 2)
  assert.deepEqual(findAnomalies({ signoffs: many(true) }), [])
  assert.deepEqual(findAnomalies({ signoffs: many(false).slice(1) }), [])
})
