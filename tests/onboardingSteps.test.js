// Getting-started checklist (#1805): steps per kind of account.
import test from 'node:test'
import assert from 'node:assert/strict'
import { onboardingSteps } from '../server/onboardingSteps.js'

const ids = (s) => s.map((x) => x.id)

test('a new school starts with nothing done', () => {
  const s = onboardingSteps('school', {})
  assert.deepEqual(ids(s), ['school_contact', 'school_rules', 'school_students', 'school_helper', 'school_hours'])
  assert.ok(s.every((x) => !x.done))
})

test('a co-adviser is not asked to add a co-adviser', () => {
  assert.ok(!ids(onboardingSteps('school_staff', {})).includes('school_helper'))
})

test('facts tick steps off', () => {
  const s = onboardingSteps('school', { contactEmail: 'a@b.org', hasRequirements: true, students: 3, staff: 1, approvedLogs: 2 })
  assert.ok(s.every((x) => x.done))
  const tm = onboardingSteps('volunteer', { profileAbout: 'We clean parks', tasks: 1, signups: 0 })
  assert.deepEqual(tm.map((x) => x.done), [true, true, false])
  const org = onboardingSteps('org', { schools: 2 })
  assert.deepEqual(org.map((x) => x.done), [false, true, false])
})

test('other roles get no list', () => {
  assert.deepEqual(onboardingSteps('student', {}), [])
  assert.deepEqual(onboardingSteps('admin', {}), [])
})
