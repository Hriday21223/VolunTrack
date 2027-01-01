import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPicks, pictureKeyUsable, PICTURE_COUNT, KEY_LENGTH, MAX_TRIES } from '../server/pictureKey.js'
import { PICTURES, KEY_LENGTH as CLIENT_LENGTH } from '../src/lib/pictureKey.js'

test('the device and the server agree on the pictures', () => {
  assert.equal(PICTURES.length, PICTURE_COUNT)
  assert.equal(CLIENT_LENGTH, KEY_LENGTH)
  assert.equal(PICTURE_COUNT, 9)
  assert.equal(MAX_TRIES, 10)
})

test('readPicks takes 4 different pictures in order', () => {
  assert.equal(readPicks([3, 0, 7, 5]), '3-0-7-5')
  assert.notEqual(readPicks([0, 3, 7, 5]), readPicks([3, 0, 7, 5]))
})

test('readPicks refuses anything else', () => {
  for (const bad of [null, 'x', [], [1, 2, 3], [1, 2, 3, 4, 5], [1, 1, 2, 3], [0, 1, 2, 9], [-1, 0, 1, 2], [0.5, 1, 2, 3], ['1', 2, 3, 4]]) {
    assert.equal(readPicks(bad), null, JSON.stringify(bad))
  }
})

test('a picture key only backs up a passkey or authenticator', () => {
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h' }, false), false)
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h', totp_enabled: true }, false), true)
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h' }, true), true)
  assert.equal(pictureKeyUsable({ totp_enabled: true }, true), false)
})
