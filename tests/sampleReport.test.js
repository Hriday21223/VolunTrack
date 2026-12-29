import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleReport } from '../src/lib/sampleReport.js'

test('the /for-schools sample report adds up and is clearly made up (#1792)', () => {
  const r = sampleReport()
  assert.equal(r.totals.students, r.students.length)
  for (const s of r.students) {
    assert.equal(s.totalHours, s.approvedHours + s.pendingHours)
    assert.match(s.schoolName, /^Sample /)
  }
  const sum = (k) => r.students.reduce((n, s) => n + s[k], 0)
  for (const k of ['approvedHours', 'pendingHours', 'totalHours', 'rejectedHours']) assert.equal(r.totals[k], sum(k))
  assert.equal(r.totals.logs, sum('logCount'))
  assert.match(r.title, /Sample/)
  assert.ok(r.range.from < r.range.to)
})
