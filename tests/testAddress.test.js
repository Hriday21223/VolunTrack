import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTestAddress } from '../server/inputSafety.js'

test('@test.com fixtures are recognised, other addresses are not', () => {
  assert.equal(isTestAddress('student@test.com'), true)
  assert.equal(isTestAddress('Una.Test@TEST.COM'), true)
  assert.equal(isTestAddress('a@test.com '), true)
  assert.equal(isTestAddress('karnatamhriday@gmail.com'), false)
  assert.equal(isTestAddress('a@test.com.evil.org'), false)
  assert.equal(isTestAddress('a@nottest.com'), false)
  assert.equal(isTestAddress(null), false)
})
