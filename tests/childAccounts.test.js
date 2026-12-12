import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanUsername, usernameEmail, isChildEmail, usernameOf, loginEmailFrom, CHILD_EMAIL_DOMAIN } from '../server/childAccounts.js'

test('usernames: 3–30 lowercase letters, numbers, dots, dashes, underscores (#1372)', () => {
  assert.equal(cleanUsername('  Maya.K '), 'maya.k')
  assert.equal(cleanUsername('ab'), null)
  assert.equal(cleanUsername('has space'), null)
  assert.equal(cleanUsername('a@b'), null)
  assert.equal(cleanUsername('.dotfirst'), null)
  assert.equal(cleanUsername('x'.repeat(31)), null)
})

test('a username maps to a reserved address and back', () => {
  const email = usernameEmail('maya_k')
  assert.equal(email, `maya_k@${CHILD_EMAIL_DOMAIN}`)
  assert.ok(isChildEmail(email))
  assert.equal(usernameOf(email), 'maya_k')
  assert.equal(usernameOf('maya@gmail.com'), null)
  assert.equal(isChildEmail('maya@gmail.com'), false)
})

test('the sign-in box takes an email or a username', () => {
  assert.equal(loginEmailFrom('Maya_K'), `maya_k@${CHILD_EMAIL_DOMAIN}`)
  assert.equal(loginEmailFrom(' someone@school.edu '), 'someone@school.edu')
  assert.equal(loginEmailFrom(''), '')
})
