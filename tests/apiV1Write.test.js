import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readDecision, readNewHours, decideHours, addHours, WriteError } from '../server/apiV1Write.js'

const err = (fn, code) => assert.throws(fn, (e) => e instanceof WriteError && e.code === code)

test('sending hours back needs a reason; approving does not (#1382)', () => {
  assert.equal(readDecision('approve', {}), null)
  assert.equal(readDecision('approve', { note: '  Nice work ' }), 'Nice work')
  err(() => readDecision('reject', {}), 'invalid_parameter')
  err(() => readDecision('reject', { note: '   ' }), 'invalid_parameter')
  err(() => readDecision('approve', { note: 5 }), 'invalid_parameter')
  assert.equal(readDecision('reject', { note: 'x'.repeat(900) }).length, 500)
})

test('new hours are checked like the adviser import', () => {
  const ok = { studentId: 'usr_1', date: '2026-10-01', hours: 2.5, activity: ' Food bank ' }
  assert.deepEqual(readNewHours(ok, '2026-12-11'), { studentId: 'usr_1', date: '2026-10-01', hours: 2.5, activity: 'Food bank', category: 'Community Service', place: null, notes: null })
  err(() => readNewHours({ ...ok, date: '2026-12-12' }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, date: '2026-02-30' }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, hours: 0 }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, hours: 25 }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, hours: true }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, activity: '' }, '2026-12-11'), 'invalid_parameter')
  err(() => readNewHours({ ...ok, studentId: '' }, '2026-12-11'), 'invalid_parameter')
})

test('test keys answer from the sample data and never write', async () => {
  const key = { mode: 'test' }
  const out = await decideHours(key, [], 'log_sample_2', 'approve', null, null)
  assert.equal(out.data.status, 'approved')
  assert.equal(out.userId, undefined)
  await assert.rejects(decideHours(key, [], 'log_sample_1', 'approve', null, null), (e) => e.code === 'already_decided')
  await assert.rejects(decideHours(key, [], 'nope', 'reject', 'x', null), (e) => e.code === 'not_found')
  const added = await addHours(key, [], { studentId: 'usr_sample_1', date: '2026-10-01', hours: 1, activity: 'A', category: 'Community Service', place: null, notes: null }, null)
  assert.equal(added.data.status, 'approved')
  await assert.rejects(addHours(key, [], { studentId: 'usr_x' }, null), (e) => e.code === 'not_found')
})
