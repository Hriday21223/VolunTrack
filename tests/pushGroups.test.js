import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUSH_GROUPS } from '../server/pushNotify.js'
import { NOTIFICATION_KINDS } from '../server/notifications.js'

// Every bell notice also reaches the phone when the app is closed (#1686).
test('every notification kind has a push group', () => {
  const pushed = new Set(Object.values(PUSH_GROUPS).flat())
  const missing = [...NOTIFICATION_KINDS].filter((k) => !pushed.has(k))
  assert.deepEqual(missing, [])
})
