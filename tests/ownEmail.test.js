import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isOwnEmail } from '../server/requirements.js'

test('a student can’t use their own email as the supervisor', () => {
  assert.equal(isOwnEmail('ana@school.org', 'ana@school.org'), true)
  assert.equal(isOwnEmail(' ANA@School.org ', 'ana@school.org'), true)
  assert.equal(isOwnEmail('ana+hours@school.org', 'ana@school.org'), true)
  assert.equal(isOwnEmail('a.n.a@gmail.com', 'ana@gmail.com'), true)
  assert.equal(isOwnEmail('ana@googlemail.com', 'ana@gmail.com'), true)
})

test('a real supervisor’s email is fine', () => {
  assert.equal(isOwnEmail('johnson@school.org', 'ana@school.org'), false)
  assert.equal(isOwnEmail('a.na@school.org', 'ana@school.org'), false) // dots only ignored for Gmail
  assert.equal(isOwnEmail('', 'ana@school.org'), false)
  assert.equal(isOwnEmail('ana@school.org', ''), false)
})

test('a linked parent’s email can’t be the supervisor either (#1095)', async () => {
  const { isParentEmail } = await import('../server/requirements.js')
  assert.equal(isParentEmail('Mom@Gmail.com', ['m.o.m@gmail.com']), true)
  assert.equal(isParentEmail('dad+x@home.org', ['', null, 'dad@home.org']), true)
  assert.equal(isParentEmail('coach@club.org', ['dad@home.org']), false)
  assert.equal(isParentEmail('', ['dad@home.org']), false)
  assert.equal(isParentEmail('coach@club.org', []), false)
})

test('the day an under-13 student turns 13 (#1103)', async () => {
  const { turns13On } = await import('../server/ageRules.js')
  assert.equal(turns13On('2015-06-20'), '2028-06-20')
  assert.equal(turns13On('2016-02-29'), '2029-03-01')
  assert.equal(turns13On('nope'), null)
})
