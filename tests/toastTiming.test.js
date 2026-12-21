import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readingMs, toastMs, groupSame, TOAST_MIN_MS, TOAST_MAX_MS } from '../src/lib/toastTiming.js'

test('longer text stays longer, within the floor and cap', () => {
  assert.equal(readingMs('Saved'), TOAST_MIN_MS)
  const long = readingMs('word '.repeat(25))
  assert.ok(long > TOAST_MIN_MS && long <= TOAST_MAX_MS)
  assert.equal(readingMs('word '.repeat(500)), TOAST_MAX_MS)
})

test('errors stay until closed', () => {
  assert.equal(toastMs('Could not save', 'error'), null)
  assert.ok(toastMs('Saved', 'success') > 0)
})

test('the same notice is shown once with a count', () => {
  const g = groupSame([
    { id: 1, kind: 'a', title: 'Hours approved' },
    { id: 2, kind: 'b', title: 'New message' },
    { id: 3, kind: 'a', title: 'Hours approved' },
  ])
  assert.deepEqual(g.map((x) => [x.item.id, x.count]), [[1, 2], [2, 1]])
})
