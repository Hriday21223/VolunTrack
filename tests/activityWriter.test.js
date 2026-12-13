import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanItem, splitItems, draftDescriptions, fitPosition } from '../src/lib/activityWriter.js'

test('cleanItem trims I, filler and periods', () => {
  assert.equal(cleanItem('I really helped to sort donations.'), 'helped sort donations')
  assert.equal(cleanItem('- Packed meal kits'), 'packed meal kits')
  assert.equal(cleanItem('NHS tutoring'), 'NHS tutoring')
})

test('splitItems by line or comma, no repeats', () => {
  assert.deepEqual(splitItems('Sorted food\nPacked boxes\nsorted food'), ['sorted food', 'packed boxes'])
  assert.deepEqual(splitItems('sorted food, packed boxes; greeted families'), ['sorted food', 'packed boxes', 'greeted families'])
})

test('drafts are never over 150 characters and use the student’s words', () => {
  const long = Array.from({ length: 12 }, (_, i) => `organized the weekly community donation drive number ${i}`).join('\n')
  const ds = draftDescriptions({ tasks: long, impact: 'served over 200 families every week', skills: 'leadership, teamwork' })
  assert.ok(ds.length >= 2)
  for (const d of ds) {
    assert.ok(d.length <= 150, `${d.length}: ${d}`)
    assert.match(d, /organized/i)
  }
})

test('a short entry keeps everything', () => {
  const [first] = draftDescriptions({ tasks: 'sorted donations, packed meal kits', impact: 'fed 200 families' })
  assert.equal(first, 'Sorted donations & packed meal kits; fed 200 families.')
})

test('nothing typed gives no drafts', () => {
  assert.deepEqual(draftDescriptions({}), [])
})

test('impact alone still drafts', () => {
  assert.equal(draftDescriptions({ impact: 'raised $500 for the shelter' })[0], 'Raised $500 for the shelter.')
})

test('position is cut to 50', () => {
  assert.ok(fitPosition('x'.repeat(80)).length <= 50)
})

test('over 200 becomes 200+', () => {
  assert.equal(cleanItem('served over 200 families'), 'served 200+ families')
})
