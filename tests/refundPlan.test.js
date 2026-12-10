import test from 'node:test'
import assert from 'node:assert/strict'
import { refundPlan, readCancelOn, lineText } from '../server/refundPlan.js'

const paid = (o) => ({ charges: null, period_start: null, period_end: null, ...o })

test('prorates the period in progress and returns paid-ahead periods in full', () => {
  const { lines, total } = refundPlan([
    paid({ id: 'a', invoice_number: 'INV-1', amount: 1200, billing_period: 'yearly', paid_at: '2026-01-01T18:00:00Z' }),
    paid({ id: 'b', invoice_number: 'INV-2', amount: 100, billing_period: 'monthly', period_start: '2026-10-01', period_end: '2026-10-31' }),
    paid({ id: 'c', invoice_number: 'INV-3', amount: 50, billing_period: 'one_time', paid_at: '2026-01-01' }),
    paid({ id: 'd', invoice_number: 'INV-4', amount: 1200, billing_period: 'yearly', paid_at: '2024-01-05T18:00:00Z' }),
  ], '2026-08-20')
  assert.deepEqual(lines.map((l) => [l.invoiceNumber, l.refund, l.notStarted]), [['INV-1', 400, false], ['INV-2', 100, true]])
  assert.equal(total, 500)
  assert.equal(lineText(lines[0]), 'INV-1: $1200.00 ÷ 12 months × 4 months not used = $400.00')
  assert.match(lineText(lines[1]), /not started yet, \$100\.00 back in full/)
})

test('the sign-up fee stays out', () => {
  const { total } = refundPlan([paid({ id: 'a', invoice_number: 'INV-1', amount: 1250, billing_period: 'yearly', period_start: '2026-01-01', charges: { fees: [{ amount: 50 }] } })], '2026-06-15')
  assert.equal(total, 600)
})

test('cancel date', () => {
  assert.equal(readCancelOn('2026-12-10', '2026-12-10'), '2026-12-10')
  assert.equal(readCancelOn('2026-02-30', '2026-12-10'), null)
  assert.equal(readCancelOn('2029-01-01', '2026-12-10'), null)
  assert.equal(readCancelOn('nope', '2026-12-10'), null)
})
