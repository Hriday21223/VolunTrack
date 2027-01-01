import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBusy, googleCalendarOn, calendarAuthUrl, calendarBusy, CALENDAR_SCOPE } from '../server/googleCalendar.js'

test('off until every key is set', async () => {
  assert.equal(googleCalendarOn({}), false)
  assert.equal(googleCalendarOn({ GOOGLE_CALENDAR_CLIENT_ID: 'x', GOOGLE_CALENDAR_CLIENT_SECRET: 'y' }), false)
  if (!googleCalendarOn()) assert.deepEqual(await calendarBusy('adm_1', { from: 0, to: 1 }), [])
})

test('asks Google only for free/busy', () => {
  const u = new URL(calendarAuthUrl('s'))
  assert.equal(u.searchParams.get('scope'), `${CALENDAR_SCOPE} openid email`)
  assert.match(CALENDAR_SCOPE, /calendar\.freebusy$/)
  assert.equal(u.searchParams.get('access_type'), 'offline')
})

test('reads Google’s busy times and refuses an answer without the calendar', () => {
  const busy = [{ start: '2027-01-05T17:00:00Z', end: '2027-01-05T17:30:00Z' }, { start: 'x', end: 'y' }]
  assert.deepEqual(readBusy({ calendars: { primary: { busy } } }), [{ start: Date.parse(busy[0].start), end: Date.parse(busy[0].end) }])
  assert.deepEqual(readBusy({ calendars: { primary: {} } }), [])
  assert.throws(() => readBusy({ calendars: { primary: { errors: [{ reason: 'notFound' }] } } }))
  assert.throws(() => readBusy({}))
})
