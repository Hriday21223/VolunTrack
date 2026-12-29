import test from 'node:test'
import assert from 'node:assert/strict'
import { readRoster } from '../src/lib/rosterCsv.js'

test('roster: rows without a usable email are listed with their row number; repeats are flagged', () => {
  const r = readRoster('Name,Email,Grade\nMaya Rivera,maya@school.edu,10\nNo Email,,9\nBad,not-an-email,11\nMaya again,MAYA@school.edu,10\n')
  assert.equal(r.students.length, 1)
  assert.deepEqual(r.skipped, [{ row: 3, value: '' }, { row: 4, value: 'not-an-email' }])
  assert.deepEqual(r.duplicates, ['maya@school.edu'])
  assert.equal(r.students[0].name, 'Maya again')
})

test('roster: a pasted list without a header reports repeats too', () => {
  const r = readRoster('a@x.org, b@x.org\nA@x.org')
  assert.deepEqual(r.students.map((s) => s.email), ['a@x.org', 'b@x.org'])
  assert.deepEqual(r.duplicates, ['a@x.org'])
  assert.equal(r.columns, null)
})
