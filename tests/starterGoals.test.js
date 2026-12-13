import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STARTER_GOALS, addMonths, starterGoal } from '../src/lib/starterGoals.js'

test('starter goals have unique ids and sensible hours', () => {
  const ids = STARTER_GOALS.map((g) => g.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const g of STARTER_GOALS) assert.ok(g.hours > 0 && g.hours <= 500, g.id)
  // PVSA Bronze matches the free PVSA checker's levels.
  assert.equal(STARTER_GOALS.find((g) => g.id === 'pvsa-teen').hours, 50)
  assert.equal(STARTER_GOALS.find((g) => g.id === 'pvsa-young').hours, 100)
})

test('addMonths keeps the day, clamped to the month end', () => {
  assert.equal(addMonths('2026-12-13', 12), '2027-12-13')
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28')
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29')
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28')
  assert.equal(addMonths('nope', 1), null)
})

test('starterGoal builds the goal to save', () => {
  assert.deepEqual(starterGoal('honor', { today: '2026-12-13' }), { title: 'Honor society service hours', targetHours: 40, deadline: null })
  assert.deepEqual(starterGoal('pvsa-young', { today: '2026-12-13', title: 'Premio' }), { title: 'Premio', targetHours: 100, deadline: '2027-12-13' })
  assert.equal(starterGoal('custom'), null)
})
