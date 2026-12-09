import test from 'node:test'
import assert from 'node:assert/strict'
import { readAmount, readRate, earned, earnedDetail, owed, rangeFor, shiftMinutes, readShift, salaryFor, workdays, daysOff } from '../server/adminPay.js'

test('amounts and rates are read carefully', () => {
  assert.equal(readAmount('18.50'), 18.5)
  assert.equal(readAmount('$1,200'), 1200)
  assert.equal(readAmount('18.555'), null)
  assert.equal(readAmount('0'), null)
  assert.equal(readAmount('-5'), null)
  assert.deepEqual(readRate({ basis: 'hour', amount: '20' }, '2026-12-08'), { basis: 'hour', amount: 20, startsOn: '2026-12-08' })
  assert.throws(() => readRate({ basis: 'day', amount: '20' }, '2026-12-08'), /hourly/)
  assert.throws(() => readRate({ basis: 'week', amount: 'abc' }, '2026-12-08'), /amount/)
})

test('hourly pay comes from checked-in minutes', () => {
  const rate = { basis: 'hour', amount: 20, startsOn: '2026-12-01' }
  assert.equal(earned(rate, { minutes: 90 }), 30)
  assert.equal(owed(rate, { unpaidMinutes: 125, today: '2026-12-08' }), 41.67)
})

test('weekly, monthly and yearly pay is per work day', () => {
  assert.equal(workdays('2026-12-07', '2026-12-13'), 5) // Mon–Sun
  assert.equal(salaryFor('week', 500, 5), 500)
  assert.equal(salaryFor('year', 26000, 10), 1000)
  assert.equal(salaryFor('month', 2600, 260), 31200)
  const weekly = { basis: 'week', amount: 500, startsOn: '2026-12-03' }
  // Not before the pay started: Thu 3, Fri 4, Mon 7, Tue 8, Wed 9.
  assert.equal(earned(weekly, { from: '2026-12-01', to: '2026-12-09' }), 500)
  assert.equal(owed(weekly, { paidThrough: '2026-12-04', today: '2026-12-08' }), 200)
  assert.equal(owed(weekly, { paidThrough: '2026-12-08', today: '2026-12-08' }), 0)
})

test('time off comes off the pay; a half day is half', () => {
  const leaves = [{ startsOn: '2026-12-09', endsOn: '2026-12-09', halfDay: true }, { startsOn: '2026-12-11', endsOn: '2026-12-14' }]
  // Wed half + Fri + Mon (Sat/Sun don't count) inside Mon 7 – Sun 13: half + Fri.
  assert.equal(daysOff(leaves, '2026-12-07', '2026-12-13'), 1.5)
  const weekly = { basis: 'week', amount: 500, startsOn: '2026-01-01' }
  assert.deepEqual(earnedDetail(weekly, { from: '2026-12-07', to: '2026-12-13', leaves }), { amount: 350, days: 5, off: 1.5 })
  // Hourly pay just has no hours on a day off.
  assert.equal(owed({ basis: 'hour', amount: 20, startsOn: '2026-01-01' }, { unpaidMinutes: 60, today: '2026-12-13', leaves }), 20)
})

test('ranges and shifts', () => {
  assert.deepEqual(rangeFor('week', '2026-12-08'), { from: '2026-12-07', to: '2026-12-13' })
  assert.deepEqual(rangeFor('month', '2027-02-10'), { from: '2027-02-01', to: '2027-02-28' })
  assert.deepEqual(rangeFor('year', '2026-12-08'), { from: '2026-01-01', to: '2026-12-31' })
  assert.equal(shiftMinutes('2026-12-08T10:00:00Z', '2026-12-08T11:30:00Z'), 90)
  assert.equal(shiftMinutes('2026-12-08T00:00:00Z', '2026-12-09T00:00:00Z'), 720)
  const now = new Date('2026-12-08T20:00:00Z')
  assert.throws(() => readShift({ startedAt: '2026-12-08T12:00:00Z', endedAt: '2026-12-08T11:00:00Z' }, now), /after/)
  assert.throws(() => readShift({ startedAt: '2026-12-08T12:00:00Z', endedAt: '2026-12-08T21:00:00Z' }, now), /future/)
  assert.equal(readShift({ startedAt: '2026-12-08T12:00:00Z', endedAt: '2026-12-08T14:00:00Z', note: ' Help  desk ' }, now).note, 'Help desk')
})

test('readSavedRate checks name, basis and amount', async () => {
  const { readSavedRate } = await import('../server/adminPay.js')
  assert.deepEqual(readSavedRate({ name: '  Standard   hourly ', basis: 'hour', amount: '18.5' }), { name: 'Standard hourly', basis: 'hour', amount: 18.5 })
  assert.throws(() => readSavedRate({ name: '', basis: 'hour', amount: 18 }), /name/)
  assert.throws(() => readSavedRate({ name: 'x', basis: 'day', amount: 18 }), /hourly/)
  assert.throws(() => readSavedRate({ name: 'x', basis: 'week', amount: 'abc' }), /amount/)
})
