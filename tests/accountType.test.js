import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountTypeProblem } from '../server/accountType.js'

const empty = { role: 'student', school_id: null, organization_id: null, username: null, turns_13_on: null, parental_consent_status: null }

test('an empty student account can become a parent or event host', () => {
  assert.equal(accountTypeProblem(empty, 'parent', {}), null)
  assert.equal(accountTypeProblem(empty, 'volunteer', {}), null)
})

test('only student, parent and event host accounts switch, never to admin or school', () => {
  assert.ok(accountTypeProblem(empty, 'admin', {}))
  assert.ok(accountTypeProblem(empty, 'school', {}))
  assert.ok(accountTypeProblem({ ...empty, role: 'school' }, 'parent', {}))
  assert.ok(accountTypeProblem(empty, 'student', {}))
})

test('an account with anything in it stays as it is', () => {
  assert.ok(accountTypeProblem(empty, 'parent', { logs: 1 }))
  assert.ok(accountTypeProblem(empty, 'parent', { links: 1 }))
  assert.ok(accountTypeProblem(empty, 'parent', { signups: 1 }))
  assert.ok(accountTypeProblem({ ...empty, role: 'volunteer' }, 'parent', { tasks: 2 }))
  assert.ok(accountTypeProblem({ ...empty, school_id: 's1' }, 'parent', {}))
})

test('children are never switched', () => {
  assert.ok(accountTypeProblem({ ...empty, username: 'leo' }, 'parent', {}))
  assert.ok(accountTypeProblem({ ...empty, parental_consent_status: 'pending' }, 'parent', {}))
  assert.ok(accountTypeProblem({ ...empty, turns_13_on: '2099-01-01' }, 'parent', {}, new Date('2026-12-21')))
  assert.equal(accountTypeProblem({ ...empty, turns_13_on: '2020-01-01' }, 'parent', {}, new Date('2026-12-21')), null)
})

test('an account switches once, and a child a parent approved never does', () => {
  assert.ok(accountTypeProblem({ ...empty, account_type_changed_at: '2026-12-21' }, 'student', {}))
  assert.ok(accountTypeProblem({ ...empty, parental_consent_status: 'approved' }, 'parent', {}))
})
