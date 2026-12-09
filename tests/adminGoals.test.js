import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readGoalTargets, chicagoMonth } from '../server/adminGoals.js'
import { weeklySummaryEmail } from '../server/weeklySummary.js'

test('goal targets: whole numbers, blanks and zeros skipped', () => {
  assert.deepEqual(readGoalTargets({ schools: '10', hours: 5000, signups: '', organizations: 0 }), { schools: 10, hours: 5000 })
  assert.throws(() => readGoalTargets({ schools: '2.5' }), /whole number/)
  assert.throws(() => readGoalTargets({ hours: -1 }), /whole number/)
  assert.throws(() => readGoalTargets({ hours: 2_000_000 }), /whole number/)
})

test('chicago month rolls over at Chicago midnight, not UTC', () => {
  // 03:00 UTC on Dec 1 is still Nov 30 in Chicago.
  assert.equal(chicagoMonth(new Date('2026-12-01T03:00:00Z')), '2026-11')
  assert.equal(chicagoMonth(new Date('2026-12-01T07:00:00Z')), '2026-12')
})

test('Monday summary lists the month’s goals only when set', () => {
  const base = { signups: { total: 0, byRole: [] }, hours: { hours: 0, entries: 0, people: 0 }, chats: { started: 0, still_open: 0, waiting: 0 }, errors: { groups: 0, newGroups: 0 }, unpaid: { count: 0, total: 0, overdue: 0 } }
  assert.doesNotMatch(weeklySummaryEmail(base, 'https://x.test').html, /goals/)
  const html = weeklySummaryEmail({ ...base, goals: [{ key: 'schools', label: 'New schools', target: 10, done: 4, percent: 40 }] }, 'https://x.test').html
  assert.match(html, /New schools/)
  assert.match(html, /4 of 10 \(40%\)/)
})
