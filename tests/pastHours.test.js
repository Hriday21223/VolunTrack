import test from 'node:test'
import assert from 'node:assert/strict'
import { pastHoursMode, schoolYearStart, earliestLogDate } from '../src/lib/pastHours.js'

// #1362: one school choice for how far back hours may be dated.
test('mode follows the stored rules', () => {
  assert.equal(pastHoursMode({}), 'any')
  assert.equal(pastHoursMode({ lockedBefore: '2026-08-01' }), 'since')
  assert.equal(pastHoursMode({ maxBackdateDays: 30 }), 'within')
  assert.equal(pastHoursMode({ maxBackdateDays: 30, lockedBefore: '2026-08-01' }), 'within')
})

test('the school year starts Aug 1', () => {
  assert.equal(schoolYearStart(new Date(2026, 11, 10)), '2026-08-01')
  assert.equal(schoolYearStart(new Date(2027, 2, 1)), '2026-08-01')
  assert.equal(schoolYearStart(new Date(2026, 7, 1)), '2026-08-01')
})

test('earliest date offered on Log Hours', () => {
  const today = new Date(2026, 11, 10)
  assert.equal(earliestLogDate({}, today), '')
  assert.equal(earliestLogDate({ lockedBefore: '2026-08-01' }, today), '2026-08-01')
  assert.equal(earliestLogDate({ maxBackdateDays: 30 }, today), '2026-11-10')
  // Both set: the later one wins.
  assert.equal(earliestLogDate({ maxBackdateDays: 30, lockedBefore: '2026-12-01' }, today), '2026-12-01')
})
