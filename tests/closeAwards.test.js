import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeAwards, nextPvsa, hoursLastYear, yearBefore } from '../src/lib/closeAwards.js'

test('PVSA counts the last 12 months and names the next level', () => {
  assert.equal(yearBefore('2026-12-16'), '2025-12-17')
  const logs = [{ date: '2025-12-16', hours: 40 }, { date: '2025-12-17', hours: 30 }, { date: '2026-06-01', hours: 14 }]
  const h = hoursLastYear(logs, '2026-12-16')
  assert.equal(h, 44)
  assert.deepEqual(nextPvsa('teens', h), { kind: 'pvsa', name: 'Bronze', target: 50, hours: 44 })
  assert.equal(nextPvsa('teens', 100), null)
  assert.equal(nextPvsa('nope', 10), null)
})

test('closeAwards sorts by hours to go and leaves out what is reached', () => {
  const list = closeAwards({
    pvsa: { kind: 'pvsa', name: 'Silver', target: 75, hours: 69 },
    schoolAward: { next: { name: 'Gold Cord', hours: 100 }, toNext: 31 },
    requirement: { target: 40, remaining: 0 },
    goals: [{ id: 'g1', title: 'Summer', targetHours: 20, hours: 18 }, { id: 'g2', title: 'Done', targetHours: 5, hours: 9 }],
  })
  assert.deepEqual(list.map((i) => [i.kind, i.toGo]), [['goal', 2], ['pvsa', 6], ['school-award', 31]])
})
