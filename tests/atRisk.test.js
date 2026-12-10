import test from 'node:test'
import assert from 'node:assert/strict'
import { atRiskSql, lastActiveSql, QUIET_DAYS } from '../server/atRisk.js'

test('at risk: paying only, quiet on hours, sign-ins and new students', () => {
  const s = atRiskSql('s', 'school')
  assert.equal(QUIET_DAYS, 30)
  assert.match(s, /s\.payment_status = 'paid'/)
  assert.match(s, /s\.plan IS DISTINCT FROM 'club'/)
  assert.match(s, /s\.organization_id IS NULL/)
  assert.match(s, /trial_ends_at IS NULL/)
  assert.match(s, /NOT ILIKE '%@test\.com'/)
  assert.match(s, /FROM logs l/)
  assert.match(s, /last_active_at >/)
  assert.match(s, /u\.role = 'student' AND u\.created_at >/)
  const o = atRiskSql('o', 'organization')
  assert.doesNotMatch(o, /plan/)
  assert.match(o, /u\.organization_id = o\.id OR u\.school_id IN/)
  assert.match(lastActiveSql('o', 'organization'), /MAX\(u\.last_active_at\)/)
  assert.throws(() => atRiskSql('x; DROP', 'school'))
  assert.throws(() => lastActiveSql('s', 'nope'))
})
