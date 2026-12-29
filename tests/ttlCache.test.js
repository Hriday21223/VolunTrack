import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ttlCache } from '../server/ttlCache.js'

test('keeps a value until its time is up', () => {
  let t = 1000
  const c = ttlCache({ ttlMs: 50, now: () => t })
  c.set('a', 1)
  assert.equal(c.get('a'), 1)
  t += 49
  assert.equal(c.get('a'), 1)
  t += 1
  assert.equal(c.get('a'), undefined)
  assert.equal(c.size, 0)
})

test('delete and clear take values out at once', () => {
  const c = ttlCache({ ttlMs: 1000 })
  c.set('a', 1); c.set('b', 2)
  c.delete('a')
  assert.equal(c.get('a'), undefined)
  assert.equal(c.get('b'), 2)
  c.clear()
  assert.equal(c.size, 0)
})

test('drops the oldest entry when full', () => {
  const c = ttlCache({ ttlMs: 1000, max: 2 })
  c.set('a', 1); c.set('b', 2); c.set('c', 3)
  assert.equal(c.get('a'), undefined)
  assert.equal(c.get('b'), 2)
  assert.equal(c.get('c'), 3)
})

test('wrap loads once, and a failed load is not kept', async () => {
  const c = ttlCache({ ttlMs: 1000 })
  let calls = 0
  const load = async () => { calls++; return ['x'] }
  assert.deepEqual(await c.wrap('k', load), ['x'])
  assert.deepEqual(await c.wrap('k', load), ['x'])
  assert.equal(calls, 1)
  await assert.rejects(c.wrap('bad', async () => { throw new Error('down') }))
  assert.equal(c.get('bad'), undefined)
})

test('performance indexes are additive only', async () => {
  const { PERF_INDEXES } = await import('../server/db.js')
  assert.ok(PERF_INDEXES.length > 0)
  for (const sql of PERF_INDEXES) assert.match(sql, /^CREATE INDEX IF NOT EXISTS \w+ ON \w+ \(/)
})
