import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bodyKey, RISKY, resolveChoices, riskyList } from '../server/approvals.js'

test('owner approval: the same body in any key order matches, a changed one does not', () => {
  assert.equal(bodyKey({ a: 1, b: { c: 2, d: 3 } }), bodyKey({ b: { d: 3, c: 2 }, a: 1 }))
  assert.equal(bodyKey(undefined), bodyKey({}))
  assert.notEqual(bodyKey({ email: 'a@x.com' }), bodyKey({ email: 'b@x.com' }))
})

test('owner approval: turning maintenance off never needs it, turning it on does', () => {
  assert.equal(RISKY['maintenance.on'].when({ body: { on: false } }), false)
  assert.equal(RISKY['maintenance.on'].when({ body: { on: true } }), true)
})

test('owner approval: only voiding an invoice, marking paid/unpaid and suspending wait, not the rest of those routes', () => {
  assert.equal(RISKY['invoice.void'].when({ body: { status: 'void' } }), true)
  assert.equal(RISKY['invoice.void'].when({ body: { status: 'paid' } }), false)
  assert.equal(RISKY['school.payment'].when({ body: { status: 'rejected' } }), false)
  assert.equal(RISKY['school.payment'].when({ body: { status: 'unpaid' } }), true)
  assert.equal(RISKY['report.suspend'].when({ body: { action: 'dismiss' } }), false)
  assert.equal(RISKY['report.suspend'].when({ body: { action: 'suspend' } }), true)
})

test('owner approval: the owner’s choices win, anything not chosen keeps its starting choice', () => {
  const start = resolveChoices(null)
  for (const [kind, r] of Object.entries(RISKY)) assert.equal(start[kind], r.on)
  // The five from #1166 start on, so nothing changed for anyone by adding the picker.
  for (const k of ['maintenance.on', 'organization.delete', 'school.delete', 'user.email', 'user.two-step-off']) assert.equal(start[k], true)
  const picked = resolveChoices({ 'school.delete': false, 'inbox.delete': true, 'made.up': true, 'user.email': 'yes' })
  assert.equal(picked['school.delete'], false)
  assert.equal(picked['inbox.delete'], true)
  assert.equal(picked['user.email'], true)
  assert.equal('made.up' in picked, false)
})

test('owner approval: every action has a group, a label and a description', () => {
  for (const a of riskyList(resolveChoices(null))) {
    assert.ok(a.group && a.label, a.kind)
    assert.equal(typeof RISKY[a.kind].describe, 'function', a.kind)
  }
})
