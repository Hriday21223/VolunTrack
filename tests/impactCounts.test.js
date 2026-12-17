import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanImpact, sumImpact, suggestedUnit } from '../server/impactCounts.js'

test('cleanImpact keeps a whole count and a unit', () => {
  assert.deepEqual(cleanImpact({ count: '120', unit: 'Meals served or packed' }), { count: 120, unit: 'meals served or packed' })
  assert.deepEqual(cleanImpact({ count: 3.6, unit: '  books   sorted ' }), { count: 4, unit: 'books sorted' })
  assert.equal(cleanImpact({ count: 0, unit: 'people helped' }), null)
  assert.equal(cleanImpact({ count: 100001, unit: 'people helped' }), null)
  assert.equal(cleanImpact({ count: 5, unit: '' }), null)
  assert.equal(cleanImpact({ count: 5, unit: 'see https://x.com' }), null)
  assert.equal(cleanImpact({ count: 5, unit: 'me@x.com' }), null)
  assert.equal(cleanImpact(null), null)
  assert.equal(cleanImpact({ count: 5, unit: 'x'.repeat(60) }).unit.length, 40)
})

test('sumImpact adds up by unit, biggest first', () => {
  const out = sumImpact([
    { impact: { count: 50, unit: 'meals served or packed' } },
    { impact: { count: 70, unit: 'Meals served or packed' } },
    { impact: { count: 8, unit: 'dogs walked' } },
    { impact: null },
    {},
  ])
  assert.deepEqual(out, [
    { unit: 'meals served or packed', count: 120, entries: 2 },
    { unit: 'dogs walked', count: 8, entries: 1 },
  ])
})

test('suggestedUnit follows the category', () => {
  assert.equal(suggestedUnit('Animal Welfare'), 'animals cared for')
  assert.equal(suggestedUnit('Something new'), 'people helped')
})
