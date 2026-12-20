import { test } from 'node:test'
import assert from 'node:assert/strict'
import { optOutToken, verifyOptOut, optOutOneClickUrl, optOutPageUrl } from '../server/customerOptOut.js'

test('a signed link checks out only for its own customer', () => {
  const t = optOutToken('school', 'sch_1')
  assert.equal(verifyOptOut('school', 'sch_1', t), true)
  assert.equal(verifyOptOut('school', 'sch_2', t), false)
  assert.equal(verifyOptOut('organization', 'sch_1', t), false)
  assert.equal(verifyOptOut('school', 'sch_1', t.slice(0, -1) + (t.endsWith('A') ? 'B' : 'A')), false)
  assert.equal(verifyOptOut('user', 'sch_1', t), false)
  assert.equal(verifyOptOut('school', 'sch_1', undefined), false)
})

test('links carry the kind, id and token', () => {
  const page = new URL(optOutPageUrl('organization', 'org 1'))
  assert.equal(page.pathname, '/email-preferences')
  assert.equal(page.searchParams.get('id'), 'org 1')
  assert.equal(verifyOptOut('organization', 'org 1', page.searchParams.get('t')), true)
  assert.match(optOutOneClickUrl('school', 'x'), /\/api\/customer-emails\/unsubscribe\?k=school&id=x&t=/)
})
