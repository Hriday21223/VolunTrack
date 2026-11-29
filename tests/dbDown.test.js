import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDatabaseDownError, noteDatabaseResult, databaseDown, databaseDownMiddleware, DATABASE_DOWN_MESSAGE } from '../server/dbDown.js'

test('connection failures count as the database being down; query bugs do not', () => {
  assert.equal(isDatabaseDownError(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })), true)
  assert.equal(isDatabaseDownError(new Error('Your account or project has exceeded the compute time quota. Upgrade your plan to increase limits.')), true)
  assert.equal(isDatabaseDownError(new Error('Connection terminated unexpectedly')), true)
  assert.equal(isDatabaseDownError(Object.assign(new Error('syntax error at or near "SELEC"'), { code: '42601' })), false)
  assert.equal(isDatabaseDownError(Object.assign(new Error('duplicate key'), { code: '23505' })), false)
})

function fakeRes() {
  const res = { statusCode: 200, headers: {}, sent: null }
  res.status = (c) => { res.statusCode = c; return res }
  res.set = (k, v) => { res.headers[k] = v; return res }
  res.json = (b) => { res.sent = b; return res }
  return res
}

test('a 5xx while the database is down becomes the maintenance 503', () => {
  noteDatabaseResult(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))
  assert.equal(databaseDown(), true)
  const res = fakeRes()
  databaseDownMiddleware({}, res, () => {})
  res.status(500).json({ error: 'Could not fetch tasks.' })
  assert.equal(res.statusCode, 503)
  assert.deepEqual(res.sent, { error: DATABASE_DOWN_MESSAGE, maintenance: true, databaseDown: true })
  assert.equal(res.headers['Retry-After'], '300')

  const ok = fakeRes()
  databaseDownMiddleware({}, ok, () => {})
  ok.status(400).json({ error: 'Bad input.' })
  assert.equal(ok.statusCode, 400)
})

test('one good query ends it, and a query bug never starts it', () => {
  noteDatabaseResult(null)
  assert.equal(databaseDown(), false)
  noteDatabaseResult(Object.assign(new Error('bad'), { code: '42601' }))
  assert.equal(databaseDown(), false)
  const res = fakeRes()
  databaseDownMiddleware({}, res, () => {})
  res.status(500).json({ error: 'Could not fetch tasks.' })
  assert.equal(res.statusCode, 500)
})
