// Pure rules behind the optional extras (#1838, server/engagement.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readQuest, questProgress, acceptableCheckInDay, dayStreak, readShoutout, readJournalEntry, publicImpactShape, PUBLIC_MIN_STUDENTS } from '../server/engagement.js'
import { FEATURES } from '../server/featureSwitches.js'

test('quests are checked', () => {
  const ok = readQuest({ title: 'Green January', category: 'Environmental', targetHours: 5, startsOn: '2027-01-01', endsOn: '2027-01-31' })
  assert.deepEqual(ok.quest, { title: 'Green January', category: 'Environmental', targetHours: 5, startsOn: '2027-01-01', endsOn: '2027-01-31' })
  assert.ok(readQuest({ title: 'x', targetHours: 5, startsOn: '2027-01-01', endsOn: '2027-01-31' }).error)
  assert.ok(readQuest({ title: 'Good', category: 'Nope', targetHours: 5, startsOn: '2027-01-01', endsOn: '2027-01-31' }).error)
  assert.ok(readQuest({ title: 'Good', targetHours: 0, startsOn: '2027-01-01', endsOn: '2027-01-31' }).error)
  assert.ok(readQuest({ title: 'Good', targetHours: 5, startsOn: '2027-02-01', endsOn: '2027-01-31' }).error)
  assert.ok(readQuest({ title: 'Good', targetHours: 5, startsOn: '2027-01-01', endsOn: '2028-06-01' }).error)
  assert.ok(readQuest({ title: 'Good', targetHours: 5, startsOn: '2027-02-30', endsOn: '2027-03-01' }).error)
})

test('quest progress caps at 100%', () => {
  assert.deepEqual(questProgress(2.5, 5), { hours: 2.5, percent: 50, done: false })
  assert.deepEqual(questProgress(9, 5), { hours: 9, percent: 100, done: true })
  assert.equal(questProgress(-1, 5).hours, 0)
})

test('check-ins: only around today, and the streak counts days in a row', () => {
  const now = new Date('2027-01-10T12:00:00Z')
  assert.equal(acceptableCheckInDay('2027-01-10', now), true)
  assert.equal(acceptableCheckInDay('2027-01-09', now), true)
  assert.equal(acceptableCheckInDay('2027-01-11', now), true)
  assert.equal(acceptableCheckInDay('2027-01-05', now), false)
  assert.equal(acceptableCheckInDay('nope', now), false)
  assert.equal(dayStreak(['2027-01-10', '2027-01-09', '2027-01-08', '2027-01-06'], '2027-01-10'), 3)
  // Not checked in yet today: yesterday's streak still shows.
  assert.equal(dayStreak(['2027-01-09', '2027-01-08'], '2027-01-10'), 2)
  assert.equal(dayStreak(['2027-01-07'], '2027-01-10'), 0)
})

test('shoutouts and journal entries are trimmed and checked', () => {
  assert.ok(readShoutout({ studentId: 'usr_1', message: ' ' }).error)
  assert.ok(readShoutout({ studentId: 'bad id!', message: 'Great job' }).error)
  assert.equal(readShoutout({ studentId: 'usr_1', message: 'x'.repeat(500) }).message.length, 280)
  assert.ok(readJournalEntry({ body: '   ' }).error)
  assert.equal(readJournalEntry({ body: ' hi\u0000 ' }).body, 'hi')
})

test('the public impact page never shows a small number of students or anything personal', () => {
  const impact = { since: '2026-08-01', hours: 12, entries: 4, activeStudents: 2, byCategory: [{ name: 'Environmental', hours: 12 }], topPlaces: [{ name: 'Park' }], byGrade: [{ name: '9' }] }
  const shaped = publicImpactShape({ name: 'Lincoln High', pin: 'linc-1234' }, impact)
  assert.equal(shaped.activeStudents, null)
  assert.equal(shaped.fewerThan, PUBLIC_MIN_STUDENTS)
  assert.equal('topPlaces' in shaped, false)
  assert.equal('byGrade' in shaped, false)
  assert.deepEqual(Object.keys(shaped.school), ['name'])
  assert.equal(publicImpactShape({ name: 'X' }, { ...impact, activeStudents: 9 }).activeStudents, 9)
})

test('every extra is off by default and the photo gallery is marked risky', () => {
  for (const k of ['carbon_calculator', 'daily_checkin', 'journal', 'photo_gallery', 'public_impact_page', 'quests', 'shoutouts']) {
    assert.equal(FEATURES[k].defaultOn, false, k)
  }
  assert.equal(FEATURES.photo_gallery.risky, true)
})
