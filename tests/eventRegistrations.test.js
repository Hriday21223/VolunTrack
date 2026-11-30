import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ticketFromScan, pinMatches, pinHash, newPin, newTicket, readRegistration, registrationEmail } from '../server/eventRegistrations.js'

// Event sign-up and check-in (#1071): the QR carries only the ticket; the PIN
// is separate, and a wrong or malformed PIN never matches.

test('reads a ticket from the scanned link or the bare ticket only', () => {
  const t = newTicket()
  assert.equal(ticketFromScan(`https://app.example/events/ticket?t=${t}`), t)
  assert.equal(ticketFromScan(t), t)
  assert.equal(ticketFromScan('https://app.example/checkin/abc?c=1'), null)
  assert.equal(ticketFromScan('hello'), null)
})

test('PIN: six digits, tied to its sign-up', () => {
  const pin = newPin()
  assert.match(pin, /^\d{6}$/)
  const h = pinHash('ser_1', pin)
  assert.equal(pinMatches('ser_1', pin, h), true)
  assert.equal(pinMatches('ser_2', pin, h), false)
  assert.equal(pinMatches('ser_1', '12345', h), false)
  assert.equal(pinMatches('ser_1', 'abcdef', h), false)
})

test('sign-up form checks', () => {
  assert.ok(readRegistration({ name: 'A', email: 'a@b.co' }).error)
  assert.ok(readRegistration({ name: 'Ann Lee', email: 'nope' }).error)
  assert.ok(readRegistration({ name: 'Ann Lee', email: 'a@b.co', role: 'Wizard' }).error)
  assert.deepEqual(readRegistration({ name: '  Ann   Lee ', email: 'A@B.co', organization: 'Lincoln HS', role: 'Counselor' }).registration,
    { name: 'Ann Lee', email: 'a@b.co', organization: 'Lincoln HS', role: 'Counselor' })
})

test('the email has the ticket link and PIN; the link has no PIN', () => {
  const ev = { title: 'See VolunTrack', starts_at: '2026-12-01T22:00:00Z', time_zone: 'America/Chicago', mode: 'in_person', place: '1 Main St' }
  const { html, link } = registrationEmail({ ev, name: 'Ann Lee', ticket: 'a'.repeat(32), pin: '042317' })
  assert.match(html, /042317/)
  assert.match(html, /Hi Ann/)
  assert.doesNotMatch(link, /042317/)
})

test('online: join window opens 10 minutes before and closes 30 after the end', async () => {
  const { joinWindow } = await import('../server/eventRegistrations.js')
  const ev = { starts_at: '2026-12-01T22:00:00Z', duration_minutes: 30 }
  assert.equal(joinWindow(ev, new Date('2026-12-01T21:49:00Z')).state, 'early')
  assert.equal(joinWindow(ev, new Date('2026-12-01T21:50:00Z')).state, 'open')
  assert.equal(joinWindow(ev, new Date('2026-12-01T23:00:00Z')).state, 'open')
  assert.equal(joinWindow(ev, new Date('2026-12-01T23:01:00Z')).state, 'over')
})

test('online email: join page only, no meeting link, no PIN', () => {
  const ev = { title: 'Online demo', starts_at: '2026-12-01T22:00:00Z', time_zone: 'America/Chicago', mode: 'online', join_url: 'https://zoom.us/j/123' }
  const { html, subject } = registrationEmail({ ev, name: 'Ann Lee', ticket: 'b'.repeat(32), pin: '042317' })
  assert.match(subject, /join link/)
  assert.match(html, /events\/ticket\?t=b{32}/)
  assert.doesNotMatch(html, /zoom\.us|042317/)
})

test('online tasks: join window from the task time, its zone and its shift', async () => {
  const { taskJoinWindow, readMeetingUrl, readTimeZone } = await import('../server/taskJoin.js')
  const w = taskJoinWindow({ date: '2026-12-05', time: '16:00', timeZone: 'America/Chicago' }, new Date('2026-12-05T21:49:00Z'))
  assert.equal(w.state, 'early')
  assert.equal(w.opensAt.toISOString(), '2026-12-05T21:50:00.000Z')
  assert.equal(w.closesAt.toISOString(), '2026-12-06T01:30:00.000Z') // 3 h after the start + 30 min
  const s = taskJoinWindow({ date: '2026-12-05', time: '09:00', timeZone: 'America/New_York', shiftStart: '13:00', shiftEnd: '14:00' }, new Date('2026-12-05T18:00:00Z'))
  assert.equal(s.state, 'open')
  assert.equal(s.closesAt.toISOString(), '2026-12-05T19:30:00.000Z')
  assert.equal(taskJoinWindow({ date: '2026-12-05', time: null }), null)
  assert.equal(readMeetingUrl('zoom.us/j/1').ok, false)
  assert.equal(readMeetingUrl('https://zoom.us/j/1').value, 'https://zoom.us/j/1')
  assert.equal(readTimeZone('Not/AZone').ok, false)
})

test('calendar: Google link and .ics with the right times; email has calendar and cancel links', async () => {
  const { calendarParts, waitlistEmail } = await import('../server/eventRegistrations.js')
  const ev = { id: 'sev_1', title: 'Demo; day', starts_at: '2026-12-01T22:00:00Z', duration_minutes: 45, time_zone: 'America/Chicago', mode: 'online', join_url: 'https://zoom.us/j/9' }
  const { google, ics } = calendarParts(ev, 'https://x/events/ticket?t=abc')
  assert.match(google, /dates=20261201T220000Z%2F20261201T224500Z/)
  assert.match(ics, /DTSTART:20261201T220000Z\r\nDTEND:20261201T224500Z/)
  assert.ok(ics.includes('SUMMARY:Demo\\; day'))
  assert.doesNotMatch(google + ics, /zoom\.us/)
  const { html } = registrationEmail({ ev, name: 'Ann', ticket: 'c'.repeat(32), pin: '111111' })
  assert.match(html, /Add to Google Calendar/)
  assert.match(html, /cancel=1/)
  assert.match(waitlistEmail({ ev, name: 'Ann', ticket: 'c'.repeat(32), position: 2 }).html, /waitlist \(number 2\)/)
})

test('cancel emails: the person who cancelled, and everyone when the event is cancelled', async () => {
  const { cancelledEmail, eventCancelledEmail } = await import('../server/eventRegistrations.js')
  const ev = { id: 'sev_9', title: 'Demo', starts_at: '2026-12-01T22:00:00Z', duration_minutes: 30, time_zone: 'America/Chicago', mode: 'in_person' }
  const a = cancelledEmail({ ev, name: 'Ann Lee', wasWaitlisted: false })
  assert.match(a.subject, /Your spot is cancelled/)
  assert.match(a.html, /events\?id=sev_9/)
  assert.match(cancelledEmail({ ev, name: 'Ann', wasWaitlisted: true }).subject, /left the waitlist/)
  const b = eventCancelledEmail({ ev, name: 'Ann', note: 'New date <soon>' })
  assert.match(b.subject, /^Cancelled: Demo/)
  assert.match(b.html, /New date &lt;soon&gt;/)
})
