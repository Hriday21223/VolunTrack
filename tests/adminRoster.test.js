import test from 'node:test'
import assert from 'node:assert/strict'
import { readRosterShift, overlapsOwn, rosterGaps, findMentions, clockText, minutesUntil } from '../server/adminRoster.js'

test('roster shifts are read carefully', () => {
  assert.deepEqual(readRosterShift({ weekday: 1, from: '09:00', to: '13:00' }), { weekday: 1, from: '09:00', to: '13:00' })
  assert.deepEqual(readRosterShift({ weekday: '6', from: '20:00', to: '24:00' }), { weekday: 6, from: '20:00', to: '24:00' })
  assert.match(readRosterShift({ weekday: 7, from: '09:00', to: '10:00' }).error, /day/)
  assert.match(readRosterShift({ weekday: 1, from: '10:00', to: '09:00' }).error, /end after/)
  assert.match(readRosterShift({ weekday: 1, from: '09:10', to: '10:00' }).error, /quarter/)
  assert.match(readRosterShift({ weekday: 1, from: 'x', to: '10:00' }).error, /start/)
})

test('a person cannot be on two shifts at once', () => {
  const mine = [{ weekday: 1, from: '09:00', to: '12:00' }]
  assert.equal(overlapsOwn({ weekday: 1, from: '11:00', to: '13:00' }, mine), true)
  assert.equal(overlapsOwn({ weekday: 1, from: '12:00', to: '13:00' }, mine), false)
  assert.equal(overlapsOwn({ weekday: 2, from: '09:00', to: '12:00' }, mine), false)
})

test('gaps are the open hours nobody covers', () => {
  const hours = { on: true, from: '09:00', to: '17:00', days: [1, 2] }
  const shifts = [
    { weekday: 1, from: '08:00', to: '11:00' },
    { weekday: 1, from: '10:00', to: '12:00' },
    { weekday: 1, from: '13:00', to: '18:00' },
  ]
  assert.deepEqual(rosterGaps(shifts, hours), [
    { weekday: 1, from: '12:00', to: '13:00' },
    { weekday: 2, from: '09:00', to: '17:00' },
  ])
  assert.equal(rosterGaps(shifts, { ...hours, on: false }), null)
  assert.equal(rosterGaps(shifts, { ...hours, from: '20:00', to: '02:00' }), null)
  assert.deepEqual(rosterGaps([{ weekday: 1, from: '09:00', to: '17:00' }], { ...hours, days: [1] }), [])
})

test('clock text and minutes until', () => {
  assert.equal(clockText('14:30'), '2:30 PM')
  assert.equal(clockText('00:15'), '12:15 AM')
  assert.equal(clockText('24:00'), 'midnight')
  assert.equal(minutesUntil('14:00', '13:52'), 8)
})

test('mentions find full names and unique first names', () => {
  const people = [{ id: 'a', name: 'Admin' }, { id: 'c', name: 'Casey Co' }, { id: 'r', name: 'Robin Aide' }, { id: 'r2', name: 'Robin Hood' }]
  assert.deepEqual(findMentions('hey @casey can you look?', people, 'a'), ['c'])
  assert.deepEqual(findMentions('@Casey Co and @robin hood', people, 'a').sort(), ['c', 'r2'])
  assert.deepEqual(findMentions('@Robin please', people, 'a'), []) // two Robins
  assert.deepEqual(findMentions('@Caseyy', people, 'a'), [])
  assert.deepEqual(findMentions('email casey@x.com', people, 'a'), [])
  assert.deepEqual(findMentions('@admin hi', people, 'a'), []) // never the sender
  assert.deepEqual(findMentions('(@casey)', people, 'a'), ['c'])
})
