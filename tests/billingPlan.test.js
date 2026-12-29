import test from 'node:test'
import assert from 'node:assert/strict'
import { planSummary, usageLevel } from '../server/billingPlan.js'

test('billing plan: a free club shows its 50-student limit and how full it is', () => {
  const p = planSummary({ plan: 'club' }, 42)
  assert.equal(p.kind, 'club')
  assert.equal(p.studentLimit, 50)
  assert.equal(p.usage, 'near')
  assert.equal(p.price.free, true)
  assert.equal(p.renewsOn, null)
  assert.equal(p.upgrade, 'code')
  assert.equal(planSummary({ plan: 'club' }, 50).usage, 'full')
  assert.equal(planSummary({ plan: 'club' }, 3).usage, 'ok')
})

test('billing plan: a school plan has no student limit, shows its price and renewal date', () => {
  const p = planSummary({ plan: 'school', price_amount: ' $200 ', price_period: 'yearly', payment_due_date: '2027-08-01', renewal_stopped_at: null }, 812,
    { invoice_number: 'INV-7', amount: '200.00', due_date: '2027-08-01' })
  assert.equal(p.kind, 'school')
  assert.equal(p.studentLimit, null)
  assert.deepEqual(p.price, { free: false, amount: '$200', period: 'yearly' })
  assert.equal(p.renewsOn, '2027-08-01')
  assert.equal(p.renewalStopped, false)
  assert.deepEqual(p.nextInvoice, { number: 'INV-7', amount: '200.00', dueDate: '2027-08-01' })
})

test('billing plan: one-time prices do not renew; no price set reads as null; trial end kept', () => {
  assert.equal(planSummary({ plan: 'school', price_amount: '$500', price_period: 'one_time', payment_due_date: '2027-01-01' }, 1).renewsOn, null)
  const p = planSummary({ plan: 'school', price_amount: '', trial_ends_at: '2027-01-15', renewal_stopped_at: new Date() }, 1)
  assert.equal(p.price, null)
  assert.equal(p.trialEndsAt, '2027-01-15')
  assert.equal(p.renewalStopped, true)
})

test('billing plan: a school in an organization has nothing to pay or renew itself', () => {
  const p = planSummary({ plan: 'club', organization_id: 'org1', organization_name: 'District 9', payment_due_date: '2027-01-01' }, 70)
  assert.equal(p.kind, 'organization')
  assert.equal(p.organizationName, 'District 9')
  assert.equal(p.studentLimit, null)
  assert.equal(p.renewsOn, null)
  assert.equal(p.price, null)
})

test('billing plan: usage level edges', () => {
  assert.equal(usageLevel(39, 50), 'ok')
  assert.equal(usageLevel(40, 50), 'near')
  assert.equal(usageLevel(51, 50), 'full')
  assert.equal(usageLevel(5, null), 'ok')
  assert.equal(planSummary(null, 1), null)
})
