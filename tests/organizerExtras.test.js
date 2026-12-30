import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanFundraising, cleanSupportLinks, cleanSponsor, cleanHttpsLink, goalPercent } from '../server/organizerExtras.js'

test('goal bar: numbers typed by hand, cleared by an empty goal', () => {
  assert.equal(cleanFundraising({ goal: '' }), null)
  assert.equal(cleanFundraising({ goal: 0 }), null)
  assert.deepEqual(cleanFundraising({ goal: '1,500', raised: '$250.555', label: '  New  shelves ' }), { goal: 1500, raised: 250.56, label: 'New shelves' })
  assert.ok(cleanFundraising({ goal: -5 }).error)
  assert.ok(cleanFundraising({ goal: 100, raised: 'lots' }).error)
  assert.ok(cleanFundraising({ goal: 1e9 }).error)
  assert.ok(cleanFundraising({ goal: 10, label: 'x'.repeat(81) }).error)
})

test('goal percent is capped at 100', () => {
  assert.equal(goalPercent({ goal: 200, raised: 50 }), 25)
  assert.equal(goalPercent({ goal: 200, raised: 500 }), 100)
  assert.equal(goalPercent(null), 0)
})

test('support links: https only, one per kind, known kinds', () => {
  assert.deepEqual(cleanSupportLinks([{ kind: 'tickets', url: 'https://example.org/t' }, { kind: 'donate', url: 'https://example.org/give' }, { kind: 'merch', url: '' }]),
    [{ kind: 'donate', url: 'https://example.org/give' }, { kind: 'tickets', url: 'https://example.org/t' }])
  assert.ok(cleanSupportLinks([{ kind: 'donate', url: 'http://example.org' }]).error)
  assert.ok(cleanSupportLinks([{ kind: 'donate', url: 'javascript:alert(1)' }]).error)
  assert.ok(cleanSupportLinks([{ kind: 'card', url: 'https://example.org' }]).error)
  assert.deepEqual(cleanSupportLinks(null), [])
})

test('sponsor: name required, link optional and https', () => {
  assert.deepEqual(cleanSponsor({ name: ' Acme  Co ', url: '' }), { name: 'Acme Co', url: null })
  assert.ok(cleanSponsor({ name: '' }).error)
  assert.ok(cleanSponsor({ name: 'A', url: 'ftp://x.org' }).error)
  assert.equal(cleanHttpsLink('https://user:pw@example.org'), undefined)
})
