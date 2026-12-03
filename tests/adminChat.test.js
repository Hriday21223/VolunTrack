import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanBody, MAX_BODY } from '../server/routes/adminChat.js'

test('cleanBody trims and keeps line breaks', () => {
  assert.equal(cleanBody('  hi\r\nthere  '), 'hi\nthere')
})

test('cleanBody refuses empty and too-long messages', () => {
  assert.equal(cleanBody('   '), null)
  assert.equal(cleanBody(undefined), null)
  assert.equal(cleanBody('x'.repeat(MAX_BODY + 1)), null)
  assert.equal(cleanBody('x'.repeat(MAX_BODY)).length, MAX_BODY)
})
