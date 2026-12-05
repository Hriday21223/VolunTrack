import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bodyKey, RISKY } from '../server/approvals.js'

test('owner approval: the same body in any key order matches, a changed one does not', () => {
  assert.equal(bodyKey({ a: 1, b: { c: 2, d: 3 } }), bodyKey({ b: { d: 3, c: 2 }, a: 1 }))
  assert.equal(bodyKey(undefined), bodyKey({}))
  assert.notEqual(bodyKey({ email: 'a@x.com' }), bodyKey({ email: 'b@x.com' }))
})

test('owner approval: turning maintenance off never needs it, turning it on does', () => {
  assert.equal(RISKY['maintenance.on'].when({ body: { on: false } }), false)
  assert.equal(RISKY['maintenance.on'].when({ body: { on: true } }), true)
})

test('owner approval covers the risky actions', () => {
  assert.deepEqual(Object.keys(RISKY).sort(), ['maintenance.on', 'organization.delete', 'school.delete', 'user.email', 'user.two-step-off'])
})
