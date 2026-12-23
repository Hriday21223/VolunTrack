import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifiedHow, verificationSummary } from '../server/routes/portfolio.js'

test('the college link says who confirmed each entry, never who (#1804)', () => {
  assert.equal(verifiedHow({ import_source_id: 'x', approver_role: 'school' }), 'transcript')
  assert.equal(verifiedHow({ approver_role: 'school_staff' }), 'school')
  assert.equal(verifiedHow({ approver_role: 'volunteer' }), 'organizer')
  assert.equal(verifiedHow({ approver_role: 'org' }), 'organization')
  assert.equal(verifiedHow({ supervisor_signed_in_person: true }), 'supervisor_in_person')
  assert.equal(verifiedHow({ supervisor_link_approved: true }), 'supervisor_email')
  assert.equal(verifiedHow({}), 'approved')
  assert.deepEqual(verificationSummary([
    { approver_role: 'school', hours: 2 }, { supervisor_link_approved: true, hours: 1.5 }, { approver_role: 'school', hours: 1 },
  ]), [{ how: 'school', entries: 2, hours: 3 }, { how: 'supervisor_email', entries: 1, hours: 1.5 }])
})
