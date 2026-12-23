import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parentCopyFor } from '../server/notifications.js'
import { parentDeadlineCopy } from '../server/deadlineReminders.js'
import { et } from '../server/emailStrings.js'

test('parents hear about approved and sent-back hours (#1803)', () => {
  assert.deepEqual(parentCopyFor('hours_approved', 'Maya Lee', 'en', et), { kind: 'child_hours_approved', title: 'Maya’s hours were approved' })
  assert.equal(parentCopyFor('hours_rejected', 'Maya Lee', 'es', et).title, 'Las horas de Maya fueron devueltas')
  assert.equal(parentCopyFor('hours_rejected', '', 'en', et).title, 'Your child’s hours were sent back')
  assert.equal(parentCopyFor('tip', 'Maya', 'en', et), null)
})

test('parents get the deadline reminder in their own words', () => {
  const c = parentDeadlineCopy({ remaining: 6, days: 14, schoolName: 'Demo High' }, 'Maya Lee', 'en', et)
  assert.deepEqual(c, { kind: 'child_deadline', title: 'Maya has 6 hours to go', body: 'Due in 14 day(s) for Demo High.', link: '/parent' })
})
