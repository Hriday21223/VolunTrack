import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanMaintenance, maintenanceGuard, MAX_MESSAGE } from '../server/maintenance.js'

test('maintenance switch: only a real true turns it on, message trimmed and capped', () => {
  assert.deepEqual(cleanMaintenance({ on: 'yes', message: '  hi\n there ' }), { on: false, message: 'hi there' })
  assert.equal(cleanMaintenance({ on: true, message: 'x'.repeat(500) }).message.length, MAX_MESSAGE)
})

test('maintenance switch off: every request goes through', () => {
  let passed = false
  maintenanceGuard({ method: 'POST', originalUrl: '/api/logs', auth: null }, {}, () => { passed = true })
  assert.equal(passed, true)
})
