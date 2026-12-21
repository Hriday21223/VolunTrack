import { test } from 'node:test'
import assert from 'node:assert/strict'
import { senderName } from '../server/email.js'

test('a school name shows as "<school> via VolunTrack"', () => {
  assert.equal(senderName('Lincoln High School'), 'Lincoln High School via VolunTrack')
  assert.equal(senderName(''), 'VolunTrack')
})

test('line breaks and quotes can never add a header', () => {
  const n = senderName('Lincoln "High"\r\nBcc: someone@example.com')
  assert.ok(!/[\r\n"]/.test(n))
})
