import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emailKey } from '../server/requirements.js'

// Gmail aliases (Dec 21, 2026): one inbox, many addresses. The SQL email_key()
// in server/db.js follows the same rule.
test('Gmail dots, +tags and googlemail.com reach one inbox', () => {
  const real = 'alexrivera@gmail.com'
  for (const alias of ['alex.rivera@gmail.com', 'Alex.Rivera+school@Gmail.com', 'a.l.e.x.rivera+1@googlemail.com', ' alexrivera@gmail.com ']) {
    assert.equal(emailKey(alias), real, alias)
  }
})

test('other providers keep their dots but drop +tags', () => {
  assert.equal(emailKey('jo.smith+vt@outlook.com'), 'jo.smith@outlook.com')
  assert.notEqual(emailKey('jo.smith@outlook.com'), emailKey('josmith@outlook.com'))
})
