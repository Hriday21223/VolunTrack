import { test } from 'node:test'
import assert from 'node:assert/strict'
import { likePattern } from '../server/routes/adminUsers.js'
import { areaForPath } from '../server/adminPermissions.js'
import { activityLabel } from '../server/adminActivity.js'

test('likePattern treats % and _ as plain letters', () => {
  assert.equal(likePattern('ann'), '%ann%')
  assert.equal(likePattern('a_b%c'), '%a\\_b\\%c%')
  assert.equal(likePattern('a\\b'), '%a\\\\b%')
})

test('Find a user needs the Users area', () => {
  assert.equal(areaForPath('/admin/users'), 'users')
  assert.equal(areaForPath('/admin/users/usr_1/reset-password'), 'users')
})

test('account help shows up in the activity log in words', () => {
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/two-step-off'), 'Turned off someone’s two-step sign-in')
  assert.equal(activityLabel('PUT', '/api/admin/users/usr_1/email'), 'Changed someone’s email address')
  assert.equal(activityLabel('GET', '/api/admin/users/usr_1'), 'Opened someone’s account')
})

test('pausing shows up in the activity log in words', () => {
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/pause'), 'Paused someone’s account')
  assert.equal(activityLabel('POST', '/api/admin/users/usr_1/unpause'), 'Un-paused someone’s account')
})
