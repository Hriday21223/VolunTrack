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

import { browserFamily } from '../src/lib/siteInsightsShared.js'
import { countryCode, trustSiteProxy } from '../server/siteProxy.js'
import { filterSql } from '../server/routes/siteInsights.js'

test('browser families from the user agent', () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
  assert.equal(browserFamily(chrome), 'Chrome')
  assert.equal(browserFamily(`${chrome} Edg/131.0`), 'Edge')
  assert.equal(browserFamily(`${chrome} OPR/115.0`), 'Opera')
  assert.equal(browserFamily('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36'), 'Samsung Internet')
  assert.equal(browserFamily('Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/133.0'), 'Firefox')
  assert.equal(browserFamily('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari')
  assert.equal(browserFamily('Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/131.0 Mobile/15E148 Safari/604.1'), 'Chrome')
  assert.equal(browserFamily('curl/8.0'), 'Other')
})

test('every tallied row carries the country and browser', () => {
  const [row] = tallyEvents([{ kind: 'dead', path: '/', target: 'a: Help' }], { country: 'IN', browser: 'Safari' })
  assert.equal(row.country, 'IN')
  assert.equal(row.browser, 'Safari')
  const [odd] = tallyEvents([{ kind: 'dead', path: '/', target: 'a: Help' }], { country: 'usa', browser: 'Netscape' })
  assert.equal(odd.country, '')
  assert.equal(odd.browser, 'Other')
})

test('country comes from the website only with the secret, never from the caller', () => {
  assert.equal(countryCode('us'), 'US')
  assert.equal(countryCode('XX'), '')
  assert.equal(countryCode('T1'), '')
  assert.equal(countryCode('USA'), '')
  const before = process.env.PROXY_SECRET
  process.env.PROXY_SECRET = 's3cret'
  const good = { headers: { 'x-vt-proxy': 's3cret', 'x-vt-client-ip': '203.0.113.7', 'x-vt-client-country': 'BR' } }
  trustSiteProxy(good, {}, () => {})
  assert.equal(good.clientCountry, 'BR')
  assert.equal(good.headers['x-vt-client-country'], undefined)
  const forged = { headers: { 'x-vt-proxy': 'wrong', 'x-vt-client-country': 'BR' } }
  trustSiteProxy(forged, {}, () => {})
  assert.equal(forged.clientCountry, '')
  if (before === undefined) delete process.env.PROXY_SECRET
  else process.env.PROXY_SECRET = before
})

test('filters become numbered parameters, and junk is ignored', () => {
  assert.deepEqual(filterSql({}), { sql: '', params: [] })
  assert.deepEqual(filterSql({ country: 'US', browser: 'Chrome' }, 2), { sql: ' AND country = $3 AND browser = $4', params: ['US', 'Chrome'] })
  assert.deepEqual(filterSql({ country: 'unknown' }), { sql: ' AND country = $1', params: [''] })
  assert.deepEqual(filterSql({ country: "US' OR 1=1", browser: 'Netscape' }), { sql: '', params: [] })
})
