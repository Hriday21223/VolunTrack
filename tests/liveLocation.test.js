import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  readPoint, sharingState, isUnder13, savePoint, pointFor, forgetPoint, pruneOld,
  POINT_TTL_MS, MAX_SHARE_HOURS, _clearAll, _size,
} from '../server/liveLocation.js'

test('readPoint accepts real positions only', () => {
  assert.deepEqual(readPoint({ lat: 30.2672, lng: -97.7431, accuracy: 12.4 }), { lat: 30.2672, lng: -97.7431, accuracy: 12 })
  assert.equal(readPoint({ lat: 91, lng: 0 }), null)
  assert.equal(readPoint({ lat: 10, lng: 181 }), null)
  assert.equal(readPoint({ lat: 0, lng: 0 }), null)
  assert.equal(readPoint({ lat: 'x', lng: 1 }), null)
  assert.equal(readPoint(null), null)
  assert.equal(readPoint({ lat: 1, lng: 2 }).accuracy, null)
  assert.equal(readPoint({ lat: 1.12345678, lng: 2 }).lat, 1.123457)
})

const now = new Date('2026-12-19T15:00:00Z')
const base = { approved: true, checkedInAt: '2026-12-19T14:00:00Z', checkedOutAt: null, optedIn: true, under13: false, parentOk: false, now }

test('sharing only between check-in and check-out, when turned on', () => {
  assert.deepEqual(sharingState(base), { can: true, reason: null })
  assert.equal(sharingState({ ...base, optedIn: false }).reason, 'off')
  assert.equal(sharingState({ ...base, checkedInAt: null }).reason, 'not_checked_in')
  assert.equal(sharingState({ ...base, checkedOutAt: '2026-12-19T14:30:00Z' }).reason, 'checked_out')
  assert.equal(sharingState({ ...base, approved: false }).reason, 'not_approved')
})

test('sharing stops after the longest shift', () => {
  const old = new Date(now.getTime() - (MAX_SHARE_HOURS * 3600 + 60) * 1000).toISOString()
  assert.equal(sharingState({ ...base, checkedInAt: old }).reason, 'too_long')
})

test('under-13s need a parent OK', () => {
  assert.equal(sharingState({ ...base, under13: true }).reason, 'needs_parent')
  assert.equal(sharingState({ ...base, under13: true, parentOk: true }).can, true)
})

test('isUnder13 follows the 13th birthday', () => {
  assert.equal(isUnder13({ under13: false }, '2026-12-19'), false)
  assert.equal(isUnder13({ under13: true, turns13On: null }, '2026-12-19'), true)
  assert.equal(isUnder13({ under13: true, turns13On: '2026-12-20' }, '2026-12-19'), true)
  assert.equal(isUnder13({ under13: true, turns13On: '2026-12-19' }, '2026-12-19'), false)
})

test('only the newest point is kept, and it expires', () => {
  _clearAll()
  savePoint('t1', 'u1', { lat: 1, lng: 2, accuracy: 5 }, 1000)
  savePoint('t1', 'u1', { lat: 3, lng: 4, accuracy: 5 }, 2000)
  assert.equal(_size(), 1)
  assert.equal(pointFor('t1', 'u1', 2500).lat, 3)
  assert.equal(pointFor('t1', 'u1', 2000 + POINT_TTL_MS + 1), null)
  assert.equal(_size(), 0)
  savePoint('t1', 'u2', { lat: 1, lng: 2 }, 0)
  savePoint('t2', 'u2', { lat: 1, lng: 2 }, POINT_TTL_MS)
  pruneOld(POINT_TTL_MS + 10)
  assert.equal(_size(), 1)
  forgetPoint('t2', 'u2')
  assert.equal(_size(), 0)
})
