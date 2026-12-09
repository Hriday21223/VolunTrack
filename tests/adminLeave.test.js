import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLeave, rangeLabel, MAX_LEAVE_DAYS } from '../server/adminLeave.js'

const today = '2026-12-08'

test('readLeave accepts a normal request', () => {
  const r = readLeave({ startsOn: '2026-12-21', endsOn: '2026-12-23', reason: '  Family   trip ' }, today)
  assert.deepEqual(r, { startsOn: '2026-12-21', endsOn: '2026-12-23', reason: 'Family trip', days: 3 })
})

test('readLeave takes a half day on one day only', () => {
  assert.equal(readLeave({ startsOn: '2026-12-21', endsOn: '2026-12-21', reason: 'Dentist', halfDay: true }, today).halfDay, true)
  assert.match(readLeave({ startsOn: '2026-12-21', endsOn: '2026-12-22', reason: 'Dentist', halfDay: true }, today).error, /half day/)
})

test('readLeave allows today and a single day', () => {
  assert.equal(readLeave({ startsOn: today, endsOn: today, reason: 'Doctor' }, today).days, 1)
})

test('readLeave refuses bad dates', () => {
  assert.ok(readLeave({ startsOn: '2026-02-30', endsOn: '2026-03-01', reason: 'x' }, '2026-01-01').error)
  assert.ok(readLeave({ startsOn: 'soon', endsOn: '2026-12-10', reason: 'x' }, today).error)
  assert.match(readLeave({ startsOn: '2026-12-07', endsOn: '2026-12-10', reason: 'x' }, today).error, /past/)
  assert.match(readLeave({ startsOn: '2026-12-10', endsOn: '2026-12-09', reason: 'x' }, today).error, /before/)
})

test('readLeave caps length, lead time and reason', () => {
  assert.ok(readLeave({ startsOn: '2026-12-10', endsOn: '2027-03-10', reason: 'x' }, today).error)
  const end = new Date(Date.UTC(2026, 11, 10 + MAX_LEAVE_DAYS - 1)).toISOString().slice(0, 10)
  assert.equal(readLeave({ startsOn: '2026-12-10', endsOn: end, reason: 'x' }, today).days, MAX_LEAVE_DAYS)
  assert.match(readLeave({ startsOn: '2028-01-10', endsOn: '2028-01-11', reason: 'x' }, today).error, /year/)
  assert.match(readLeave({ startsOn: '2026-12-10', endsOn: '2026-12-11', reason: '   ' }, today).error, /reason/)
  assert.ok(readLeave({ startsOn: '2026-12-10', endsOn: '2026-12-11', reason: 'a'.repeat(301) }, today).error)
})

test('rangeLabel shows one day once', () => {
  assert.equal(rangeLabel('2026-12-21', '2026-12-21'), 'Mon, Dec 21')
  assert.equal(rangeLabel('2026-12-21', '2026-12-23'), 'Mon, Dec 21 – Wed, Dec 23')
})
