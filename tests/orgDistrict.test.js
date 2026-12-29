import test from 'node:test'
import assert from 'node:assert/strict'
import { orgPlanSummary, readOrgProfile, monthRange, rosterStatus, cleanWebsite } from '../server/orgDistrict.js'
import { orgPathLocked } from '../server/orgLock.js'

const NOW = new Date('2026-12-23T12:00:00Z')

test('a per-school price is multiplied by the schools', () => {
  const p = orgPlanSummary({ price_amount: '$90.00', price_period: 'yearly', price_per_school: true, school_count: 8, payment_status: 'paid', payment_due_date: '2027-08-01' }, NOW)
  assert.equal(p.price, 90)
  assert.equal(p.total, 720)
  assert.equal(p.perSchool, true)
  assert.equal(p.schools, 8)
  assert.equal(p.period, 'yearly')
  assert.equal(p.status, 'paid')
  assert.equal(p.renewsOn, '2027-08-01')
})

test('a flat price stays the same whatever the schools', () => {
  const p = orgPlanSummary({ price_amount: '1200', price_period: 'yearly', school_count: 3, payment_status: 'unpaid' }, NOW)
  assert.equal(p.total, 1200)
  assert.equal(p.status, 'unpaid')
})

test('no price set reads as not priced, and a running trial as trial', () => {
  const p = orgPlanSummary({ payment_status: 'paid', trial_ends_at: '2027-01-10T00:00:00Z', renewal_stopped_at: '2026-12-01' }, NOW)
  assert.equal(p.priced, false)
  assert.equal(p.total, null)
  assert.equal(p.status, 'trial')
  assert.ok(p.trialEndsAt)
  assert.equal(p.renewalStopped, true)
  assert.equal(orgPlanSummary({ payment_status: 'paid', trial_ends_at: '2026-01-01' }, NOW).status, 'paid')
})

test('the profile needs a name and an https website', () => {
  assert.ok(readOrgProfile({}).error)
  assert.ok(readOrgProfile({ name: 'X', website: 'http://x.org' }).error)
  assert.ok(readOrgProfile({ name: 'X', phone: 'call me' }).error)
  assert.ok(readOrgProfile({ name: 'X'.repeat(121) }).error)
  assert.ok(readOrgProfile({ name: 'X', about: 5 }).error)
  const { profile } = readOrgProfile({ name: ' Cypress ISD ', website: 'https://cfisd.net', phone: '(281) 897-4000', address: '', about: 'We run 90 schools.' })
  assert.deepEqual(profile, { name: 'Cypress ISD', about: 'We run 90 schools.', website: 'https://cfisd.net', phone: '(281) 897-4000', address: null })
  assert.equal(cleanWebsite('https://user:pw@x.org'), undefined)
})

test('the calendar month falls back to this month', () => {
  assert.deepEqual(monthRange('2027-02', '2026-12-23'), { month: '2027-02', from: '2027-02-01', to: '2027-02-28' })
  assert.deepEqual(monthRange('bad', '2026-12-23'), { month: '2026-12', from: '2026-12-01', to: '2026-12-31' })
  assert.equal(monthRange('2024-13', '2024-02-10').to, '2024-02-29')
})

test('roster labels put attendance before the sign-up state', () => {
  assert.equal(rosterStatus({ status: 'approved', checked_in_at: 'x', checked_out_at: 'y' }), 'checked_out')
  assert.equal(rosterStatus({ status: 'approved', checked_in_at: 'x' }), 'checked_in')
  assert.equal(rosterStatus({ status: 'approved', attendance_status: 'absent' }), 'absent')
  assert.equal(rosterStatus({ status: 'approved' }), 'approved')
  assert.equal(rosterStatus({ status: 'pending' }), 'pending')
  assert.equal(rosterStatus({ status: 'waitlisted' }), 'waitlisted')
  assert.equal(rosterStatus({ status: 'rejected' }), 'declined')
})

test('the district routes are locked for an unpaid organization, its plan is not', () => {
  for (const p of ['/api/organization/calendar', '/api/organization/roster', '/api/organization/profile']) assert.equal(orgPathLocked(p), true, p)
  assert.equal(orgPathLocked('/api/invoices/plan'), false)
})
