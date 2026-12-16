import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LADDERS, tierValue, ladderTiers, parseLadderId } from '../src/lib/badgeLadders.js'

const hours = LADDERS.find((l) => l.prefix === 'hours')

test('ladders keep going past their hand-picked steps', () => {
  assert.equal(tierValue(hours, 0), 150)
  assert.equal(tierValue(hours, 7), 1000)
  assert.equal(tierValue(hours, 8), 1250)
  assert.equal(tierValue(hours, 20), 4250)
})

test('reached tiers and the next one', () => {
  assert.deepEqual(ladderTiers(hours, 99), { reached: [], next: 150, index: 0 })
  const t = ladderTiers(hours, 1300)
  assert.deepEqual(t.reached.slice(-2), [1000, 1250])
  assert.equal(t.next, 1500)
  assert.ok(ladderTiers(hours, 1e12).reached.length <= 2000)
})

test('ids map back to their ladder, and fixed badges do not', () => {
  assert.equal(parseLadderId('hours-500').value, 500)
  assert.equal(parseLadderId('hours-1500').index, 9)
  assert.equal(parseLadderId('hours-510'), null)
  assert.equal(parseLadderId('invite-10').ladder.inviteOnly, true)
  assert.equal(parseLadderId('invite-5'), null)
  assert.equal(parseLadderId('ten-hours'), null)
})
