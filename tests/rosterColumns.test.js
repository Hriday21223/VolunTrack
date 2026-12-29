import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ROSTER_COLUMNS_KEY, DEFAULT_ROSTER_COLUMNS, cleanColumns, readRosterColumns,
  saveRosterColumns, toggleColumn, matchesRosterSearch,
} from '../src/lib/rosterColumns.js'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

test('at most four columns by default (student + three)', () => {
  assert.ok(DEFAULT_ROSTER_COLUMNS.length + 1 <= 4)
  assert.deepEqual(readRosterColumns(memory()), DEFAULT_ROSTER_COLUMNS)
})

test('saved columns come back, cleaned and in drawing order', () => {
  const s = memory()
  saveRosterColumns(['username', 'grade', 'grade', 'nope'], s)
  assert.equal(s.getItem(ROSTER_COLUMNS_KEY), JSON.stringify(['grade', 'username']))
  assert.deepEqual(readRosterColumns(s), ['grade', 'username'])
})

test('a broken saved value falls back to the defaults', () => {
  const s = memory()
  s.setItem(ROSTER_COLUMNS_KEY, '{oops')
  assert.deepEqual(readRosterColumns(s), DEFAULT_ROSTER_COLUMNS)
  assert.deepEqual(cleanColumns('grade'), DEFAULT_ROSTER_COLUMNS)
})

test('toggling adds and removes a column', () => {
  assert.deepEqual(toggleColumn(['grade'], 'joined'), ['grade', 'joined'])
  assert.deepEqual(toggleColumn(['grade', 'joined'], 'grade'), ['joined'])
})

test('search matches name, email or username', () => {
  const st = { name: 'Ana Ruiz', email: 'ana@school.edu', username: 'anar' }
  assert.ok(matchesRosterSearch(st, ''))
  assert.ok(matchesRosterSearch(st, 'ruiz'))
  assert.ok(matchesRosterSearch(st, 'SCHOOL.EDU'))
  assert.ok(matchesRosterSearch(st, 'anar'))
  assert.ok(!matchesRosterSearch(st, 'bob'))
})
