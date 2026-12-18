import { test } from 'node:test'
import assert from 'node:assert/strict'
import { weekStreak, FREEZE_EVERY, MAX_FREEZES } from '../src/lib/streak.js'

// Thursday Dec 17, 2026. Weeks start on Mondays: this week = Dec 14.
const today = new Date(2026, 11, 17)
// One log on the Wednesday of the week `back` weeks ago (0 = this week).
const wk = (back, extra = {}) => {
  const d = new Date(2026, 11, 16 - back * 7)
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return { date, hours: 1, ...extra }
}
const weeksBack = (list) => list.map((b) => wk(b))

test('no logs: nothing', () => {
  const s = weekStreak([], today)
  assert.equal(s.current, 0)
  assert.equal(s.freezes, 0)
  assert.equal(s.nextFreezeIn, FREEZE_EVERY)
})

test('a plain run counts weeks and this week keeps it at risk', () => {
  const s = weekStreak(weeksBack([1, 2, 3]), today)
  assert.equal(s.current, 3)
  assert.equal(s.atRisk, true)
  assert.equal(s.freezes, 0)
  assert.equal(s.nextFreezeIn, 1)
})

test('four weeks in a row earn a freeze', () => {
  const s = weekStreak(weeksBack([0, 1, 2, 3]), today)
  assert.equal(s.current, 4)
  assert.equal(s.freezes, 1)
  assert.equal(s.nextFreezeIn, FREEZE_EVERY)
})

test('a freeze covers one empty week and the streak carries on', () => {
  // Weeks 6..3 logged (earns a freeze), week 2 empty, weeks 1 and 0 logged.
  const s = weekStreak(weeksBack([0, 1, 3, 4, 5, 6]), today)
  assert.equal(s.current, 6)
  assert.equal(s.freezes, 0)
  assert.equal(s.atRisk, false)
})

test('without a freeze, an empty week ends the streak (as before)', () => {
  const s = weekStreak(weeksBack([0, 1, 3, 4]), today)
  assert.equal(s.current, 2)
  assert.equal(s.best, 2)
})

test('two empty weeks in a row end it even with freezes saved', () => {
  const s = weekStreak(weeksBack([0, 3, 4, 5, 6, 7, 8, 9, 10]), today)
  assert.equal(s.current, 1)
  assert.equal(s.best, 8)
})

test('a freeze over last week shows as frozen, with this week at risk', () => {
  const s = weekStreak(weeksBack([2, 3, 4, 5]), today)
  assert.equal(s.current, 4)
  assert.equal(s.frozenLastWeek, true)
  assert.equal(s.atRisk, true)
  assert.equal(s.freezes, 0)
})

test('freezes are capped', () => {
  const s = weekStreak(weeksBack(Array.from({ length: 20 }, (_, i) => i)), today)
  assert.equal(s.current, 20)
  assert.equal(s.freezes, MAX_FREEZES)
  assert.equal(s.nextFreezeIn, 0)
})

test('rejected and future hours still do not count', () => {
  const logs = [wk(1, { verificationStatus: 'rejected' }), wk(-1)]
  assert.equal(weekStreak(logs, today).current, 0)
})
