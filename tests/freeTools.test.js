import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hoursPace, paceAdvice, pvsaLevel, pvsaGroup } from '../src/lib/freeTools.js'

test('weekly pace to reach a goal', () => {
  // 40 hours over 140 days (20 weeks) = 2 a week.
  const r = hoursPace({ goal: 40, done: 0, deadline: '2027-05-20', today: '2027-01-01' })
  assert.equal(r.status, 'ok')
  assert.equal(r.left, 40)
  assert.equal(r.days, 140)
  assert.equal(r.perWeek, 2)
  const half = hoursPace({ goal: 100, done: 60, deadline: '2027-05-20', today: '2027-01-01' })
  assert.equal(half.left, 40)
})

test('pace edge cases', () => {
  assert.equal(hoursPace({ goal: 20, done: 25, deadline: '2027-05-01', today: '2027-01-01' }).status, 'done')
  assert.equal(hoursPace({ goal: 20, done: 5, deadline: '2026-12-01', today: '2027-01-01' }).status, 'past')
  assert.equal(hoursPace({ goal: 20, deadline: '2027-01-01', today: '2027-01-01' }).perWeek, 140)
  assert.equal(hoursPace({ goal: '', deadline: '2027-01-01', today: '2027-01-01' }).status, 'invalid')
  assert.equal(hoursPace({ goal: 10, deadline: '2027-02-30', today: '2027-01-01' }).status, 'invalid')
  assert.equal(hoursPace({ goal: -5, deadline: '2027-05-01', today: '2027-01-01' }).status, 'invalid')
})

test('pace advice reads sensibly', () => {
  assert.match(paceAdvice(2), /One regular shift/)
  assert.match(paceAdvice(12), /more than most/)
  assert.equal(paceAdvice(0), '')
})

test('PVSA levels by age group', () => {
  assert.equal(pvsaGroup(9).id, 'kids')
  assert.equal(pvsaGroup(15).id, 'teens')
  assert.equal(pvsaGroup(16).id, 'young')
  assert.equal(pvsaGroup(40).id, 'adults')
  assert.deepEqual(
    { level: pvsaLevel(14, 80).level, next: pvsaLevel(14, 80).next, toNext: pvsaLevel(14, 80).toNext },
    { level: 'Silver', next: 'Gold', toNext: 20 },
  )
  assert.equal(pvsaLevel(17, 99).level, null)
  assert.equal(pvsaLevel(17, 99).next, 'Bronze')
  assert.equal(pvsaLevel(17, 250).level, 'Gold')
  assert.equal(pvsaLevel(17, 250).next, null)
  assert.equal(pvsaLevel(30, 260).level, 'Silver')
  assert.equal(pvsaLevel(8, 26).level, 'Bronze')
  assert.equal(pvsaLevel(4, 50).status, 'too-young')
  assert.equal(pvsaLevel('', 50).status, 'invalid')
  assert.equal(pvsaLevel(14, -1).status, 'invalid')
})

test('common goals are whole positive hours with unique ids', async () => {
  const { COMMON_GOALS } = await import('../src/lib/freeTools.js')
  assert.equal(new Set(COMMON_GOALS.map((g) => g.id)).size, COMMON_GOALS.length)
  for (const g of COMMON_GOALS) assert.ok(Number.isInteger(g.hours) && g.hours > 0 && g.label.includes(String(g.hours)))
})
