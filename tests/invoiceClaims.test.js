import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readClaim, claimState, readRejectNote, readPaidWhen, MAX_REFERENCE } from '../server/invoiceClaims.js'

const W = { paidOn: '2026-12-08', paidTime: '14:30' }
const T = { today: '2026-12-09' }

test('one invoice with a confirmation number', () => {
  assert.deepEqual(readClaim({ invoiceIds: ['inv_1'], reference: '  ABC 123  ', ...W }, T), { ids: ['inv_1'], reference: 'ABC 123', ...W })
  assert.deepEqual(readClaim({ invoiceId: 'inv_1', reference: 'X', ...W }, T), { ids: ['inv_1'], reference: 'X', ...W })
})

test('several invoices only when the admin allowed it', () => {
  const body = { invoiceIds: ['a', 'b', 'a'], reference: 'R1', ...W }
  assert.equal(readClaim(body).status, 403)
  assert.deepEqual(readClaim(body, { payTogether: true, ...T }), { ids: ['a', 'b'], reference: 'R1', ...W })
})

test('refuses what is missing or too long', () => {
  assert.ok(readClaim({ reference: 'R' }).error)
  assert.ok(readClaim({ invoiceIds: ['a'], reference: '   ' }).error)
  assert.ok(readClaim({ invoiceIds: ['a'], reference: 'x'.repeat(MAX_REFERENCE + 1) }).error)
  assert.ok(readClaim({ invoiceIds: Array.from({ length: 13 }, (_, i) => `i${i}`), reference: 'R' }, { payTogether: true }).error)
})

test('claim state', () => {
  assert.equal(claimState({ status: 'sent' }), null)
  assert.equal(claimState({ status: 'sent', claimed_at: 't' }), 'waiting')
  assert.equal(claimState({ status: 'sent', claimed_at: 't', claim_rejected_at: 't' }), 'rejected')
  assert.equal(claimState({ status: 'paid', claimed_at: 't' }), null)
  assert.deepEqual(readRejectNote('  no match  '), { note: 'no match' })
  assert.ok(readRejectNote('x'.repeat(501)).error)
})

test('asks the day and time they paid', () => {
  assert.ok(readClaim({ invoiceIds: ['a'], reference: 'R' }, T).error)
  assert.ok(readPaidWhen({ paidOn: '2026-12-08' }, '2026-12-09').error)
  assert.ok(readPaidWhen({ paidOn: '2026-02-30', paidTime: '10:00' }, '2026-12-09').error)
  assert.ok(readPaidWhen({ paidOn: '2026-12-08', paidTime: '25:00' }, '2026-12-09').error)
  assert.ok(readPaidWhen({ paidOn: '2026-12-12', paidTime: '10:00' }, '2026-12-09').error)
  assert.ok(readPaidWhen({ paidOn: '2024-01-01', paidTime: '10:00' }, '2026-12-09').error)
  assert.deepEqual(readPaidWhen({ paidOn: '2026-12-10', paidTime: '09:05' }, '2026-12-09'), { paidOn: '2026-12-10', paidTime: '09:05' })
})
