import { test } from 'node:test'
import assert from 'node:assert/strict'
import { whenText, meetingIcs, meetingEmail } from '../server/meetingEmails.js'

const m = {
  id: 'mtg_1', title: 'Lincoln onboarding', kind: 'school', withName: 'Lincoln High', link: 'https://meet.google.com/abc',
  notes: 'Bring <the> price list', startsAt: '2026-12-15T16:00:00Z', endsAt: '2026-12-15T17:00:00Z', updatedAt: '2026-12-08T00:00:00Z',
  attendees: [{ id: 'a', name: 'Admin' }, { id: 'b', name: 'Casey Co' }],
}

test('times are written in Central time', () => {
  assert.equal(whenText(m.startsAt, m.endsAt), 'Tue, Dec 15, 10:00 AM – 11:00 AM CST')
  assert.match(whenText('2026-12-15T23:30:00Z', '2026-12-16T06:30:00Z'), /Tue, Dec 15, 5:30 PM – Wed, Dec 16, 12:30 AM/)
})

test('invite email escapes text and has the join button', () => {
  const { subject, html } = meetingEmail('invite', m, 'Admin')
  assert.equal(subject, 'Meeting: Lincoln onboarding, Tue, Dec 15, 10:00 AM – 11:00 AM CST')
  assert.match(html, /Admin added you to a meeting/)
  assert.match(html, /Bring &lt;the&gt; price list/)
  assert.match(html, /Join the call/)
  assert.match(html, /Who: Admin, Casey Co/)
})

test('cancelled and removed emails leave out the call link', () => {
  for (const kind of ['cancelled', 'removed']) assert.doesNotMatch(meetingEmail(kind, m, 'Admin').html, /Join the call/)
  assert.match(meetingEmail('soon', m).subject, /^In 15 minutes/)
  assert.match(meetingEmail('day', m).subject, /^Tomorrow/)
})

test('the calendar file keeps one UID and marks a cancel', () => {
  const ics = meetingIcs(m)
  assert.match(ics, /UID:mtg_1@voluntrack-admin/)
  assert.match(ics, /DTSTART:20261215T160000Z/)
  assert.match(ics, /STATUS:CONFIRMED/)
  assert.match(meetingIcs(m, true), /METHOD:CANCEL[\s\S]*STATUS:CANCELLED/)
})
