import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backendUrl } from '../middleware.js'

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
