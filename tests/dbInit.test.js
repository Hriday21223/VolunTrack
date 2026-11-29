import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initDatabaseWithRetry } from '../server/dbInit.js'

const quiet = { log() {}, error() {} }

test('works first time: no retry, onReady not needed', async () => {
  let ready = 0
  const scheduled = []
  const ok = await initDatabaseWithRetry({ init: async () => {}, onReady: () => { ready++ }, schedule: (fn, ms) => scheduled.push(ms), log: quiet })
  assert.equal(ok, true)
  assert.equal(ready, 0)
  assert.deepEqual(scheduled, [])
})

test('database down: retries with growing waits until it works, then onReady', async () => {
  let calls = 0
  let ready = 0
  const waits = []
  const queue = []
  const init = async () => {
    calls++
    if (calls < 4) throw new Error('Your account or project has exceeded the quota. Upgrade your plan to increase limits.')
  }
  await initDatabaseWithRetry({ init, onReady: () => { ready++ }, delays: [1, 2, 3], schedule: (fn, ms) => { waits.push(ms); queue.push(fn) }, log: quiet })
  while (queue.length) await queue.shift()()
  assert.equal(calls, 4)
  assert.deepEqual(waits, [1, 2, 3])
  assert.equal(ready, 1)
})

test('a bug in the set-up is not retried', async () => {
  const waits = []
  const ok = await initDatabaseWithRetry({ init: async () => { throw new Error('syntax error at or near "TABL"') }, schedule: (fn, ms) => waits.push(ms), log: quiet })
  assert.equal(ok, false)
  assert.deepEqual(waits, [])
})
