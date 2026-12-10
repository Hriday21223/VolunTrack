import test from 'node:test'
import assert from 'node:assert/strict'
import { renewalDueSql } from '../server/renewalsDue.js'

test('renewals due: schools skip clubs and organization-paid schools; both count unpaid invoices', () => {
  const s = renewalDueSql('s', 'school')
  assert.match(s, /s\.plan IS DISTINCT FROM 'club'/)
  assert.match(s, /s\.organization_id IS NULL/)
  assert.match(s, /i\.entity_type = 'school'/)
  const o = renewalDueSql('o', 'organization')
  assert.doesNotMatch(o, /plan/)
  assert.match(o, /i\.entity_type = 'organization'/)
  assert.throws(() => renewalDueSql('x; DROP', 'school'))
})
