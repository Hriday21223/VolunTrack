import { test } from 'node:test'
import assert from 'node:assert/strict'
import { photonParams } from '../server/routes/geo.js'

test('the place-search fallback passes on only a sensible search', () => {
  assert.equal(photonParams({ q: 'a' }), null)
  assert.equal(photonParams({ q: 'x'.repeat(201) }), null)
  assert.equal(photonParams({}), null)
  const p = photonParams({ q: ' Austin Central Library ', lat: '30.26591', lon: '-97.7512', limit: '999', osm_tag: 'x' })
  assert.equal(p.get('q'), 'Austin Central Library')
  assert.equal(p.get('limit'), '8')
  assert.equal(p.get('lat'), '30.27')
  assert.equal(p.get('lon'), '-97.75')
  assert.equal(p.get('osm_tag'), null)
  assert.equal(photonParams({ q: 'park', lat: '999', lon: '5' }).get('lat'), null)
})
