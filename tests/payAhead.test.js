import test from 'node:test'
import assert from 'node:assert/strict'
import { addMonths, addDays, priceNumber, payAheadPlan, readPayAheadDiscount, MAX_OPEN_AHEAD } from '../server/payAhead.js'

test('dates: months keep their day where they can', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28')
  assert.equal(addMonths('2027-01-31', 2), '2027-03-31')
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15')
  assert.equal(addMonths('2027-01-01', 12), '2028-01-01')
  assert.equal(addDays('2027-03-01', -1), '2027-02-28')
  assert.equal(priceNumber('$1,200.50'), 1200.5)
  assert.equal(priceNumber(''), null)
})

test('plan: one invoice per period, starting after what is covered', () => {
  const p = payAheadPlan({ price: '$100', period: 'monthly', coveredThrough: '2026-12-31', today: '2026-12-09', count: 3 })
  assert.equal(p.periods.length, 3)
  assert.deepEqual(p.periods.map((x) => [x.start, x.end, x.amount]), [
    ['2027-01-01', '2027-01-31', 100],
    ['2027-02-01', '2027-02-28', 100],
    ['2027-03-01', '2027-03-31', 100],
  ])
  assert.match(p.periods[0].description, /^Pay ahead: Jan 1, 2027 – Jan 31, 2027$/)
})

test('plan: next payment date, else today; yearly; per school', () => {
  const due = payAheadPlan({ price: '500', period: 'yearly', dueDate: '2027-08-01', today: '2026-12-09', count: 2 })
  assert.deepEqual(due.periods.map((x) => [x.start, x.end]), [['2027-08-01', '2028-07-31'], ['2028-08-01', '2029-07-31']])
  const now = payAheadPlan({ price: '500', period: 'yearly', dueDate: '2026-01-01', today: '2026-12-09', count: 1 })
  assert.equal(now.periods[0].start, '2026-12-09')
  const org = payAheadPlan({ price: '90', period: 'monthly', perSchool: true, schoolCount: 8, today: '2026-12-09', count: 1 })
  assert.equal(org.periods[0].amount, 720)
  assert.match(org.periods[0].description, /8 schools × \$90\.00/)
})

test('plan: refuses what it should', () => {
  assert.ok(payAheadPlan({ price: '', period: 'monthly', today: '2026-12-09', count: 1 }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'one_time', today: '2026-12-09', count: 1 }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'monthly', perSchool: true, schoolCount: 0, today: '2026-12-09', count: 1 }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'yearly', today: '2026-12-09', count: 4 }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'monthly', today: '2026-12-09', count: 2, openAhead: MAX_OPEN_AHEAD - 1 }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'monthly', today: '2026-12-09', count: 1, openAhead: MAX_OPEN_AHEAD }).error)
  assert.ok(payAheadPlan({ price: '10', period: 'monthly', today: '2026-12-09', count: 0 }).error)
})

test('discount: only from the minimum, on each invoice separately', () => {
  const discount = { percent: 5, minPeriods: 3 }
  const two = payAheadPlan({ price: '200', period: 'monthly', today: '2026-12-09', count: 2, discount })
  assert.equal(two.periods[0].amount, 200)
  assert.equal(two.periods[0].discountLabel, null)
  const three = payAheadPlan({ price: '200', period: 'monthly', today: '2026-12-09', count: 3, discount })
  assert.ok(three.periods.every((x) => x.amount === 190 && x.listPrice === 200 && x.percent === 5))
  assert.match(three.periods[0].discountLabel, /paying ahead — 5% off/)
  assert.deepEqual(readPayAheadDiscount({ percent: 5, minPeriods: 3 }), { percent: 5, minPeriods: 3, appliesTo: 'each', oncePerCustomer: false })
  assert.ok(readPayAheadDiscount({ percent: 60 }).error)
  assert.ok(readPayAheadDiscount({ percent: 5, minPeriods: 0 }).error)
  assert.ok(readPayAheadDiscount({ percent: 1.234 }).error)
})

test('discount on the last invoice only, and once per customer (#1477)', () => {
  const discount = { percent: 20, minPeriods: 3, appliesTo: 'last', oncePerCustomer: true }
  const p = payAheadPlan({ price: '100', period: 'monthly', today: '2026-12-09', count: 3, discount })
  assert.deepEqual(p.periods.map((x) => x.amount), [100, 100, 80])
  assert.deepEqual(p.periods.map((x) => x.percent), [0, 0, 20])
  assert.equal(p.periods[0].discountLabel, null)
  assert.match(p.periods[2].discountLabel, /20% off/)
  const again = payAheadPlan({ price: '100', period: 'monthly', today: '2026-12-09', count: 3, discount, discountUsed: true })
  assert.ok(again.periods.every((x) => x.amount === 100 && x.percent === 0))
  // Without once-per-customer, an earlier order doesn't matter.
  const repeat = payAheadPlan({ price: '100', period: 'monthly', today: '2026-12-09', count: 3, discount: { ...discount, oncePerCustomer: false }, discountUsed: true })
  assert.equal(repeat.periods[2].amount, 80)
  assert.equal(readPayAheadDiscount({ percent: 5, appliesTo: 'last', oncePerCustomer: true }).appliesTo, 'last')
  assert.ok(readPayAheadDiscount({ percent: 5, appliesTo: 'first' }).error)
})
