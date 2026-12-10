import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readClaim, claimState, readRejectNote, MAX_REFERENCE } from '../server/invoiceClaims.js'

test('one invoice with a confirmation number', () => {
  assert.deepEqual(readClaim({ invoiceIds: ['inv_1'], reference: '  ABC 123  ' }), { ids: ['inv_1'], reference: 'ABC 123' })
  assert.deepEqual(readClaim({ invoiceId: 'inv_1', reference: 'X' }), { ids: ['inv_1'], reference: 'X' })
})

test('several invoices only when the admin allowed it', () => {
  const body = { invoiceIds: ['a', 'b', 'a'], reference: 'R1' }
  assert.equal(readClaim(body).status, 403)
  assert.deepEqual(readClaim(body, { payTogether: true }), { ids: ['a', 'b'], reference: 'R1' })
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
