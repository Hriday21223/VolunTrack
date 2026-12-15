import test from 'node:test'
import assert from 'node:assert/strict'
import { paymentReference } from '../src/lib/paymentReference.js'

test('fills in the Account ID (#1479)', () => {
  assert.deepEqual(paymentReference('Use your Account ID as the reference', 'VT-ORG-DRBH4Q'), { value: 'VT-ORG-DRBH4Q', note: '' })
  assert.deepEqual(paymentReference('', 'VT-SCH-AB12CD'), { value: 'VT-SCH-AB12CD', note: '' })
  assert.deepEqual(paymentReference('{accountId} and the invoice number', 'VT-ORG-X1'), { value: 'VT-ORG-X1 and the invoice number', note: '' })
  assert.deepEqual(paymentReference('{ Account ID }', 'VT-ORG-X1'), { value: 'VT-ORG-X1', note: '' })
  assert.deepEqual(paymentReference('Add the invoice number too.', 'VT-ORG-X1'), { value: 'VT-ORG-X1', note: 'Add the invoice number too.' })
  assert.deepEqual(paymentReference('Please quote your account ID.', 'VT-ORG-X1'), { value: 'VT-ORG-X1', note: '' })
  assert.deepEqual(paymentReference('Use your Account ID as the reference', ''), { value: 'Use your Account ID as the reference', note: '' })
})
