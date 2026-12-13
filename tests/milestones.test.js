import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latestMilestone, milestoneToShare, markMilestoneSeen } from '../src/lib/milestones.js'

function memoryStorage() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

test('latest milestone', () => {
  assert.equal(latestMilestone(0), 0)
  assert.equal(latestMilestone(9.75), 0)
  assert.equal(latestMilestone(10), 10)
  assert.equal(latestMilestone(74), 50)
  assert.equal(latestMilestone(260), 250)
  assert.equal(latestMilestone(5000), 1000)
})

test('first run only records a baseline, then offers each new milestone once', () => {
  const storage = memoryStorage()
  // Someone already at 120 hours isn't offered 100.
  assert.equal(milestoneToShare({ userId: 'u1', hours: 120, storage }), null)
  assert.equal(milestoneToShare({ userId: 'u1', hours: 149, storage }), null)
  assert.equal(milestoneToShare({ userId: 'u1', hours: 151, storage }), 150)
  markMilestoneSeen({ userId: 'u1', milestone: 150, storage })
  assert.equal(milestoneToShare({ userId: 'u1', hours: 160, storage }), null)
})

test('a new account is offered its first 10 hours; accounts are separate', () => {
  const storage = memoryStorage()
  assert.equal(milestoneToShare({ userId: 'new', hours: 0, storage }), null)
  assert.equal(milestoneToShare({ userId: 'new', hours: 12, storage }), 10)
  // Jumping past two milestones offers only the newest.
  assert.equal(milestoneToShare({ userId: 'new', hours: 30, storage }), 25)
  assert.equal(milestoneToShare({ userId: 'other', hours: 30, storage }), null)
  // Marking a lower one never moves the mark back.
  markMilestoneSeen({ userId: 'new', milestone: 25, storage })
  markMilestoneSeen({ userId: 'new', milestone: 10, storage })
  assert.equal(milestoneToShare({ userId: 'new', hours: 30, storage }), null)
})
