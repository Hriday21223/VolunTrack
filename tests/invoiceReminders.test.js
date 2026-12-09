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

test('bulk email requests are read carefully', async () => {
  const { readBulkEmail, bulkRecipients, fillName } = await import('../server/invoiceReminders.js')
  const ok = readBulkEmail({ subject: ' Hello  {name} ', message: 'Hi', targets: ['school:a', 'school:a', 'organization:b', 'user:c', 'school:'] })
  assert.equal(ok.subject, 'Hello {name}')
  assert.deepEqual(ok.targets, [{ kind: 'school', id: 'a' }, { kind: 'organization', id: 'b' }])
  assert.match(readBulkEmail({ subject: '', message: 'x', targets: ['school:a'] }).error, /subject/)
  assert.match(readBulkEmail({ subject: 'x', message: 'x', targets: [] }).error, /at least one/)
  const r = bulkRecipients([{ name: 'A', email: 'X@a.org' }, { name: 'B', email: 'x@a.org' }, { name: 'C', email: '' }, { name: 'D', email: 'd@a.org' }])
  assert.deepEqual(r.recipients.map((x) => x.name), ['A', 'D'])
  assert.deepEqual(r.skipped.map((x) => x.reason), ['Same email as another one picked', 'No contact email'])
  assert.equal(fillName('Hi {name}, {name}', 'Lincoln'), 'Hi Lincoln, Lincoln')
})
