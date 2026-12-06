// Quick check-in without an account (#1199): the pure parts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readQuickWalkIn, quickHours, quickPinHash } from '../server/quickWalkIns.js'

test('a quick walk-in needs a name, a valid email and 13 or older', () => {
  assert.deepEqual(readQuickWalkIn({ name: '  Maya   Lopez ', email: ' Maya@Example.com ', over13: true }), { name: 'Maya Lopez', email: 'maya@example.com' })
  assert.equal(readQuickWalkIn({ name: 'M', email: 'm@example.com', over13: true }).error, 'Enter your name.')
  assert.equal(readQuickWalkIn({ name: 'Maya', email: 'nope', over13: true }).error, 'Enter a valid email address.')
  const kid = readQuickWalkIn({ name: 'Maya', email: 'm@example.com' })
  assert.equal(kid.under13, true, 'no "13 or older" tick means no check-in without an account')
  assert.equal(readQuickWalkIn({ name: 'Maya', email: 'm@example.com', over13: 'true' }).under13, true, 'only a real true counts')
})

test('quick walk-in hours are quarter hours, at least one quarter, at most a day', () => {
  const at = (m) => new Date(Date.UTC(2026, 11, 5, 9, m)).toISOString()
  assert.equal(quickHours(at(0), at(95)), 1.5)
  assert.equal(quickHours(at(0), at(3)), 0.25)
  assert.equal(quickHours(at(0), new Date(Date.UTC(2026, 11, 7)).toISOString()), 24)
})

test('the PIN hash is tied to the sign-up', () => {
  assert.notEqual(quickPinHash('esu_a', '123456'), quickPinHash('esu_b', '123456'))
  assert.equal(quickPinHash('esu_a', '123456'), quickPinHash('esu_a', '123456'))
})
