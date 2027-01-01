import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { healSavedFiles } from '../src/lib/healSavedFiles.js'

const js = () => new Response('x', { headers: { 'content-type': 'application/javascript' } })
const page = () => new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } })

test('a web page saved as a code file is dropped and fetched again, and nothing else is touched', async () => {
  const A = 'https://x.test/assets/'
  const store = new Map([[`${A}good-1.js`, js()], [`${A}bad-1.js`, page()], ['https://x.test/index.html', page()]])
  const cache = { keys: async () => [...store.keys()].map((url) => ({ url })), match: async (r) => store.get(r.url), delete: async (r) => store.delete(r.url) }
  const again = []
  const fetch = async (u, o) => { if (o?.cache === 'reload') { again.push(u); return js() } return u.includes('bad-2') ? page() : js() }
  const wrong = await healSavedFiles({ caches: { keys: async () => ['precache'], open: async () => cache }, fetch, preloads: [`${A}bad-2.js`, `${A}good-2.js`] })
  assert.deepEqual(wrong, [`${A}bad-1.js`, `${A}bad-2.js`])
  assert.deepEqual(again, wrong)
  assert.deepEqual([...store.keys()], [`${A}good-1.js`, 'https://x.test/index.html'])
  assert.deepEqual(await healSavedFiles({ caches: undefined, fetch }), [])
})

test('the site never answers a missing code file with the home page', () => {
  const { rewrites } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  const fallback = new RegExp(`^${rewrites.find((r) => r.destination === '/').source}$`)
  assert.ok(!fallback.test('/assets/gone-abc.js'))
  for (const p of ['/', '/admin/calendar', '/call/abc', '/assets-info']) assert.ok(fallback.test(p), p)
})
