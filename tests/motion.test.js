import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countFrame, growOrigin, easeOutCubic, slideDirection } from '../src/lib/motion.js'

test('countFrame counts in whole numbers and ends on the exact value', () => {
  assert.equal(countFrame(0, 12.5, 0), 0)
  assert.equal(Number.isInteger(countFrame(0, 12.5, 0.4)), true)
  assert.equal(countFrame(0, 12.5, 1), 12.5)
  assert.equal(countFrame(0, 12.5, 2), 12.5)
  assert.equal(countFrame(10, 4, 1), 4)
  assert.ok(countFrame(0, 100, 0.5) > 50) // eases out: fast first
  assert.equal(easeOutCubic(1), 1)
})

test('growOrigin uses a recent tap, clamped to the panel', () => {
  const rect = { left: 100, top: 200, width: 300, height: 400 }
  const now = 10_000
  assert.equal(growOrigin(rect, { x: 150, y: 260, at: now - 100 }, now), '50px 60px')
  assert.equal(growOrigin(rect, { x: 0, y: 900, at: now - 100 }, now), '0px 400px')
  assert.equal(growOrigin(rect, { x: 150, y: 260, at: now - 5000 }, now), null)
  assert.equal(growOrigin(rect, null, now), null)
  assert.equal(growOrigin({ left: 0, top: 0, width: 0, height: 0 }, { x: 1, y: 1, at: now }, now), null)
})

test('slideDirection slides from the side the new tab is on', () => {
  const order = ['a', 'b', 'c']
  assert.equal(slideDirection(order, 'a', 'c'), 'slide-from-right')
  assert.equal(slideDirection(order, 'c', 'b'), 'slide-from-left')
  assert.equal(slideDirection(order, 'b', 'b'), '')
  assert.equal(slideDirection(order, 'x', 'b'), '')
})
