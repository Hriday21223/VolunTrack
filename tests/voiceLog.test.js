import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSpokenEntry, endFromStart } from '../src/lib/voiceLog.js'
import { ACTIVITY_CATEGORIES } from '../src/lib/categories.js'

// Wednesday, Dec 16, 2026.
const opts = { today: '2026-12-16', categories: ACTIVITY_CATEGORIES }
const p = (s) => parseSpokenEntry(s, opts)

test('reads a typical sentence', () => {
  const r = p('I spent 3 hours sorting food at the food bank on Saturday')
  assert.equal(r.hours, 3)
  assert.equal(r.activity, 'Sorting food')
  assert.equal(r.orgName, 'Food Bank')
  assert.equal(r.date, '2026-12-12')
  assert.equal(r.category, 'Community Service')
})

test('times with and without am/pm', () => {
  const r = p('Yesterday I volunteered at the animal shelter from 2 to 5 pm walking dogs')
  assert.equal(r.date, '2026-12-15')
  assert.equal(r.startTime, '14:00')
  assert.equal(r.endTime, '17:00')
  assert.equal(r.orgName, 'Animal Shelter')
  assert.equal(r.activity, 'Walking dogs')
  assert.equal(r.category, 'Animal Welfare')
  const s = p('tutoring kids from 9 to noon today')
  assert.equal(s.startTime, '09:00')
  assert.equal(s.endTime, '12:00')
  assert.equal(s.date, '2026-12-16')
  assert.equal(s.category, 'Education & Tutoring')
  const t = p('park cleanup from 10 to 2')
  assert.equal(t.startTime, '10:00')
  assert.equal(t.endTime, '14:00')
  assert.equal(t.category, 'Environmental')
})

test('a start time and a length give the end', () => {
  const r = p('I coached little league at 3 pm for 2 and a half hours')
  assert.equal(r.startTime, '15:00')
  assert.equal(r.endTime, '17:30')
  assert.equal(r.hours, 2.5)
  assert.equal(r.category, 'Sports & Coaching')
})

test('lengths in words and minutes', () => {
  assert.equal(p('read to kids at the library for an hour and a half').hours, 1.5)
  assert.equal(p('helped out for half an hour').hours, 0.5)
  assert.equal(p('90 minutes at the soup kitchen').hours, 1.5)
  assert.equal(p('two hours 30 minutes painting a mural').hours, 2.5)
  assert.equal(p('3 to 4 hours at the park').startTime, undefined)
})

test('dates', () => {
  assert.equal(p('last Wednesday at the church').date, '2026-12-09')
  assert.equal(p('Wednesday at the church').date, '2026-12-16')
  assert.equal(p('3 days ago').date, '2026-12-13')
  assert.equal(p('on December 12th').date, '2026-12-12')
  assert.equal(p('on the 2nd of March').date, '2026-03-02')
  assert.equal(p('on December 20').date, '2025-12-20')
  assert.equal(p('on 11/28').date, '2026-11-28')
})

test('names keep their capitals and stop before the next part', () => {
  const r = p('I built a house for Habitat for Humanity on Sunday')
  assert.equal(r.orgName, 'Habitat for Humanity')
  assert.equal(r.activity, 'Built a house')
  assert.equal(r.date, '2026-12-13')
  const s = p('Volunteered at the Lincoln Library yesterday')
  assert.equal(s.orgName, 'Lincoln Library')
  assert.equal(s.activity, 'Volunteering at Lincoln Library')
})

test('leaves out a category the school does not use, and copes with nothing', () => {
  assert.equal(parseSpokenEntry('walked dogs', { today: '2026-12-16', categories: ['Other'] }).category, undefined)
  assert.deepEqual(p('').found, [])
  assert.deepEqual(p('   ').found, [])
})

test('endFromStart', () => {
  assert.equal(endFromStart('09:00', 3), '12:00')
  assert.equal(endFromStart('23:00', 2), '01:00')
  assert.equal(endFromStart('', 2), '')
})
