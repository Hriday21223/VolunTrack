import test from 'node:test'
import assert from 'node:assert/strict'
import { readFilter, filterParams, matchesFilter, describeFilter, isEmptyFilter } from '../src/lib/customerFilters.js'

test('reads a filter from an object or the address, dropping junk', () => {
  assert.deepEqual(readFilter({ q: '  Lincoln ', pay: 'trial', stage: 'renewal_due', due: true, claims: '1', risk: 'nope', extra: 'x' }),
    { q: 'Lincoln', pay: 'trial', stage: 'renewal_due', due: true, claims: true })
  assert.deepEqual(readFilter(new URLSearchParams('pay=bogus&stage=none&due=month&risk=1')), { stage: 'none', due: true, risk: true })
  assert.ok(isEmptyFilter(readFilter({})))
  assert.equal(readFilter({ q: 'x'.repeat(500) }).q.length, 100)
})

test('address params', () => {
  assert.deepEqual(filterParams({ pay: 'paid', due: true, claims: true, risk: true, stage: 'lost', q: 'a' }), { pay: 'paid', stage: 'lost', due: 'month', claims: '1', risk: '1' })
})

test('matching', () => {
  const s = { name: 'Lincoln High', contact_email: 'a@lincoln.org', payment_status: 'paid', trial_ends_at: null, renewal_due: true, claims_waiting: 0, at_risk: true }
  assert.ok(matchesFilter(s, { pay: 'paid', due: true, risk: true, q: 'linc' }, null))
  assert.ok(!matchesFilter(s, { pay: 'trial' }, null))
  assert.ok(!matchesFilter({ ...s, payment_status: 'pending' }, { pay: 'paid' }, null))
  assert.ok(matchesFilter({ ...s, payment_status: 'pending' }, { pay: 'unpaid' }, null))
  assert.ok(matchesFilter(s, { stage: 'none' }, null))
  assert.ok(matchesFilter({ ...s, plan: 'club', payment_status: 'unpaid' }, { pay: 'club' }, null))
  assert.ok(!matchesFilter({ ...s, plan: 'club' }, { pay: 'unpaid' }, null))
  assert.ok(!matchesFilter(s, { stage: 'paying' }, 'trial'))
  assert.ok(!matchesFilter(s, { claims: true }, null))
})

test('description', () => {
  assert.equal(describeFilter({ pay: 'paid', stage: 'renewal_due', risk: true, q: 'linc' }, { renewal_due: 'Renewal due' }), 'Paid · Stage: Renewal due · At risk · “linc”')
  assert.equal(describeFilter({}), 'Everything')
})
