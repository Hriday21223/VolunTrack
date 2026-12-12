import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latestUsDate } from '../server/ageRules.js'

test('latestUsDate stays on the US day while UTC has moved on (#1368)', () => {
  // 9 pm Central on Dec 10 = 03:00 UTC Dec 11.
  assert.equal(latestUsDate(Date.parse('2026-12-11T03:00:00Z')), '2026-12-10')
  // Hawaii reaches Dec 11 at 10:00 UTC.
  assert.equal(latestUsDate(Date.parse('2026-12-11T09:59:00Z')), '2026-12-10')
  assert.equal(latestUsDate(Date.parse('2026-12-11T10:00:00Z')), '2026-12-11')
})
