// Live help desk (#1128): what the public chat routes accept.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanText, cleanName, cleanPage, MAX_BODY, MAX_NAME } from '../server/routes/helpDesk.js'

test('messages are trimmed, and empty or too long ones refused', () => {
  assert.equal(cleanText('  hi there \r\n', MAX_BODY), 'hi there')
  assert.equal(cleanText('   ', MAX_BODY), null)
  assert.equal(cleanText(undefined, MAX_BODY), null)
  assert.equal(cleanText('x'.repeat(MAX_BODY + 1), MAX_BODY), null)
  assert.equal(cleanText('x'.repeat(MAX_BODY), MAX_BODY).length, MAX_BODY)
})

test('names collapse spaces and have a limit', () => {
  assert.equal(cleanName('  Maya   Patel '), 'Maya Patel')
  assert.equal(cleanName(''), null)
  assert.equal(cleanName('x'.repeat(MAX_NAME + 1)), null)
})

test('the page is a path on our site only, without its query', () => {
  assert.equal(cleanPage('/log?shift=1#x'), '/log')
  assert.equal(cleanPage('/school/dashboard/students'), '/school/dashboard/students')
  assert.equal(cleanPage('https://evil.example/'), null)
  assert.equal(cleanPage('//evil.example'), null)
  assert.equal(cleanPage('/<script>'), null)
  assert.equal(cleanPage(null), null)
})
