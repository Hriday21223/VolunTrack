import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-at-least-32-characters-long'
const { signParentHelpToken, verifyParentHelpToken, signTempToken, verifyTempToken } = await import('../server/auth.js')

test('parent help token works only for the parent it was made for (#1370)', () => {
  const t = signParentHelpToken('usr_parent')
  assert.ok(verifyParentHelpToken(t, 'usr_parent'))
  assert.equal(verifyParentHelpToken(t, 'usr_other'), null)
  assert.equal(verifyParentHelpToken('', 'usr_parent'), null)
})

test('a sign-in temp token is not a parent help token, and the other way round', () => {
  const temp = signTempToken({ id: 'usr_parent', role: 'parent', email: 'p@test.com' }, { forAction: 'parent-help' })
  assert.equal(verifyParentHelpToken(temp, 'usr_parent'), null)
  assert.equal(verifyTempToken(signParentHelpToken('usr_parent')), null)
  assert.equal(verifyTempToken(temp).forAction, 'parent-help')
})
