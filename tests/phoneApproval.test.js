import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeChoices, judgeAnswer, tokenCanUsePhone } from '../server/phoneApproval.js'

test('three different two-digit choices, one of them the number', () => {
  for (let i = 0; i < 500; i++) {
    const { number, choices } = makeChoices()
    assert.equal(choices.length, 3)
    assert.equal(new Set(choices).size, 3)
    assert.ok(choices.includes(number))
    for (const n of choices) assert.ok(Number.isInteger(n) && n >= 10 && n <= 99)
  }
})

test('the real number is not always in the same place', () => {
  const places = new Set()
  for (let i = 0; i < 200; i++) {
    const { number, choices } = makeChoices()
    places.add(choices.indexOf(number))
  }
  assert.equal(places.size, 3)
})

test('only the right number approves; a wrong one or No denies', () => {
  assert.equal(judgeAnswer({ number: 47 }, 47), 'approved')
  assert.equal(judgeAnswer({ number: '47' }, 47), 'approved')
  assert.equal(judgeAnswer({ number: 12 }, 47), 'denied')
  assert.equal(judgeAnswer({ deny: true, number: 47 }, 47), 'denied')
  assert.equal(judgeAnswer({}, 47), null)
  assert.equal(judgeAnswer({ number: 'x' }, 47), null)
  assert.equal(judgeAnswer({ number: 4.7 }, 47), null)
})

test('only a sign-in temp token may use the phone', () => {
  assert.equal(tokenCanUsePhone({ sub: 'u', purpose: 'totp', signIn: true }), true)
  assert.equal(tokenCanUsePhone({ sub: 'u', purpose: 'totp' }), false)
  assert.equal(tokenCanUsePhone({ sub: 'u', signIn: true, forAction: 'parent-help' }), false)
  assert.equal(tokenCanUsePhone({ sub: 'u', signIn: true, syncEmail: true }), false)
  assert.equal(tokenCanUsePhone(null), false)
})
