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

test('the username check (#1824) uses the sign-up format, any case, and never an email', async () => {
  const { usernameToCheck } = await import('../server/childAccounts.js')
  assert.equal(usernameToCheck('Maya.K'), 'maya.k')
  assert.equal(usernameToCheck('  MAYA_k  '), 'maya_k')
  assert.equal(usernameToCheck('ab'), null)
  assert.equal(usernameToCheck('maya@gmail.com'), null)
  assert.equal(usernameToCheck('@maya'), null)
  assert.equal(usernameToCheck('has space'), null)
  assert.equal(usernameToCheck('-dashfirst'), null)
  assert.equal(usernameToCheck('x'.repeat(31)), null)
  assert.equal(usernameToCheck('x'.repeat(30)), 'x'.repeat(30))
  assert.equal(usernameToCheck(null), null)
  for (const name of ['maya.k', 'Maya.K', ' maya.k ']) assert.equal(usernameToCheck(name), cleanUsername(name))
})
