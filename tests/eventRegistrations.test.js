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
