import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codeFromName } from '../server/bookingAccount.js'
import { accountReadyEmail } from '../server/bookingEmails.js'
import { setupHash } from '../server/setupLink.js'

test('a school code made from any name is one the sign-up form would take', () => {
  for (const name of ['Lincoln High School', 'Éscuela José', 'PS 118', '第一中学', 'A', 'The Very Long Name Of A School In Texas']) {
    assert.match(codeFromName(name, 48213), /^[a-z]+-?\d{3,5}$/, name)
  }
  assert.equal(codeFromName('Lincoln High School', 48213), 'lhs-48213')
})

test('the email has the link, the days and the code, and escapes names', () => {
  const b = { adminName: 'Casey <Co>', guestName: 'Ana', guestEmail: 'ana@x.org', withName: 'Lincoln <High>', language: 'en' }
  const { html } = accountReadyEmail(b, { token: 'abc', days: 3, pin: 'lh-12345' })
  assert.match(html, /\/account-setup\?token=abc/)
  assert.match(html, /expires in 3 days/)
  assert.match(html, /lh-12345/)
  assert.match(html, /Lincoln &lt;High&gt;/)
  assert.doesNotMatch(html, /<High>|\{\w+\}/)
  assert.doesNotMatch(accountReadyEmail(b, { token: 'abc', days: 3 }).html, /school code/)
})

test('links already emailed to parents keep working', () => {
  assert.equal(setupHash('x'), '0923368e873564a89ce5ddc172a4e3059d358c46040c080de2096bed5ee14f55')
})
