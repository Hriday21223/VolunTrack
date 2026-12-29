import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLabel, countsAsApproved, HOURS_HEADINGS } from '../src/lib/hoursStatus.js'

test('hours status: only approved entries read as approved', () => {
  assert.equal(statusLabel('approved'), 'Approved')
  for (const s of ['none', 'pending', undefined, null, '']) {
    assert.equal(statusLabel(s), 'Not yet approved')
    assert.equal(countsAsApproved(s), 'No')
  }
  assert.equal(statusLabel('rejected'), 'Rejected (not counted)')
  assert.equal(statusLabel('withdrawn'), 'Rejected (not counted)')
  assert.equal(countsAsApproved('approved'), 'Yes')
  assert.doesNotMatch(HOURS_HEADINGS.pending, /^Approved/)
})
