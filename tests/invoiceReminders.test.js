import test from 'node:test'
import assert from 'node:assert/strict'
import { reminderStage, reminderSubject } from '../server/invoiceReminders.js'

test('reminder stage follows the due date', () => {
  assert.equal(reminderStage('2026-12-20', '2026-12-16'), null)
  assert.equal(reminderStage('2026-12-20', '2026-12-17'), 'before')
  assert.equal(reminderStage('2026-12-20', '2026-12-19'), 'before')
  assert.equal(reminderStage('2026-12-20', '2026-12-20'), 'due')
  assert.equal(reminderStage('2026-12-20', '2026-12-26'), 'due')
  assert.equal(reminderStage('2026-12-20', '2026-12-27'), 'after')
  assert.equal(reminderStage('2026-12-20', '2027-01-19'), 'after')
  assert.equal(reminderStage('2026-12-20', '2027-01-20'), null)
  assert.equal(reminderStage(null, '2026-12-20'), null)
})

test('reminder subjects', () => {
  assert.match(reminderSubject('before', 'VT-1'), /due in 3 days/)
  assert.match(reminderSubject('due', 'VT-1'), /due today/)
  assert.match(reminderSubject('after', 'VT-1'), /past due/)
})
