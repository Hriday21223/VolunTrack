// The CAPTCHA check that runs alongside the password check (#1473).
import test from 'node:test'
import assert from 'node:assert/strict'

process.env.TURNSTILE_SECRET_KEY = 'test-secret'
const { verifyTurnstile, turnstileResult } = await import('../server/turnstile.js')

function fakeRes() {
  return { code: null, body: null, status(c) { this.code = c; return this }, json(b) { this.body = b; return this } }
}
function run(mw, req) {
  const res = fakeRes()
  let nexted = false
  return Promise.resolve(mw(req, res, () => { nexted = true })).then(() => ({ res, nexted }))
}

test('parallel: a missing token is refused at once, before the route runs', async () => {
  const { res, nexted } = await run(verifyTurnstile({ parallel: true }), { body: {} })
  assert.equal(nexted, false)
  assert.equal(res.code, 400)
})

test('parallel: the route runs at once and must wait for the answer', async () => {
  let answer
  globalThis.fetch = () => new Promise((r) => { answer = r })
  const req = { body: { turnstileToken: 'tok' }, ip: '1.2.3.4' }
  const { nexted } = await run(verifyTurnstile({ parallel: true }), req)
  assert.equal(nexted, true)
  const res = fakeRes()
  const waiting = turnstileResult(req, res)
  answer({ json: async () => ({ success: false }) })
  assert.equal(await waiting, false)
  assert.equal(res.code, 403)
})

test('parallel: a good token lets the route go on', async () => {
  globalThis.fetch = async () => ({ json: async () => ({ success: true }) })
  const req = { body: { turnstileToken: 'tok' } }
  await run(verifyTurnstile({ parallel: true }), req)
  assert.equal(await turnstileResult(req, fakeRes()), true)
})

test('Cloudflare unreachable is a 502, never a pass', async () => {
  globalThis.fetch = async () => { throw new Error('down') }
  const req = { body: { turnstileToken: 'tok' } }
  await run(verifyTurnstile({ parallel: true }), req)
  const res = fakeRes()
  assert.equal(await turnstileResult(req, res), false)
  assert.equal(res.code, 502)
})

test('a route reached without the middleware is refused', async () => {
  const res = fakeRes()
  assert.equal(await turnstileResult({ body: {} }, res), false)
  assert.equal(res.code, 500)
})

test('the plain middleware still checks before the route', async () => {
  globalThis.fetch = async () => ({ json: async () => ({ success: false }) })
  const { res, nexted } = await run(verifyTurnstile(), { body: { turnstileToken: 'tok' } })
  assert.equal(nexted, false)
  assert.equal(res.code, 403)
})
