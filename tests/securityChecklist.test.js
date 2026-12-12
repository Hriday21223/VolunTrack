import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropPrototypeKeys, asciiAddress } from '../server/inputSafety.js'
import { trustedSsoEmail } from '../server/ssoEmail.js'

test('request bodies lose __proto__, constructor and prototype keys', () => {
  const body = JSON.parse('{"name":"a","__proto__":{"admin":true},"nested":{"constructor":{"prototype":{"x":1}},"ok":1}}', dropPrototypeKeys)
  assert.deepEqual(Object.keys(body), ['name', 'nested'])
  assert.deepEqual(body.nested, { ok: 1 })
  assert.equal({}.admin, undefined)
})

test('only plain-ASCII email addresses are sent to', () => {
  assert.equal(asciiAddress('kate@example.com'), true)
  // Kelvin sign: lower-cases to a plain "k", so it must never be mailed.
  assert.equal(asciiAddress('Kate@example.com'), false)
  assert.equal(asciiAddress('kate@exaımple.com'), false)
  assert.equal(asciiAddress(''), false)
  assert.equal(asciiAddress(undefined), false)
})

test('Entra sign-ins trust only a verified email or the sign-in name (nOAuth)', () => {
  const entra = { oidc_issuer: 'https://login.microsoftonline.com/0a46c098-1ff5-4fd7-a3d9-8b3c56d9ecaa/v2.0' }
  // A mailbox attribute set to someone else's address is ignored.
  assert.equal(trustedSsoEmail(entra, { email: 'principal@school.edu', preferred_username: 'kid@school.edu' }), 'kid@school.edu')
  assert.equal(trustedSsoEmail(entra, { email: 'Teacher@School.edu', xms_edov: true }), 'teacher@school.edu')
  assert.equal(trustedSsoEmail(entra, { email: 'x@school.edu', preferred_username: 'not-an-email' }), '')
  const google = { oidc_issuer: 'https://accounts.google.com' }
  assert.equal(trustedSsoEmail(google, { email: 'Kid@School.edu' }), 'kid@school.edu')
})
