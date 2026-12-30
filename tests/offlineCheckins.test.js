import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badgeCodeFrom, readScans, decideScan, MAX_SCANS_PER_SYNC } from '../server/offlineCheckins.js'

const CODE = 'AbCdEf123456'
const NOW = Date.parse('2026-12-29T15:00:00Z')

test('badge codes come from links on any host or the bare code', () => {
  assert.equal(badgeCodeFrom(CODE), CODE)
  assert.equal(badgeCodeFrom(`https://example.org/badge/${CODE}`), CODE)
  assert.equal(badgeCodeFrom(`http://localhost:5173/badge/${CODE}/`), CODE)
  assert.equal(badgeCodeFrom('https://example.org/checkin/abc?c=x'), null)
  assert.equal(badgeCodeFrom('short'), null)
})

test('readScans checks each scan, skips bad ones and drops repeats of an id', () => {
  const r = readScans([
    { id: 'scan-0001', code: CODE, at: '2026-12-29T14:00:00Z' },
    { id: 'scan-0001', code: CODE, at: '2026-12-29T14:00:00Z' },
    { id: 'x', code: CODE, at: '2026-12-29T14:00:00Z' },
    { id: 'scan-0002', code: 'nope', at: '2026-12-29T14:00:00Z' },
    { id: 'scan-0003', code: CODE, at: '2026-12-29T16:00:00Z' },
    { id: 'scan-0004', code: CODE, at: '2026-12-20T10:00:00Z' },
    { id: 'scan-0005', code: CODE, at: '2026-12-29T13:00:00Z' },
  ], { now: NOW, earliest: Date.parse('2026-12-28T00:00:00Z') })
  assert.deepEqual(r.scans.map((s) => s.id), ['scan-0005', 'scan-0001'])
  assert.deepEqual(r.rejected.map((s) => s.result), ['bad_scan', 'bad_scan', 'wrong_time', 'wrong_time'])
})

test('readScans refuses an empty or oversized batch', () => {
  assert.ok(readScans([]).error)
  assert.ok(readScans('x').error)
  assert.ok(readScans(Array.from({ length: MAX_SCANS_PER_SYNC + 1 }, () => ({}))).error)
})

test('a slightly fast device clock is clamped to now', () => {
  const r = readScans([{ id: 'scan-0009', code: CODE, at: new Date(NOW + 60000).toISOString() }], { now: NOW })
  assert.equal(r.scans[0].at.getTime(), NOW)
})

test('decideScan: in, repeat, too soon, out, done', () => {
  const t = (m) => new Date(NOW + m * 60000)
  assert.equal(decideScan({}, t(0)), 'check_in')
  const inAt = { checked_in_at: t(0) }
  assert.equal(decideScan(inAt, t(1)), 'repeat')
  assert.equal(decideScan(inAt, t(5)), 'too_soon')
  assert.equal(decideScan(inAt, t(30)), 'check_out')
  const out = { checked_in_at: t(0), checked_out_at: t(30) }
  assert.equal(decideScan(out, t(31)), 'repeat')
  assert.equal(decideScan(out, t(90)), 'already_done')
})
