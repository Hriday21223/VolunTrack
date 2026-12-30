import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FEATURES, isFeatureOn, resolveFeatures, featuresFor, applySwitchChanges, applyAdminChanges,
} from '../server/featureSwitches.js'

const K = 'sample_switch'

test('registry entries are well formed and alphabetical', () => {
  const keys = Object.keys(FEATURES)
  assert.deepEqual(keys, [...keys].sort())
  for (const [key, f] of Object.entries(FEATURES)) {
    assert.match(key, /^[a-z][a-z0-9_]*$/)
    assert.equal(typeof f.label, 'string')
    assert.equal(typeof f.description, 'string')
    assert.ok(Array.isArray(f.scope) && f.scope.length > 0)
    for (const s of f.scope) assert.ok(['school', 'org', 'organizer'].includes(s))
    assert.equal(typeof f.defaultOn, 'boolean')
  }
})

test('unknown keys are off', () => {
  assert.equal(isFeatureOn('nope', { schoolSwitches: { nope: true } }), false)
  assert.equal(isFeatureOn('__proto__', {}), false)
  assert.equal(isFeatureOn('constructor', { schoolSwitches: { constructor: true } }), false)
})

test('falls back to the default', () => {
  assert.equal(isFeatureOn(K), FEATURES[K].defaultOn)
  assert.equal(isFeatureOn(K, {}), false)
})

test('org choice beats the default; school choice beats the org', () => {
  assert.equal(isFeatureOn(K, { orgSwitches: { [K]: true } }), true)
  assert.equal(isFeatureOn(K, { orgSwitches: { [K]: true }, schoolSwitches: { [K]: false } }), false)
  assert.equal(isFeatureOn(K, { orgSwitches: { [K]: false }, schoolSwitches: { [K]: true } }), true)
})

test('a Task Maker\'s own choice counts', () => {
  assert.equal(isFeatureOn(K, { organizerSwitches: { [K]: true } }), true)
  assert.equal(isFeatureOn(K, { organizerSwitches: { [K]: true }, schoolSwitches: { [K]: false } }), false)
})

test('admin global off wins over everything', () => {
  const ctx = { adminOff: { [K]: true }, schoolSwitches: { [K]: true }, orgSwitches: { [K]: true }, organizerSwitches: { [K]: true } }
  assert.equal(isFeatureOn(K, ctx), false)
  assert.equal(isFeatureOn(K, { adminOff: { [K]: false }, schoolSwitches: { [K]: true } }), true)
})

test('non-boolean stored values are ignored', () => {
  assert.equal(isFeatureOn(K, { schoolSwitches: { [K]: 'yes' }, orgSwitches: { [K]: true } }), true)
})

test('a level outside the feature scope is ignored', () => {
  const saved = FEATURES.zz_test_only
  FEATURES.zz_test_only = { label: 'x', description: 'x', scope: ['org'], defaultOn: false }
  try {
    assert.equal(isFeatureOn('zz_test_only', { schoolSwitches: { zz_test_only: true } }), false)
    assert.equal(isFeatureOn('zz_test_only', { orgSwitches: { zz_test_only: true } }), true)
    assert.equal(applySwitchChanges({}, { zz_test_only: true }, 'school').error.includes("can't be switched"), true)
    assert.ok(applySwitchChanges({}, { zz_test_only: true }, 'org').switches.zz_test_only)
  } finally {
    if (saved === undefined) delete FEATURES.zz_test_only
  }
})

test('resolveFeatures covers every key; featuresFor hides hidden ones', () => {
  assert.deepEqual(Object.keys(resolveFeatures()), Object.keys(FEATURES))
  assert.ok(!featuresFor('school').some((f) => f.key === K))
  assert.ok(featuresFor('school', { includeHidden: true }).some((f) => f.key === K))
})

test('applySwitchChanges validates and merges', () => {
  assert.ok(applySwitchChanges({}, null, 'school').error)
  assert.ok(applySwitchChanges({}, [], 'school').error)
  assert.ok(applySwitchChanges({}, {}, 'school').error)
  assert.ok(applySwitchChanges({}, { bogus: true }, 'school').error)
  assert.ok(applySwitchChanges({}, { [K]: 'on' }, 'school').error)
  assert.deepEqual(applySwitchChanges({ gone_feature: true }, { [K]: true }, 'school'), { switches: { [K]: true }, changed: [K] })
  assert.deepEqual(applySwitchChanges({ [K]: true }, { [K]: null }, 'org').switches, {})
})

test('applyAdminChanges keeps a kill list', () => {
  assert.deepEqual(applyAdminChanges({}, { [K]: false }).off, { [K]: true })
  assert.deepEqual(applyAdminChanges({ [K]: true }, { [K]: true }).off, {})
  assert.deepEqual(applyAdminChanges({ [K]: true }, { [K]: null }).off, {})
  assert.ok(applyAdminChanges({}, { nope: false }).error)
})

test('an adminOnly feature is decided by the admin kill switch alone (#1805)', () => {
  FEATURES.zz_admin_only = { label: 'x', description: 'x', scope: ['school'], defaultOn: true, adminOnly: true }
  try {
    assert.equal(isFeatureOn('zz_admin_only', { schoolSwitches: { zz_admin_only: false } }), true)
    assert.equal(isFeatureOn('zz_admin_only', { adminOff: { zz_admin_only: true } }), false)
    assert.ok(!featuresFor('school').some((f) => f.key === 'zz_admin_only'))
    assert.ok(featuresFor('admin').some((f) => f.key === 'zz_admin_only'))
    assert.ok(applySwitchChanges(null, { zz_admin_only: false }, 'school').error)
  } finally {
    delete FEATURES.zz_admin_only
  }
})
