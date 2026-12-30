import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanCode, CODE_RE, codeRolesValue, codeAllowsRole } from '../server/earlyAccess.js'

test('cleanCode uppercases and drops spaces', () => {
  assert.equal(cleanCode(' vt-ab 12 '), 'VT-AB12')
  assert.equal(cleanCode(null), '')
  assert.equal(cleanCode(undefined), '')
})

test('CODE_RE takes 4 to 24 letters, numbers or dashes', () => {
  assert.ok(CODE_RE.test('VT-ABC123'))
  assert.ok(CODE_RE.test('ABCD'))
  assert.ok(!CODE_RE.test('ABC'))
  assert.ok(!CODE_RE.test('A'.repeat(25)))
  assert.ok(!CODE_RE.test('AB_CD'))
})

test('codeRolesValue keeps one or more kinds, all three or any = NULL', () => {
  assert.equal(codeRolesValue(['student']), 'student')
  assert.equal(codeRolesValue(['parent', 'student']), 'student,parent')
  assert.equal(codeRolesValue('student'), 'student')
  assert.equal(codeRolesValue('any'), null)
  assert.equal(codeRolesValue(['student', 'parent', 'volunteer']), 'student,parent,volunteer')
  assert.equal(codeRolesValue(['student', 'parent', 'volunteer', 'club']), null)
  assert.equal(codeRolesValue(['club']), 'club')
  assert.equal(codeRolesValue(['school']), undefined)
  assert.equal(codeRolesValue([]), undefined)
  assert.equal(codeRolesValue(undefined), undefined)
})

test('codeAllowsRole matches any listed kind, NULL allows all', () => {
  assert.ok(codeAllowsRole('student,parent', 'parent'))
  assert.ok(!codeAllowsRole('student,parent', 'volunteer'))
  assert.ok(codeAllowsRole('student', 'student'))
  assert.ok(codeAllowsRole(null, 'volunteer'))
  assert.ok(!codeAllowsRole('student', ''))
})

test('signupLink opens the one account type a code is for', async () => {
  const { signupLink } = await import('../server/earlyAccess.js')
  assert.match(signupLink('VT-1', 'volunteer'), /\/register\/task-maker\?early=VT-1$/)
  assert.match(signupLink('VT-2', 'student'), /\/register\/student\?early=VT-2$/)
  assert.match(signupLink('VT-3', 'student,parent'), /\/register\?early=VT-3$/)
  assert.match(signupLink('VT-4', null), /\/register\?early=VT-4$/)
})
