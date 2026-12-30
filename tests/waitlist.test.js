// Email waitlist (#1805): address check and the signed leave link.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanWaitlistEmail, waitlistToken, verifyWaitlistToken, waitlistLeavePath } from '../server/waitlist.js'

test('cleans and checks an address', () => {
  assert.equal(cleanWaitlistEmail('  Sam@Example.COM '), 'sam@example.com')
  assert.equal(cleanWaitlistEmail('nope'), null)
  assert.equal(cleanWaitlistEmail('a@b'), null)
  assert.equal(cleanWaitlistEmail('a b@c.com'), null)
  assert.equal(cleanWaitlistEmail('<x>@y.com'), null)
  assert.equal(cleanWaitlistEmail(`${'a'.repeat(250)}@b.com`), null)
  assert.equal(cleanWaitlistEmail(42), null)
})

test('the leave link is signed per row', () => {
  const t = waitlistToken('wl_1')
  assert.ok(verifyWaitlistToken('wl_1', t))
  assert.equal(verifyWaitlistToken('wl_2', t), false)
  assert.equal(verifyWaitlistToken('wl_1', t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')), false)
  assert.equal(verifyWaitlistToken('wl_1', ''), false)
  assert.equal(verifyWaitlistToken('', t), false)
  assert.equal(verifyWaitlistToken({}, t), false)
  assert.match(waitlistLeavePath('wl_1'), /^\/waitlist\?leave=wl_1&t=[A-Za-z0-9_-]+$/)
})
