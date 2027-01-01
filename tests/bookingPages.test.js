import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_PAGE, readPage, readGuest, pageSlots, slugFrom, bookingToken, verifyBookingToken } from '../server/bookingPages.js'
import { guestEmail, adminBookingEmail, guestIcs } from '../server/bookingEmails.js'
import { BOOKING_EMAIL_SOURCE, BOOKING_ERROR_SOURCE, BOOKING_LANGS } from '../server/emailStringsBooking.js'
import { needsCheckInPath } from '../server/adminPermissions.js'

const now = Date.parse('2027-01-05T15:00:00Z') // Tue 9 AM Chicago
const page = { ...DEFAULT_PAGE, on: true, slug: 'casey-co', noticeHours: 1, daysAhead: 1, buffer: 0 }

test('slugFrom makes a link name from a person’s name', () => {
  assert.equal(slugFrom('Casey Có'), 'casey-co')
  assert.equal(slugFrom('李'), '')
  assert.equal(slugFrom('Manage'), '') // the page that moves or cancels a call
})

test('readPage checks the settings', () => {
  assert.equal(readPage(page).slug, 'casey-co')
  assert.match(readPage({ ...page, slug: 'a b' }).error, /link name/)
  assert.match(readPage({ ...page, slug: 'manage' }).error, /another/)
  assert.match(readPage({ ...page, link: 'http://zoom.us/x' }).error, /https/)
  assert.match(readPage({ ...page, link: 'javascript:alert(1)' }).error, /https/)
  assert.match(readPage({ ...page, hours: {} }).error, /one day/)
  assert.match(readPage({ ...page, hours: { 1: { from: '17:00', to: '09:00' } } }).error, /end after/)
  assert.match(readPage({ ...page, timeZone: 'Mars/Base' }).error, /time zone/)
  assert.deepEqual(readPage({ ...page, on: false, hours: {} }).hours, {})
})

test('readGuest needs a school or organization and refuses links in the name', () => {
  const g = { name: 'Ana Ruiz', email: 'Ana@Lincoln.edu ', kind: 'school', withName: 'Lincoln High', timeZone: 'America/New_York' }
  assert.equal(readGuest(g).email, 'ana@lincoln.edu')
  assert.equal(readGuest({ ...g, timeZone: 'nope' }).timeZone, 'America/Chicago')
  assert.ok(readGuest({ ...g, name: 'Win at https://x.co' }).error)
  assert.ok(readGuest({ ...g, email: 'not an email' }).error)
  assert.ok(readGuest({ ...g, kind: 'team' }).error)
  assert.ok(readGuest({ ...g, withName: ' ' }).error)
})

test('open times follow the hours, the notice, busy times with the break, and days off', () => {
  const all = pageSlots(page, { now })
  assert.equal(all[0].startsAt, '2027-01-05T16:00:00.000Z') // an hour's notice
  assert.ok(all.every((s) => Date.parse(s.startsAt) <= now + 864e5))
  const busy = [{ start: Date.parse('2027-01-05T17:00:00Z'), end: Date.parse('2027-01-05T17:30:00Z') }]
  const starts = (p) => pageSlots(p, { now, busy }).map((s) => s.startsAt.slice(11, 16))
  assert.deepEqual(starts(page).slice(0, 3), ['16:00', '16:30', '17:30'])
  assert.deepEqual(starts({ ...page, buffer: 10 }).slice(0, 2), ['16:00', '18:00'])
  assert.ok(pageSlots(page, { now, offDays: new Set(['2027-01-05']) }).every((s) => s.startsAt > '2027-01-06'))
  assert.equal(pageSlots({ ...page, hours: { 6: { from: '09:00', to: '12:00' } } }, { now }).length, 0)
})

test('only the signed link opens a booking', () => {
  assert.ok(verifyBookingToken('bkg_1', bookingToken('bkg_1')))
  assert.ok(!verifyBookingToken('bkg_2', bookingToken('bkg_1')))
  assert.ok(!verifyBookingToken('bkg_1', undefined))
})

const b = {
  id: 'bkg_1', adminName: 'Casey <Co>', guestName: 'Ana', guestEmail: 'ana@lincoln.edu', withName: 'Lincoln <High>', note: 'Show <us> pricing',
  slug: 'casey-co', link: 'https://meet.google.com/abc', language: 'en', timeZone: 'America/New_York', startsAt: '2027-01-06T16:00:00Z', endsAt: '2027-01-06T16:30:00Z',
}

test('the guest reads their own time zone; text is escaped', () => {
  const mail = guestEmail('booked', b)
  assert.match(mail.subject, /11:00 AM – 11:30 AM EST/)
  assert.match(mail.html, /Casey &lt;Co&gt;/)
  assert.match(mail.html, /\/book\/manage\?b=bkg_1/)
  assert.doesNotMatch(guestEmail('cancelled', b).html, /meet\.google/)
  assert.match(adminBookingEmail('booked', b, 'en').html, /Lincoln &lt;High&gt;[\s\S]*Show &lt;us&gt; pricing/)
  assert.doesNotMatch(guestIcs(b), /admin\/calendar/)
  assert.match(guestIcs(b, true), /METHOD:CANCEL/)
})

test('every booking text is translated with the same placeholders', () => {
  const marks = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join()
  for (const [key, list] of Object.entries({ ...BOOKING_EMAIL_SOURCE, ...BOOKING_ERROR_SOURCE })) {
    assert.equal(list.length, BOOKING_LANGS.length, key)
    for (const v of list) assert.equal(marks(v), marks(key), key)
  }
})

test('setting up a booking page is admin work: check in first', () => {
  assert.ok(needsCheckInPath('/admin/meetings/booking'))
})
