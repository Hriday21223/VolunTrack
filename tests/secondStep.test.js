// Every way in asks for the account's second step (#1820): the rules for the
// sign-ins that never see a password (Google / Apple and the single-use code
// traded at /api/auth/sso/exchange).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  hasSecondStepOn, socialSignInRefusal, codeExchangeRefusal,
  SOCIAL_TWO_STEP, SOCIAL_EXISTS, SOCIAL_SCHOOL,
} from '../server/secondStep.js'

const student = { role: 'student', auth_provider: 'password', totp_enabled: false, email_otp_enabled: false }

test('hasSecondStepOn: authenticator, emailed codes or a passkey', () => {
  assert.equal(hasSecondStepOn(student), false)
  assert.equal(hasSecondStepOn({ ...student, totp_enabled: true }), true)
  assert.equal(hasSecondStepOn({ ...student, email_otp_enabled: true }), true)
  assert.equal(hasSecondStepOn(student, { hasPasskey: true }), true)
  assert.equal(hasSecondStepOn(null), false)
})

test('Google / Apple: an account with no second step signs in', () => {
  for (const role of ['student', 'volunteer', 'parent']) {
    assert.equal(socialSignInRefusal({ ...student, role }), null)
  }
})

test('Google / Apple: any second step sends the account to its password', () => {
  assert.equal(socialSignInRefusal({ ...student, totp_enabled: true }), SOCIAL_TWO_STEP)
  assert.equal(socialSignInRefusal({ ...student, email_otp_enabled: true }), SOCIAL_TWO_STEP)
  assert.equal(socialSignInRefusal(student, { hasPasskey: true }), SOCIAL_TWO_STEP)
  // Linking by email answers "already exists" instead.
  assert.equal(socialSignInRefusal({ ...student, totp_enabled: true }, { linking: true }), SOCIAL_EXISTS)
})

test('Google / Apple: never for school, staff, organization or admin accounts', () => {
  for (const role of ['school', 'school_staff', 'org', 'admin']) {
    assert.equal(socialSignInRefusal({ ...student, role }), SOCIAL_TWO_STEP)
    assert.equal(socialSignInRefusal({ ...student, role }, { linking: true }), SOCIAL_EXISTS)
  }
})

test('Google / Apple: never around a school SSO sign-in', () => {
  assert.equal(socialSignInRefusal({ ...student, auth_provider: 'sso' }), SOCIAL_SCHOOL)
  assert.equal(socialSignInRefusal({ ...student, auth_provider: 'sso' }, { linking: true }), SOCIAL_SCHOOL)
})

test('code exchange: school SSO accounts leave the second step to their school', () => {
  const sso = { ...student, auth_provider: 'sso', totp_enabled: true }
  assert.equal(codeExchangeRefusal(sso), null)
  assert.equal(codeExchangeRefusal({ ...sso, role: 'school_staff' }, { hasPasskey: true }), null)
})

test('code exchange: a Google / Apple code is checked again', () => {
  assert.equal(codeExchangeRefusal(student), null)
  assert.equal(codeExchangeRefusal({ ...student, totp_enabled: true }), SOCIAL_TWO_STEP)
  assert.equal(codeExchangeRefusal({ ...student, email_otp_enabled: true }), SOCIAL_TWO_STEP)
  assert.equal(codeExchangeRefusal(student, { hasPasskey: true }), SOCIAL_TWO_STEP)
  assert.equal(codeExchangeRefusal({ ...student, role: 'admin' }), SOCIAL_TWO_STEP)
  assert.equal(codeExchangeRefusal(null), SOCIAL_TWO_STEP)
})
