import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateAvatar, AVATAR_MAX_CHARS } from '../server/avatar.js'

test('profile picture: empty clears it', () => {
  assert.equal(validateAvatar(''), null)
  assert.equal(validateAvatar(null), null)
})

test('profile picture: a small JPEG/PNG/WebP data URL is kept', () => {
  for (const type of ['jpeg', 'png', 'webp']) {
    const url = `data:image/${type};base64,/9j/4AAQSkZJRg==`
    assert.equal(validateAvatar(url), url)
  }
})

test('profile picture: anything else is refused', () => {
  assert.equal(validateAvatar('https://example.com/a.jpg'), false)
  assert.equal(validateAvatar('data:image/svg+xml;base64,PHN2Zz4='), false)
  assert.equal(validateAvatar('data:text/html;base64,PGI+'), false)
  assert.equal(validateAvatar('data:image/jpeg;base64,abc"><script>'), false)
  assert.equal(validateAvatar(42), false)
  assert.equal(validateAvatar(`data:image/jpeg;base64,${'A'.repeat(AVATAR_MAX_CHARS)}`), false)
})
