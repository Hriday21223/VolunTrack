import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanCode, CODE_RE } from '../server/earlyAccess.js'

test('cleanCode uppercases and drops spaces', () => {
  assert.equal(cleanCode(' vt-ab 12 '), 'VT-AB12')
  assert.equal(cleanCode(null), '')
  assert.equal(cleanCode(undefined), '')
})

test('CODE_RE takes 4 to 24 letters, numbers or dashes', () => {
  assert.ok(CODE_RE.test('VT-ABC123'))
  assert.ok(CODE_RE.test('ABCD'))
  assert.ok(!CODE_RE.test('ABC'))
  assert.ok(!CODE_RE.test('A'.repeat(25)))
  assert.ok(!CODE_RE.test('AB_CD'))
})
