import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionClaims, deviceLabel } from '../server/signInAlerts.js'

const req = (headers = {}, auth = null) => ({ auth, get: (h) => headers[h.toLowerCase()] })

test('a sign-in token carries the same device key known_devices stores', () => {
  const a = sessionClaims(req({ 'x-device-id': 'abcdefghijklmnop1234' }), 'usr_1')
  const b = sessionClaims(req({ 'x-device-id': 'abcdefghijklmnop1234' }), 'usr_1')
  assert.match(a.dk, /^d:[a-f0-9]{64}$/)
  assert.equal(a.dk, b.dk)
  assert.notEqual(a.dk, sessionClaims(req({ 'x-device-id': 'abcdefghijklmnop1234' }), 'usr_2').dk)
})

test('without a device id the key comes from the browser label', () => {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36'
  assert.equal(deviceLabel(ua), 'Chrome on macOS')
  assert.match(sessionClaims(req({ 'user-agent': ua }), 'usr_1').dk, /^u:[a-f0-9]{64}$/)
})

test('a refreshed token keeps its own device, never another account’s', () => {
  assert.deepEqual(sessionClaims(req({}, { sub: 'usr_1', dk: 'd:kept' }), 'usr_1'), { dk: 'd:kept' })
  assert.notEqual(sessionClaims(req({}, { sub: 'usr_9', dk: 'd:kept' }), 'usr_1').dk, 'd:kept')
})
