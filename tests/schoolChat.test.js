import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanBody, MAX_MESSAGE, KEEP_DAYS } from '../server/routes/schoolChat.js'
import { studentIdMatches } from '../server/inactiveAccounts.js'
import { normalizePolicy } from '../server/requirements.js'

// Messages with your school + school ID number (#1174).

test('school chat: a message is trimmed and has a length limit', () => {
  assert.deepEqual(cleanBody('  hi there \r\n'), { body: 'hi there' })
  assert.ok(cleanBody('   ').error)
  assert.ok(cleanBody(null).error)
  assert.ok(cleanBody({ x: 1 }).error)
  assert.equal(cleanBody('a'.repeat(MAX_MESSAGE)).body.length, MAX_MESSAGE)
  assert.ok(cleanBody('a'.repeat(MAX_MESSAGE + 1)).error)
  assert.equal(KEEP_DAYS, 365)
})

test('school ID number: matched ignoring case, spaces and dashes', () => {
  assert.equal(studentIdMatches('AB-123 45', 'ab12345'), true)
  assert.equal(studentIdMatches('AB12345', 'AB12346'), false)
  assert.equal(studentIdMatches('AB12345', ''), false)
  // Nothing saved: nothing to check.
  assert.equal(studentIdMatches('', 'anything'), true)
  assert.equal(studentIdMatches(null, ''), true)
})

test('requirements: a school can ask for the school ID number at join', () => {
  assert.equal(normalizePolicy({ signIn: {} }).signIn.requireStudentId, false)
  assert.equal(normalizePolicy({ signIn: { requireStudentId: true } }).signIn.requireStudentId, true)
  assert.equal(normalizePolicy({ signIn: { requireStudentId: 'yes' } }).signIn.requireStudentId, false)
})
