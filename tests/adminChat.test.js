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

test('cleanGroupName squeezes spaces and caps the length', async () => {
  const { cleanGroupName, MAX_GROUP_NAME } = await import('../server/routes/adminChat.js')
  assert.equal(cleanGroupName('  Billing   team '), 'Billing team')
  assert.equal(cleanGroupName(''), null)
  assert.equal(cleanGroupName('x'.repeat(MAX_GROUP_NAME + 1)), null)
})
