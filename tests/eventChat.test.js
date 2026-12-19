import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanBody, shortName, permissionsFor, MAX_MESSAGE } from '../server/eventChat.js'

test('volunteers are shown by first name and last initial', () => {
  assert.equal(shortName('Maya Kapoor'), 'Maya K.')
  assert.equal(shortName('  ana maria  lopez '), 'ana L.')
  assert.equal(shortName('Cher'), 'Cher')
  assert.equal(shortName(''), 'Volunteer')
  assert.equal(shortName(null), 'Volunteer')
})

test('messages are trimmed and limited', () => {
  assert.equal(cleanBody('  hi \r\n there ').body, 'hi \n there')
  assert.equal(cleanBody('a\n\n\n\nb').body, 'a\n\nb')
  assert.ok(cleanBody('   ').error)
  assert.ok(cleanBody(123).error)
  assert.ok(cleanBody('x'.repeat(MAX_MESSAGE + 1)).error)
  assert.equal(cleanBody('x'.repeat(MAX_MESSAGE)).body.length, MAX_MESSAGE)
})

test('who can read, write and moderate', () => {
  assert.deepEqual(permissionsFor('host'), { read: true, post: true, moderate: true })
  assert.deepEqual(permissionsFor('volunteer'), { read: true, post: true, moderate: false })
  assert.deepEqual(permissionsFor('parent'), { read: true, post: false, moderate: false })
  assert.deepEqual(permissionsFor(null), { read: false, post: false, moderate: false })
  // A closed-out event has no chat; a suspended account reads but can't post.
  assert.equal(permissionsFor('host', { closed: true }).read, false)
  assert.equal(permissionsFor('volunteer', { suspended: true }).post, false)
  assert.equal(permissionsFor('volunteer', { suspended: true }).read, true)
})
