import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sendOutcome, previousMonth } from '../server/monthlyProgress.js'

test('a monthly recap that could not go out is handed back for tomorrow (#1449)', () => {
  assert.equal(sendOutcome({ sent: true }), 'sent')
  // The day's email budget is used up: stop and try again tomorrow.
  assert.equal(sendOutcome({ sent: false, deferred: true, error: 'Daily email limit reached' }), 'stop')
  // An address we never email (a child's) or can't send to: don't retry.
  assert.equal(sendOutcome({ sent: false, skipped: true }), 'keep')
  // The provider failed: try again tomorrow.
  assert.equal(sendOutcome({ sent: false, error: 'boom' }), 'retry')
  assert.equal(sendOutcome(undefined), 'retry')
})

test('the recap covers the month before', () => {
  assert.equal(previousMonth(new Date('2027-01-03T15:30:00Z')), '2026-12')
  assert.equal(previousMonth(new Date('2026-12-07T15:30:00Z')), '2026-11')
})
