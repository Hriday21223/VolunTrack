import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanSignerName, cleanReason, newCode, codeHash, withdrawHash, ipFingerprint, maskEmail,
  needsEmailCode, signoffFlags, signoffNote,
} from '../server/signoffChecks.js'

test('signer name needs a letter and two characters', () => {
  assert.equal(cleanSignerName('  Jane   Doe '), 'Jane Doe')
  assert.equal(cleanSignerName('J'), null)
  assert.equal(cleanSignerName('12345'), null)
  assert.equal(cleanSignerName(''), null)
  assert.equal(cleanSignerName('José Ñ'), 'José Ñ')
})

test('reason is trimmed and capped', () => {
  assert.equal(cleanReason('  '), null)
  assert.equal(cleanReason('x'.repeat(400)).length, 300)
})

test('codes are six digits and hashed with the link', () => {
  for (let i = 0; i < 50; i++) assert.match(newCode(), /^\d{6}$/)
  assert.equal(codeHash('t', '123456'), codeHash('t', '123 456'))
  assert.notEqual(codeHash('t', '123456'), codeHash('u', '123456'))
  assert.notEqual(withdrawHash('t'), codeHash('t', ''))
})

test('network fingerprint compares without storing the address', () => {
  assert.equal(ipFingerprint('1.2.3.4', 's'), ipFingerprint('::ffff:1.2.3.4', 's'))
  assert.notEqual(ipFingerprint('1.2.3.4', 's'), ipFingerprint('1.2.3.5', 's'))
  assert.equal(ipFingerprint('', 's'), null)
  assert.ok(!ipFingerprint('1.2.3.4', 's').includes('1.2.3.4'))
})

test('masked email', () => {
  assert.equal(maskEmail('jane@school.org'), 'j***@school.org')
  assert.equal(maskEmail('bad'), '')
})

test('only links the student sent need the emailed code', () => {
  assert.equal(needsEmailCode({ delivery: 'student' }), true)
  assert.equal(needsEmailCode({ delivery: 'student', email_confirmed_at: new Date() }), false)
  assert.equal(needsEmailCode({ delivery: 'voluntrack' }), false)
})

test('flags', () => {
  const createdAt = new Date('2026-12-01T10:00:00Z')
  assert.deepEqual(signoffFlags({ requestIp: 'a', signerIp: 'a', createdAt, signedAt: new Date('2026-12-01T10:01:00Z'), signerName: 'sam lee', studentName: 'Sam  Lee' }),
    ['same_network', 'signed_fast', 'student_name'])
  assert.deepEqual(signoffFlags({ requestIp: 'a', signerIp: 'b', createdAt, signedAt: new Date('2026-12-02T10:00:00Z'), signerName: 'Ms. Ortiz', studentName: 'Sam Lee' }), [])
  assert.deepEqual(signoffFlags({ requestIp: null, signerIp: null, createdAt: null, signerName: null, studentName: 'x' }), [])
})

test('approval history note', () => {
  assert.equal(signoffNote({ signerName: 'Ms. Ortiz', emailConfirmed: true, flags: ['signed_fast'] }),
    'Signed as Ms. Ortiz · email code confirmed · Worth a look: signed within 2 minutes of the request')
  assert.equal(signoffNote({}), null)
  assert.equal(signoffNote({ reason: 'Only 2 hours' }), 'Reason: Only 2 hours')
})
