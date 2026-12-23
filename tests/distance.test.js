import { test } from 'node:test'
import assert from 'node:assert/strict'
import { usesMiles, radiusOptions, formatDistance, radiusLabel } from '../src/lib/distance.js'

test('miles only in the US and the other two', () => {
  assert.equal(usesMiles('en-US'), true)
  assert.equal(usesMiles('es-US'), true)
  assert.equal(usesMiles('en-GB'), false)
  assert.equal(usesMiles('fr'), false)
  assert.equal(usesMiles(''), false)
})

test('radius options send kilometres', () => {
  assert.deepEqual(radiusOptions(true).find((o) => o.label === '25 mi'), { km: 40, label: '25 mi' })
  assert.deepEqual(radiusOptions(false)[0], { km: 5, label: '5 km' })
})

test('distances in the reader’s unit', () => {
  assert.equal(formatDistance(16.09, true), '10.0 mi')
  assert.equal(formatDistance(0.05, true), '164 ft')
  assert.equal(formatDistance(0.3, false), '300 m')
  assert.equal(formatDistance(12, false), '12.0 km')
  assert.equal(formatDistance(null, true), null)
  assert.equal(radiusLabel(40, true), '25 mi')
  assert.equal(radiusLabel(25, false), '25 km')
})
