import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstWeekSteps, allDone, isNewAccount } from '../src/lib/firstWeek.js'

test('nothing done for a brand-new account', () => {
  const s = firstWeekSteps({})
  assert.deepEqual(s.map((x) => x.id), ['goal', 'log', 'school', 'invite'])
  assert.equal(s.some((x) => x.done), false)
  assert.equal(allDone(s), false)
})

test('a school goal counts as a goal', () => {
  assert.equal(firstWeekSteps({ schoolGoalHours: 40 })[0].done, true)
  assert.equal(firstWeekSteps({ schoolGoalHours: 0 })[0].done, false)
})

test('sharing the link or a friend joining completes the invite step', () => {
  assert.equal(firstWeekSteps({ shared: true })[3].done, true)
  assert.equal(firstWeekSteps({ friendsInvited: 1 })[3].done, true)
})

test('all done', () => {
  const s = firstWeekSteps({ goals: [{}], logs: [{}], schoolId: 's1', shared: true })
  assert.equal(allDone(s), true)
})

test('no invite step for accounts that cannot invite', () => {
  const s = firstWeekSteps({ goals: [{}], logs: [{}], schoolId: 's1', canInvite: false })
  assert.equal(s.length, 3)
  assert.equal(allDone(s), true)
})

test('new account window', () => {
  const now = new Date('2026-12-13T12:00:00Z')
  assert.equal(isNewAccount('2026-12-10T00:00:00Z', now), true)
  assert.equal(isNewAccount('2026-10-01T00:00:00Z', now), false)
  assert.equal(isNewAccount(null, now), false)
  assert.equal(isNewAccount('junk', now), false)
})
