import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readRetentionYears, deleteOnFor, planRetention } from '../server/dataRetention.js'

test('years are 1 to 7, or keep (the default)', () => {
  assert.deepEqual(readRetentionYears(null), { years: null })
  assert.deepEqual(readRetentionYears('keep'), { years: null })
  assert.deepEqual(readRetentionYears(3), { years: 3 })
  assert.deepEqual(readRetentionYears('7'), { years: 7 })
  assert.ok(readRetentionYears(0).error)
  assert.ok(readRetentionYears(8).error)
  assert.ok(readRetentionYears(2.5).error)
})

test('delete date is the leaving date plus the years', () => {
  assert.equal(deleteOnFor('2024-06-01T00:00:00Z', 2).toISOString(), '2026-06-01T00:00:00.000Z')
  assert.equal(deleteOnFor('bad', 2), null)
  assert.equal(deleteOnFor('2024-06-01T00:00:00Z', null), null)
})

test('keep everything plans nothing', () => {
  assert.deepEqual(planRetention([{ studentId: 'a', reason: 'left', since: '2000-01-01', notes: 1 }], null), { items: [], due: [] })
})

test('only students whose date has passed are due, and empty ones are left out', () => {
  const now = new Date('2026-12-29T00:00:00Z')
  const plan = planRetention([
    { studentId: 'b', reason: 'left', since: '2023-01-01T00:00:00Z', notes: 2, chats: 0 },
    { studentId: 'a', reason: 'graduated', since: '2025-06-01T00:00:00Z', notes: 0, chats: 0 },
    { studentId: 'c', reason: 'left', since: '2020-01-01T00:00:00Z', notes: 0, chats: 0 },
    { studentId: 'd', reason: 'left', since: null, notes: 3 },
  ], 2, now)
  assert.deepEqual(plan.items.map((i) => i.studentId), ['b', 'a'])
  assert.deepEqual(plan.due, ['b'])
  assert.equal(plan.items[1].due, false)
})
