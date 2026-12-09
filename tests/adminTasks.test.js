import test from 'node:test'
import assert from 'node:assert/strict'
import { readTask, readNote, readCustomerInfo, dueState, linkPath } from '../server/adminTasks.js'

test('readTask checks the title, due date and link', () => {
  assert.deepEqual(readTask({ title: '  Call   Lincoln High ', dueOn: '2026-12-10', assignedTo: 'usr_1' }), {
    title: 'Call Lincoln High', notes: null, dueOn: '2026-12-10', assignedTo: 'usr_1', link: null,
  })
  assert.match(readTask({ title: ' ' }).error, /Write/)
  assert.match(readTask({ title: 'x', dueOn: '2026-02-30' }).error, /due date/)
  assert.match(readTask({ title: 'x', link: { kind: 'event', id: '1' } }).error, /link/)
  assert.deepEqual(readTask({ title: 'x', link: { kind: 'school', id: 'sch_1' } }).link, { kind: 'school', id: 'sch_1' })
  // A partial update only reads what was sent.
  assert.deepEqual(readTask({ dueOn: null }, { partial: true }), { dueOn: null })
})

test('notes and customer info', () => {
  assert.equal(readNote({ body: ' Spoke to the principal ' }).text, 'Spoke to the principal')
  assert.match(readNote({ body: 'x'.repeat(1001) }).error, /under/)
  assert.deepEqual(readCustomerInfo({ stage: 'trial', lastContactOn: '2026-12-08' }, '2026-12-08'), { stage: 'trial', lastContactOn: '2026-12-08' })
  assert.deepEqual(readCustomerInfo({ stage: '' }, '2026-12-08'), { stage: null })
  assert.match(readCustomerInfo({ stage: 'hot' }, '2026-12-08').error, /stage/)
  assert.match(readCustomerInfo({ lastContactOn: '2026-12-09' }, '2026-12-08').error, /future/)
})

test('due states and links', () => {
  assert.equal(dueState(null, '2026-12-08'), 'none')
  assert.equal(dueState('2026-12-07', '2026-12-08'), 'overdue')
  assert.equal(dueState('2026-12-08', '2026-12-08'), 'today')
  assert.equal(dueState('2026-12-15', '2026-12-08'), 'soon')
  assert.equal(dueState('2026-12-16', '2026-12-08'), 'later')
  assert.equal(linkPath('thread', 'cmsg_1'), '/admin/inbox?thread=cmsg_1')
})
