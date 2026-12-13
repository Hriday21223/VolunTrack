import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backendUrl, previewUrl } from '../middleware.js'

const BACKEND = 'https://voluntrack-backend-frrh.onrender.com'

test('passes /api paths and their query on to the backend', () => {
  assert.equal(backendUrl('https://site.app/api/auth/me?x=1').href, `${BACKEND}/api/auth/me?x=1`)
  assert.equal(backendUrl('https://site.app/api').href, `${BACKEND}/api`)
})

test('never leaves the backend host or the /api paths', () => {
  for (const raw of ['/api/..\\\\evil.example/x', '/api/../x', '/api/%2e%2e/%2fevil.example', '/apix', '/']) {
    const d = backendUrl(`https://site.app${raw}`)
    assert.ok(d === null || d.origin === BACKEND, raw)
    if (d) assert.ok(d.pathname === '/api' || d.pathname.startsWith('/api/'), raw)
  }
  const slashes = backendUrl('https://site.app/api//evil.example/x')
  assert.equal(slashes.origin, BACKEND)
})

test('link-preview robots get the backend preview page; people get the app', () => {
  const bot = 'facebookexternalhit/1.1'
  assert.equal(previewUrl('https://site.app/join/demo-1234', bot).href, `${BACKEND}/api/og/join/demo-1234`)
  assert.equal(previewUrl('https://site.app/invite/AB12', 'WhatsApp/2.23').href, `${BACKEND}/api/og/invite/AB12`)
  assert.equal(previewUrl('https://site.app/opportunities?task=tsk_1', 'Slackbot').href, `${BACKEND}/api/og/event/tsk_1`)
  assert.equal(previewUrl('https://site.app/join/demo-1234', 'Mozilla/5.0 Chrome'), null)
  assert.equal(previewUrl('https://site.app/with/abcde23456/psk_1-x', bot).href, `${BACKEND}/api/og/with/abcde23456/psk_1-x`)
  assert.equal(previewUrl('https://site.app/with/abcde23456/..%2Fx', bot), null)
  assert.equal(previewUrl('https://site.app/with/ABC/tsk_1', bot), null)
  assert.equal(previewUrl('https://site.app/opportunities', bot), null)
  assert.equal(previewUrl('https://site.app/opportunities?task=../x', bot), null)
  const odd = previewUrl('https://site.app/join/..%2F..%2Fadmin', bot)
  assert.equal(odd.origin, BACKEND)
  assert.ok(odd.pathname.startsWith('/api/og/join/'))
})
