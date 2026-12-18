import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studentNote, hostNote } from '../server/yourWeek.js'

test('a student with hours, a streak and a goal', () => {
  const n = studentNote('en', { lastWeekHours: 3, total: 22, goal: 40, streak: { current: 5, freezes: 1, frozenLastWeek: false, atRisk: true } })
  assert.equal(n.title, 'Your week: 3 hours')
  assert.equal(n.body, 'You logged 3 hours last week. 🔥 5-week streak. 🧊 Streak freezes saved: 1. 18 hours to go for your 40-hour goal.')
  assert.equal(n.link, '/dashboard')
})

test('a freeze over last week and a reached goal', () => {
  const n = studentNote('en', { lastWeekHours: 0, total: 41, goal: 40, streak: { current: 4, freezes: 0, frozenLastWeek: true, atRisk: true } })
  assert.equal(n.title, 'Your week: keep your streak going')
  assert.match(n.body, /^No hours logged last week\. 🔥 4-week streak\. 🧊 A streak freeze covered last week\. 🎉 You reached your 40-hour goal\.$/)
})

test('no streak, no goal', () => {
  const n = studentNote('en', { lastWeekHours: 0, total: 5, goal: 0, streak: { current: 0, freezes: 0 } })
  assert.equal(n.title, 'Your week on VolunTrack')
  assert.equal(n.body, 'No hours logged last week.')
})

test('translated', () => {
  const n = studentNote('es', { lastWeekHours: 2.5, total: 2.5, goal: 0, streak: { current: 1 } })
  assert.equal(n.title, 'Tu semana: 2.5 horas')
})

test('an event host with nothing coming up gets nothing', () => {
  assert.equal(hostNote('en', { events: [], pending: 0 }), null)
})

test('an event host with events and waiting sign-ups', () => {
  const events = [
    { title: 'Park cleanup', taken: 8, spots: 10 },
    { title: 'Food bank', taken: 2, spots: 6 },
    { title: 'Library', taken: 1, spots: 4 },
    { title: 'Shelter', taken: 0, spots: 3 },
  ]
  const n = hostNote('en', { events, pending: 2 })
  assert.equal(n.title, 'Your week: sign-ups to review')
  assert.equal(n.body, '4 events in the next 7 days: Park cleanup (8 of 10 spots), Food bank (2 of 6 spots), Library (1 of 4 spots)… 2 sign-ups are waiting for you.')
  assert.equal(n.link, '/my-tasks')
  assert.equal(hostNote('en', { events: events.slice(0, 1), pending: 0 }).title, 'Your week: 1 upcoming event')
})
