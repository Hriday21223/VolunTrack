import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refundQuote, monthsInPeriod, keptFees } from '../src/lib/refundCalc.js'

test('yearly plan: paid ÷ 12 × months not used, month in progress counts as used', () => {
  // Started Jan 1, cancel Aug 20: Jan–Aug used (8), Sep–Dec back (4).
  const q = refundQuote({ paid: 1200, billingPeriod: 'yearly', periodStart: '2026-01-01', cancelOn: '2026-08-20' })
  assert.equal(q.ok, true)
  assert.equal(q.months, 12)
  assert.equal(q.used, 8)
  assert.equal(q.unused, 4)
  assert.equal(q.refund, 400)
})

test('mid-month start counts months from its own day', () => {
  const q = refundQuote({ paid: 1200, billingPeriod: 'yearly', periodStart: '2026-01-15', cancelOn: '2026-03-14' })
  assert.equal(q.used, 2)
  assert.equal(q.refund, 1000)
  assert.equal(refundQuote({ paid: 1200, billingPeriod: 'yearly', periodStart: '2026-01-15', cancelOn: '2026-03-15' }).used, 3)
})

test('a period that has not started comes back in full', () => {
  const q = refundQuote({ paid: 90, billingPeriod: 'monthly', periodStart: '2027-02-01', periodEnd: '2027-02-28', cancelOn: '2027-01-10' })
  assert.equal(q.notStarted, true)
  assert.equal(q.refund, 90)
})

test('monthly plan already started: nothing back', () => {
  const q = refundQuote({ paid: 90, billingPeriod: 'monthly', periodStart: '2027-02-01', periodEnd: '2027-02-28', cancelOn: '2027-02-02' })
  assert.equal(q.refund, 0)
})

test('period dates set the number of months', () => {
  assert.equal(monthsInPeriod({ billingPeriod: 'yearly', periodStart: '2026-03-01', periodEnd: '2027-02-28' }), 12)
  assert.equal(monthsInPeriod({ billingPeriod: 'monthly', periodStart: '2026-03-10', periodEnd: '2026-04-09' }), 1)
  assert.equal(monthsInPeriod({ billingPeriod: 'yearly' }), 12)
  assert.equal(monthsInPeriod({ billingPeriod: 'one_time' }), null)
})

test('fee lines and their tax are kept', () => {
  assert.equal(keptFees({ fees: [{ label: 'Set-up', amount: 100 }], taxPercent: 10 }), 110)
  const q = refundQuote({ paid: 1310, billingPeriod: 'yearly', periodStart: '2026-01-01', cancelOn: '2026-06-30', charges: { fees: [{ amount: 100 }], taxPercent: 10 } })
  assert.equal(q.base, 1200)
  assert.equal(q.refund, 600)
})

test('refuses what it cannot work out', () => {
  assert.equal(refundQuote({ paid: 0, billingPeriod: 'yearly', periodStart: '2026-01-01', cancelOn: '2026-02-01' }).ok, false)
  assert.equal(refundQuote({ paid: 50, billingPeriod: 'one_time', periodStart: '2026-01-01', cancelOn: '2026-02-01' }).ok, false)
  assert.equal(refundQuote({ paid: 50, billingPeriod: 'yearly', periodStart: '', cancelOn: '2026-02-01' }).ok, false)
})
