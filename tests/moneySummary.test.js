import test from 'node:test'
import assert from 'node:assert/strict'
import { lastMonths, addMonthsYmd, moneyByMonth, owed, expectedRenewals } from '../server/moneySummary.js'

test('months', () => {
  assert.deepEqual(lastMonths('2026-02-10', 3), ['2025-12', '2026-01', '2026-02'])
  assert.equal(lastMonths('2026-12-10').length, 12)
  assert.equal(addMonthsYmd('2026-11-30', 3), '2027-02-28')
  assert.equal(addMonthsYmd('2026-12-10', 3), '2027-03-10')
})

test('money in by month, this month and this year, less refunds', () => {
  const r = moneyByMonth(
    [{ day: '2026-12-02', amount: 100 }, { day: '2026-12-09', amount: '50.5' }, { day: '2026-03-01', amount: 200 }, { day: '2025-11-30', amount: 999 }],
    [{ day: '2026-12-05', amount: 20 }],
    '2026-12-10',
  )
  assert.equal(r.months.length, 12)
  assert.deepEqual(r.thisMonth, { received: 150.5, refunded: 20, net: 130.5, count: 2 })
  assert.deepEqual(r.thisYear, { received: 350.5, refunded: 20, net: 330.5 })
  assert.equal(r.months.find((m) => m.month === '2026-03').received, 200)
})

test('owed and overdue', () => {
  assert.deepEqual(owed([{ amount: 90, due_date: '2026-12-01' }, { amount: '10', due_date: '2026-12-20' }, { amount: 5, due_date: null }], '2026-12-10'),
    { total: 105, count: 3, overdue: 90, overdueCount: 1 })
})

test('renewals in the next 3 months, priced, not already invoiced', () => {
  const r = expectedRenewals([
    { kind: 'school', id: 'a', name: 'A', due: '2026-12-20', price_amount: '$1,200', price_period: 'yearly' },
    { kind: 'organization', id: 'b', name: 'B', due: '2027-01-05', price_amount: '90', price_period: 'monthly', per_school: true, schools: 3 },
    { kind: 'school', id: 'c', name: 'C', due: '2027-02-01', price_amount: null },
    { kind: 'school', id: 'd', name: 'D', due: '2027-03-10', price_amount: '50' },
    { kind: 'school', id: 'e', name: 'E', due: '2026-12-15', price_amount: '50', invoiced: true },
    { kind: 'school', id: 'f', name: 'F', due: '2026-12-01', price_amount: '50' },
  ], '2026-12-10')
  assert.deepEqual(r.list.map((x) => [x.id, x.amount]), [['a', 1200], ['b', 270]])
  assert.equal(r.total, 1470)
  assert.equal(r.noPrice, 1)
  assert.deepEqual(r.byMonth.map((m) => [m.month, m.amount]), [['2026-12', 1200], ['2027-01', 270], ['2027-02', 0]])
})
