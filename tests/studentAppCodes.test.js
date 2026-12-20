import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateAppCode, appCodeFrom, hashAppCode, readAppCodeLabel, APP_CODE_ALPHABET } from '../server/studentAppCodes.js'
import { appCodeFrom as clientAppCodeFrom } from '../src/lib/tenant.js'

test('generated codes are XXXX-XXXX from the clear alphabet', () => {
  for (let i = 0; i < 200; i += 1) {
    const c = generateAppCode()
    assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    for (const ch of c.replace('-', '')) assert.ok(APP_CODE_ALPHABET.includes(ch))
  }
})

test('typed codes are read however they are written', () => {
  assert.equal(appCodeFrom('abcd-efgh'), 'ABCDEFGH')
  assert.equal(appCodeFrom(' ab cd ef gh '), 'ABCDEFGH')
  assert.equal(appCodeFrom('demo-1239'), null) // has a 1: a school code
  assert.equal(appCodeFrom('ABCDEFG'), null)
  assert.equal(appCodeFrom('ABCDEFGO'), null) // O is never used
  assert.equal(appCodeFrom(null), null)
})

test('the app reads codes the same way as the server', () => {
  for (const t of ['abcd-efgh', 'demo-1239', 'ABCDEFGO', ' wxyz 2345 ', 'ab']) assert.equal(clientAppCodeFrom(t), appCodeFrom(t))
})

test('hash is stable and differs per code', () => {
  assert.equal(hashAppCode('ABCDEFGH'), hashAppCode('ABCDEFGH'))
  assert.notEqual(hashAppCode('ABCDEFGH'), hashAppCode('ABCDEFGJ'))
})

test('label is optional and capped', () => {
  assert.deepEqual(readAppCodeLabel('  Sam   Lee '), { label: 'Sam Lee' })
  assert.deepEqual(readAppCodeLabel(''), { label: null })
  assert.ok(readAppCodeLabel('x'.repeat(81)).error)
})
