import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPicks, readSets, readNewKey, stepsFor, pictureKeyUsable, pictureKeyUnlocks, PICTURE_COUNT, SET_SIZE, KEY_LENGTH, MAX_TRIES, LEGACY_SET } from '../server/pictureKey.js'
import { PICTURES, KEY_LENGTH as CLIENT_LENGTH, SET_SIZE as CLIENT_SET, newSteps } from '../src/lib/pictureKey.js'

test('the device and the server agree on the pictures', () => {
  assert.equal(PICTURES.length, PICTURE_COUNT)
  assert.equal(new Set(PICTURES).size, PICTURES.length, 'no picture twice')
  assert.equal(CLIENT_LENGTH, KEY_LENGTH)
  assert.equal(CLIENT_SET, SET_SIZE)
  assert.equal(MAX_TRIES, 10)
  // Keys made with the old 3 × 3 grid must keep meaning the same pictures.
  assert.deepEqual(PICTURES.slice(0, 9), ['🐶', '🍎', '🚀', '🌸', '⚽', '🎸', '🌈', '🐢', '🍕'])
})

test('readPicks takes 4 pictures in order, repeats allowed', () => {
  assert.equal(readPicks([3, 0, 7, 5]), '3-0-7-5')
  assert.equal(readPicks([49, 49, 10, 0]), '49-49-10-0')
  assert.notEqual(readPicks([0, 3, 7, 5]), readPicks([3, 0, 7, 5]))
  for (const bad of [null, 'x', [], [1, 2, 3], [1, 2, 3, 4, 5], [0, 1, 2, 50], [-1, 0, 1, 2], [0.5, 1, 2, 3], ['1', 2, 3, 4]]) {
    assert.equal(readPicks(bad), null, JSON.stringify(bad))
  }
})

test('new steps: 4 steps of 9 different pictures, and the server accepts them', () => {
  const steps = newSteps()
  assert.equal(steps.length, 4)
  for (const s of steps) { assert.equal(s.length, 9); assert.equal(new Set(s).size, 9) }
  assert.deepEqual(readSets(steps), steps)
  const picks = steps.map((s) => s[2])
  assert.deepEqual(readNewKey(picks, steps), { key: picks.join('-'), sets: steps })
})

test('readNewKey refuses a pick that is not in its step', () => {
  const steps = [[0, 1, 2, 3, 4, 5, 6, 7, 8], [9, 10, 11, 12, 13, 14, 15, 16, 17], [0, 1, 2, 3, 4, 5, 6, 7, 8], [40, 41, 42, 43, 44, 45, 46, 47, 48]]
  assert.equal(readNewKey([0, 9, 0, 40], steps).key, '0-9-0-40')
  assert.equal(readNewKey([9, 9, 0, 40], steps), null)
  assert.equal(readSets([[0, 0, 1, 2, 3, 4, 5, 6, 7], ...steps.slice(1)]), null, 'a step shows 9 different pictures')
  assert.equal(readSets(steps.slice(0, 3)), null)
})

test('an old app without steps makes the old kind of key', () => {
  assert.deepEqual(readNewKey([3, 0, 7, 5], undefined), { key: '3-0-7-5', sets: null })
  assert.equal(readNewKey([3, 3, 7, 5], undefined), null)
  assert.equal(readNewKey([3, 0, 7, 20], undefined), null)
})

test('old keys show the old 9 pictures in every step', () => {
  assert.deepEqual(stepsFor({ picture_key_sets: null }), [LEGACY_SET, LEGACY_SET, LEGACY_SET, LEGACY_SET])
  const steps = newSteps()
  assert.deepEqual(stepsFor({ picture_key_sets: steps }), steps)
  assert.deepEqual(stepsFor({ picture_key_sets: JSON.stringify(steps) }), steps)
})

test('any account with a picture key can unlock with it', () => {
  assert.equal(pictureKeyUnlocks({ picture_key_hash: 'h' }), true)
  assert.equal(pictureKeyUnlocks({ totp_enabled: true }), false)
})

test('at sign-in a picture key only backs up a passkey or authenticator', () => {
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h' }, false), false)
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h', totp_enabled: true }, false), true)
  assert.equal(pictureKeyUsable({ picture_key_hash: 'h' }, true), true)
  assert.equal(pictureKeyUsable({ totp_enabled: true }, true), false)
})
