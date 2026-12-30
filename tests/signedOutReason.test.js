import test from 'node:test'
import assert from 'node:assert/strict'
import { reasonFromResponse } from '../src/lib/signedOutReason.js'

test('the sign-out reason comes from the server answer', () => {
  assert.equal(reasonFromResponse({ accountPaused: true }), 'paused')
  assert.equal(reasonFromResponse({ accountInactive: true }), 'inactive')
  assert.equal(reasonFromResponse(null), 'ended')
})
