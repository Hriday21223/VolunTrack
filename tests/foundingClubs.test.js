import { test } from 'node:test'
import assert from 'node:assert/strict'
import { foundingLabel, FOUNDING_CLUB_LIMIT, FOUNDING_ELIGIBLE_SQL, publicLogo, publicColor } from '../server/foundingClubs.js'

test('label only for numbers 1–50', () => {
  assert.equal(FOUNDING_CLUB_LIMIT, 50)
  assert.equal(foundingLabel(7), 'Founding club #7')
  assert.equal(foundingLabel(0), null)
  assert.equal(foundingLabel(51), null)
  assert.equal(foundingLabel(null), null)
})

test('organization schools and test fixtures never count', () => {
  assert.match(FOUNDING_ELIGIBLE_SQL, /organization_id IS NULL/)
  assert.match(FOUNDING_ELIGIBLE_SQL, /@test\.com/)
  assert.match(FOUNDING_ELIGIBLE_SQL, /NOT founding_excluded/)
})

test('only safe logos and colours reach the public page', () => {
  assert.equal(publicLogo('https://school.example/logo.png'), 'https://school.example/logo.png')
  assert.equal(publicLogo('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA')
  assert.equal(publicLogo('http://insecure.example/logo.png'), null)
  assert.equal(publicLogo('javascript:alert(1)'), null)
  assert.equal(publicLogo('data:image/svg+xml;base64,AAAA'), null)
  assert.equal(publicColor('#3f8344'), '#3f8344')
  assert.equal(publicColor('red; background:url(x)'), null)
})
