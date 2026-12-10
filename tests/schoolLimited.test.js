import test from 'node:test'
import assert from 'node:assert/strict'
import { schoolLimited } from '../server/schoolActive.js'

test('view-only while a payment is pending at the bank', () => {
  assert.equal(schoolLimited({ unlocked_for_pending: 'inv_1' }), true)
  assert.equal(schoolLimited({ unlocked_for_pending: null }), false)
  // A school in an organization follows the organization.
  assert.equal(schoolLimited({ organization_id: 'o', unlocked_for_pending: 'inv_1', org_unlocked_for_pending: null }), false)
  assert.equal(schoolLimited({ organization_id: 'o', org_unlocked_for_pending: 'inv_2' }), true)
  assert.equal(schoolLimited(null), false)
})
