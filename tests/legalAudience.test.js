import test from 'node:test'
import assert from 'node:assert/strict'
import { LEGAL_VERSION, LEGAL_VERSIONS, LEGAL_AUDIENCES, legalAudienceFor, legalVersionFor, legalChangesFor, LEGAL_CHANGES } from '../server/legal.js'

test('each kind of account has its own version', () => {
  assert.deepEqual(Object.keys(LEGAL_VERSIONS).sort(), [...LEGAL_AUDIENCES].sort())
  assert.equal(legalAudienceFor('volunteer'), 'organizer')
  assert.equal(legalAudienceFor('school_staff'), 'school')
  assert.equal(legalAudienceFor('admin'), null)
  assert.equal(legalVersionFor('admin'), LEGAL_VERSION)
  for (const v of Object.values(LEGAL_VERSIONS)) assert.ok(v <= LEGAL_VERSION)
})

test('changes per account', () => {
  assert.ok(legalChangesFor('school').some((c) => c.includes('optional features')))
  assert.ok(!legalChangesFor('student').some((c) => c.includes('refund')))
  assert.equal(legalChangesFor('admin'), LEGAL_CHANGES)
})
