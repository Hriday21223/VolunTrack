import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paceCheck, schoolYearStart } from '../server/progressEvents.js'

test('the school year starts on Aug 1 before the deadline (#1386)', () => {
  assert.equal(schoolYearStart('2027-05-31'), '2026-08-01')
  assert.equal(schoolYearStart('2026-12-15'), '2026-08-01')
  assert.equal(schoolYearStart('2026-08-01'), '2026-08-01')
})

test('behind pace is a straight line from Aug 1 to the deadline, give or take 5%', () => {
  const now = new Date('2027-01-01T12:00:00Z') // 153 of 303 days to May 31
  const base = { target: 40, deadline: '2027-05-31', now }
  const half = paceCheck({ ...base, hours: 20 })
  assert.equal(half.behind, false)
  assert.equal(half.expected, 20.2)
  assert.equal(half.daysLeft, 150)
  assert.equal(paceCheck({ ...base, hours: 18.5 }).behind, false) // within 2 hours (5% of 40)
  assert.equal(paceCheck({ ...base, hours: 18 }).behind, true)
})

test('no pace without a target or deadline, once met, past due or before the start', () => {
  const now = new Date('2027-01-01T12:00:00Z')
  assert.equal(paceCheck({ hours: 1, target: 0, deadline: '2027-05-31', now }), null)
  assert.equal(paceCheck({ hours: 1, target: 40, deadline: null, now }), null)
  assert.equal(paceCheck({ hours: 40, target: 40, deadline: '2027-05-31', now }), null)
  assert.equal(paceCheck({ hours: 1, target: 40, deadline: '2026-12-01', now }), null)
  assert.equal(paceCheck({ hours: 0, target: 40, deadline: '2027-05-31', now: new Date('2026-08-01T12:00:00Z') }), null)
})
