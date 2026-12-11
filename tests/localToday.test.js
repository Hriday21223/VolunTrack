import test from 'node:test'
import assert from 'node:assert/strict'
import { localToday, logDateRangeError } from '../server/validate.js'

// #1360: "not in the future" uses the person's own date.
const req = (value) => ({ get: (h) => (h.toLowerCase() === 'x-local-date' ? value : undefined) })
// 01:30 UTC on Dec 11 = 7:30 pm Dec 10 in Chicago.
const usEvening = Date.parse('2026-12-11T01:30:00Z')
// 23:30 UTC on Dec 10 = 8:30 am Dec 11 in Tokyo.
const tokyoMorning = Date.parse('2026-12-10T23:30:00Z')

test('a US evening: the device date wins, so tomorrow is refused', () => {
  const today = localToday(req('2026-12-10'), usEvening)
  assert.equal(today, '2026-12-10')
  assert.equal(logDateRangeError('2026-12-10', today), null)
  assert.match(logDateRangeError('2026-12-11', today), /future/)
})

test('an Asian morning: their own today is allowed', () => {
  const today = localToday(req('2026-12-11'), tokyoMorning)
  assert.equal(logDateRangeError('2026-12-11', today), null)
})

test('no header, a bad one, or one more than a day off falls back to UTC', () => {
  assert.equal(localToday(req(undefined), usEvening), '2026-12-11')
  assert.equal(localToday(req('tomorrow'), usEvening), '2026-12-11')
  assert.equal(localToday(req('2026-12-20'), usEvening), '2026-12-11')
  assert.equal(localToday(req('2026-12-08'), usEvening), '2026-12-11')
  assert.equal(localToday(null, usEvening), '2026-12-11')
})

test('typos far in the past are still refused', () => {
  assert.match(logDateRangeError('1901-05-01', '2026-12-10'), /too far/)
})

test('a school that allows future hours (#1366) accepts up to a year ahead', () => {
  assert.equal(logDateRangeError('2027-03-01', '2026-12-10', { futureDays: 365 }), null)
  assert.equal(logDateRangeError('2027-12-10', '2026-12-10', { futureDays: 365 }), null)
  assert.match(logDateRangeError('2027-12-11', '2026-12-10', { futureDays: 365 }), /too far in the future/)
  assert.match(logDateRangeError('2026-12-11', '2026-12-10'), /future date/)
})
