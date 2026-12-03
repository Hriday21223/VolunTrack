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

test('pictures must really be JPEG, PNG or WebP, and small enough', async () => {
  const { parseImage, MAX_IMAGE_BYTES } = await import('../server/routes/helpDesk.js')
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])
  const url = (type, buf) => `data:${type};base64,${buf.toString('base64')}`
  assert.equal(parseImage(url('image/png', png)).type, 'image/png')
  assert.equal(parseImage(url('image/jpeg', jpeg)).buf.length, jpeg.length)
  assert.equal(parseImage(url('image/jpeg', png)), null, 'type must match the bytes')
  assert.equal(parseImage(url('image/svg+xml', png)), null, 'no SVG')
  assert.equal(parseImage(url('text/html', png)), null)
  assert.equal(parseImage('not a data url'), null)
  const huge = Buffer.concat([jpeg, Buffer.alloc(MAX_IMAGE_BYTES)])
  assert.equal(parseImage(url('image/jpeg', huge)), null, 'too big')
})
