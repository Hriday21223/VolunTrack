import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aiSourceFrom, normalizePath, isHeatmapPath, readEvent, tallyEvents, cleanLabel, trackingRefused, MAX_EVENTS } from '../src/lib/siteInsightsShared.js'

test('paths lose query strings, hashes and anything id-like', () => {
  assert.equal(normalizePath('/about?ref=x#top'), '/about')
  assert.equal(normalizePath('/join/demo-1234'), '/join/:id')
  assert.equal(normalizePath('/events/ticket?t=abc'), '/events/ticket')
  assert.equal(normalizePath('/guides/nhs-hours'), '/guides/:slug')
  assert.equal(normalizePath('/admin/'), '/admin')
  assert.equal(normalizePath(''), '/')
  assert.equal(isHeatmapPath('/for-schools?x=1'), true)
  assert.equal(isHeatmapPath('/dashboard'), false)
})

test('AI assistants are recognised from the referrer or utm_source', () => {
  assert.equal(aiSourceFrom('https://chatgpt.com/'), 'ChatGPT')
  assert.equal(aiSourceFrom('https://chat.openai.com/c/1'), 'ChatGPT')
  assert.equal(aiSourceFrom('https://gemini.google.com/app'), 'Gemini')
  assert.equal(aiSourceFrom('https://www.perplexity.ai/search'), 'Perplexity')
  assert.equal(aiSourceFrom('', 'chatgpt.com'), 'ChatGPT')
  assert.equal(aiSourceFrom('https://www.google.com/'), null)
  assert.equal(aiSourceFrom('https://notchatgpt.com/'), null)
  assert.equal(aiSourceFrom('not a url'), null)
})

test('button names never keep digits or email addresses', () => {
  assert.equal(cleanLabel('  Save   hours '), 'Save hours')
  assert.equal(cleanLabel('Remove 3 entries'), 'Remove # entries')
  assert.equal(cleanLabel('Email maya@school.org'), '')
  assert.equal(cleanLabel('x'.repeat(100)).length, 60)
})

test('events are checked before they count', () => {
  assert.deepEqual(readEvent({ kind: 'rage', path: '/about?q=1', target: 'button: Sign up' }), { kind: 'rage', path: '/about', target: 'button: Sign up', bucket: '' })
  assert.equal(readEvent({ kind: 'ai', path: '/', target: 'SomeBot' }), null)
  assert.equal(readEvent({ kind: 'scroll', path: '/dashboard', device: 'desktop', depth: 50 }), null, 'heat maps are public pages only')
  assert.equal(readEvent({ kind: 'scroll', path: '/', device: 'desktop', depth: 33 }), null)
  assert.deepEqual(readEvent({ kind: 'scroll', path: '/', device: 'mobile', depth: 0 }), { kind: 'scroll', path: '/', target: 'mobile', bucket: '0' })
  assert.deepEqual(readEvent({ kind: 'click', path: '/', device: 'desktop', col: 3, row: 7 }), { kind: 'click', path: '/', target: 'desktop', bucket: '3,7' })
  assert.equal(readEvent({ kind: 'click', path: '/', device: 'desktop', col: 20, row: 0 }), null)
  assert.equal(readEvent({ kind: 'click', path: '/', device: 'tv', col: 1, row: 1 }), null)
  assert.equal(readEvent({ kind: 'replay' }), null)
})

test('a batch is tallied into rows and capped', () => {
  const rows = tallyEvents([
    { kind: 'dead', path: '/', target: 'a: Pricing' },
    { kind: 'dead', path: '/', target: 'a: Pricing' },
    { kind: 'click', path: '/', device: 'desktop', col: 1, row: 1 },
    { kind: 'nope' },
  ])
  assert.equal(rows.length, 2)
  assert.equal(rows.find((r) => r.kind === 'dead').count, 2)
  const many = tallyEvents(Array.from({ length: 100 }, () => ({ kind: 'rage', path: '/', target: 'x' })))
  assert.equal(many[0].count, MAX_EVENTS)
  assert.deepEqual(tallyEvents('junk'), [])
})

test('Do Not Track and Global Privacy Control turn it off', () => {
  assert.equal(trackingRefused({ globalPrivacyControl: true }, {}), true)
  assert.equal(trackingRefused({ doNotTrack: '1' }, {}), true)
  assert.equal(trackingRefused({}, {}), false)
})
