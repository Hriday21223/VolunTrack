import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLUB_LEADER_ONLY_MESSAGE, readClubLeaderChoice, studentMayPostTasks } from '../src/lib/clubLeader.js'
import { translateError } from '../server/errorStrings.js'

test('Task Makers, organizations and school staff always may post', () => {
  for (const role of ['volunteer', 'org', 'school', 'school_staff', 'admin']) {
    assert.equal(studentMayPostTasks({ role }), true, role)
  }
})

test('a student needs to be a club leader', () => {
  assert.equal(studentMayPostTasks({ role: 'student' }), false)
  assert.equal(studentMayPostTasks({ role: 'student', clubLeader: false, postedBefore: false }), false)
  assert.equal(studentMayPostTasks({ role: 'student', clubLeader: true }), true)
})

test('a student who already ran events keeps posting', () => {
  assert.equal(studentMayPostTasks({ role: 'student', postedBefore: true }), true)
})

test('no details reads as not allowed only for students', () => {
  assert.equal(studentMayPostTasks(), true)
  assert.equal(studentMayPostTasks({ role: 'student', clubLeader: null }), false)
})

test('the adviser sends true or false', () => {
  assert.deepEqual(readClubLeaderChoice({ leader: true }), { ok: true, leader: true })
  assert.deepEqual(readClubLeaderChoice({ leader: false }), { ok: true, leader: false })
  for (const body of [{}, null, { leader: 'yes' }, { leader: 1 }]) {
    assert.equal(readClubLeaderChoice(body).ok, false)
  }
})

test('the refusal is translated for students', () => {
  for (const lang of ['es', 'vi', 'zh', 'hi', 'ar', 'pt', 'fr', 'bn', 'ru', 'ja']) {
    const out = translateError(lang, CLUB_LEADER_ONLY_MESSAGE)
    assert.ok(out && out !== CLUB_LEADER_ONLY_MESSAGE, lang)
  }
})
