import { test } from 'node:test'
import assert from 'node:assert/strict'
import { secretMatches, trustSiteProxy } from '../server/siteProxy.js'

const run = (headers, secret) => {
  const before = process.env.PROXY_SECRET
  if (secret === undefined) delete process.env.PROXY_SECRET
  else process.env.PROXY_SECRET = secret
  const req = { headers: { ...headers } }
  trustSiteProxy(req, {}, () => {})
  if (before === undefined) delete process.env.PROXY_SECRET
  else process.env.PROXY_SECRET = before
  return req
}

test('secretMatches needs a set secret and the same value', () => {
  assert.equal(secretMatches('abc', ''), false)
  assert.equal(secretMatches('', 'abc'), false)
  assert.equal(secretMatches(undefined, 'abc'), false)
  assert.equal(secretMatches('abd', 'abc'), false)
  assert.equal(secretMatches('abc', 'abc'), true)
})

test('a request from the website gets the caller address', () => {
  const req = run({ 'x-vt-proxy': 's3cret', 'x-vt-client-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7, 76.76.21.1' }, 's3cret')
  assert.equal(req.viaSite, true)
  assert.equal(req.headers['x-forwarded-for'], '203.0.113.7')
  assert.equal(req.headers['x-vt-proxy'], undefined)
  assert.equal(req.headers['x-vt-client-ip'], undefined)
})

test('a wrong or missing secret changes nothing and drops the headers', () => {
  for (const secret of ['other', undefined]) {
    const req = run({ 'x-vt-proxy': 's3cret', 'x-vt-client-ip': '198.51.100.9', 'x-forwarded-for': '192.0.2.1' }, secret)
    assert.equal(req.viaSite, undefined)
    assert.equal(req.headers['x-forwarded-for'], '192.0.2.1')
    assert.equal(req.headers['x-vt-proxy'], undefined)
    assert.equal(req.headers['x-vt-client-ip'], undefined)
  }
})

test('a bad address is ignored even with the secret', () => {
  const req = run({ 'x-vt-proxy': 's3cret', 'x-vt-client-ip': 'not-an-ip', 'x-forwarded-for': '192.0.2.1' }, 's3cret')
  assert.equal(req.viaSite, true)
  assert.equal(req.headers['x-forwarded-for'], '192.0.2.1')
})

test('on Render, a direct request counts as its Cloudflare client address', () => {
  const before = process.env.RENDER
  process.env.RENDER = 'true'
  try {
    const req = { headers: { 'x-forwarded-for': '6.6.6.6, 9.9.9.9, 172.68.1.1', 'cf-connecting-ip': '9.9.9.9' } }
    trustSiteProxy(req, {}, () => {})
    assert.equal(req.headers['x-forwarded-for'], '9.9.9.9')
    assert.equal(req.viaSite, undefined)
  } finally {
    if (before === undefined) delete process.env.RENDER
    else process.env.RENDER = before
  }
})
