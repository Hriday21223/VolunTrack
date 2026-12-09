import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readMeeting, freeSlots, overlaps, dayIn } from '../server/adminMeetings.js'

const now = Date.parse('2026-12-08T15:00:00Z') // Tue 9 AM Chicago

test('readMeeting accepts a team meeting', () => {
  const m = readMeeting({ title: ' Weekly  sync ', kind: 'team', startsAt: '2026-12-09T16:00:00Z', endsAt: '2026-12-09T16:30:00Z', attendees: ['a', 'a', 'b'] }, now)
  assert.equal(m.title, 'Weekly sync')
  assert.deepEqual(m.attendees, ['a', 'b'])
  assert.equal(m.withName, null)
})

test('readMeeting refuses bad input', () => {
  const at = { startsAt: '2026-12-09T16:00:00Z', endsAt: '2026-12-09T16:30:00Z' }
  assert.match(readMeeting({ ...at, title: '' }, now).error, /title/)
  assert.match(readMeeting({ ...at, title: 'x', kind: 'party' }, now).error, /kind/)
  assert.match(readMeeting({ ...at, title: 'x', kind: 'school' }, now).error, /school/)
  assert.match(readMeeting({ title: 'x', startsAt: '2026-12-09T16:00:00Z', endsAt: '2026-12-09T15:00:00Z' }, now).error, /end after/)
  assert.match(readMeeting({ title: 'x', startsAt: '2026-12-09T08:00:00Z', endsAt: '2026-12-09T17:00:00Z' }, now).error, /8 hours/)
  assert.match(readMeeting({ title: 'x', startsAt: '2026-12-07T16:00:00Z', endsAt: '2026-12-07T16:30:00Z' }, now).error, /passed/)
  assert.match(readMeeting({ ...at, title: 'x', link: 'http://zoom.us/x' }, now).error, /https/)
  assert.equal(readMeeting({ ...at, title: 'x', kind: 'org', withName: 'Dallas ISD' }, now).withName, 'Dallas ISD')
})

test('back-to-back meetings do not overlap', () => {
  assert.equal(overlaps(0, 10, 10, 20), false)
  assert.equal(overlaps(0, 11, 10, 20), true)
})

test('freeSlots skips busy times, time off and weekends', () => {
  const busy = [{ start: Date.parse('2026-12-09T15:00:00Z'), end: Date.parse('2026-12-09T16:00:00Z') }] // Wed 9–10 Chicago
  const slots = freeSlots({ busy, from: '2026-12-09', days: 1, minutes: 30, timeZone: 'America/Chicago', now, limit: 3 })
  assert.deepEqual(slots.map((s) => s.startsAt), ['2026-12-09T16:00:00.000Z', '2026-12-09T16:30:00.000Z', '2026-12-09T17:00:00.000Z'])
  assert.equal(freeSlots({ busy: [], offDays: new Set(['2026-12-09']), from: '2026-12-09', days: 1, now }).length, 0)
  assert.equal(freeSlots({ busy: [], from: '2026-12-12', days: 2, now }).length, 0) // Sat + Sun
  const last = freeSlots({ busy: [], from: '2026-12-09', days: 1, minutes: 60, now, limit: 50 }).at(-1)
  assert.equal(last.endsAt, '2026-12-09T23:00:00.000Z') // ends at 5 PM Chicago
  assert.equal(dayIn(Date.parse('2026-12-09T05:00:00Z')), '2026-12-08')
})
