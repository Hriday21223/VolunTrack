// Wallet badge shows check-in time and hours, and updates itself (#1613).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appleBadgeJson, googleBadgeObject, badgeFingerprint, badgeStatus, clockIn, badgeSerial } from '../server/wallet.js'
import { stayHours } from '../server/badge.js'

const base = { code: 'abc123', name: 'Sam', title: 'Park cleanup', date: '2026-12-18', time: '13:00', location: 'Central Park', organizer: 'Pat', checkedIn: false, checkedInAt: null, checkedOutAt: null, hours: null }
const fields = (j) => j.eventTicket.secondaryFields.map((f) => f.key)

test('stayHours rounds to quarter hours, at least a quarter', () => {
  assert.equal(stayHours(null, null), null)
  assert.equal(stayHours('2026-12-18T19:00:00Z', null), null)
  assert.equal(stayHours('2026-12-18T19:00:00Z', '2026-12-18T21:20:00Z'), 2.25)
  assert.equal(stayHours('2026-12-18T19:00:00Z', '2026-12-18T19:02:00Z'), 0.25)
})

test('Apple badge: not checked in shows a status', () => {
  const j = appleBadgeJson(base, null)
  assert.deepEqual(fields(j), ['name', 'status'])
  assert.equal(j.eventTicket.secondaryFields[1].value, 'Not checked in yet')
})

test('Apple badge: checked in shows the time, with a notice on change', () => {
  const j = appleBadgeJson({ ...base, checkedIn: true, checkedInAt: '2026-12-18T19:05:00.000Z' }, null)
  const f = j.eventTicket.secondaryFields.find((x) => x.key === 'in')
  assert.equal(f.value, '2026-12-18T19:05:00.000Z')
  assert.equal(f.timeStyle, 'PKDateStyleShort')
  assert.match(f.changeMessage, /%@/)
})

test('Apple badge: checked out shows hours and both times', () => {
  const j = appleBadgeJson({ ...base, checkedIn: true, checkedInAt: '2026-12-18T19:00:00Z', checkedOutAt: '2026-12-18T21:30:00Z', hours: 2.5 }, null)
  assert.deepEqual(fields(j), ['name', 'hours', 'in', 'out'])
  assert.equal(j.eventTicket.secondaryFields[1].value, '2.5 hours')
})

test('Apple badge: web service only with an https API', () => {
  const before = process.env.PUBLIC_API_URL
  process.env.PUBLIC_API_URL = 'https://api.example.org'
  const j = appleBadgeJson(base, null)
  assert.equal(j.webServiceURL, 'https://api.example.org/api/wallet/apple-ws')
  assert.ok(j.authenticationToken)
  assert.equal(j.serialNumber, badgeSerial(base.code))
  process.env.PUBLIC_API_URL = 'http://localhost:10000'
  assert.equal(appleBadgeJson(base, null).webServiceURL, undefined)
  if (before === undefined) delete process.env.PUBLIC_API_URL
  else process.env.PUBLIC_API_URL = before
})

test('Google badge: status in the event time zone', () => {
  const o = googleBadgeObject('issuer', { ...base, checkedInAt: '2026-12-18T19:05:00Z' }, 'America/Chicago')
  assert.equal(o.textModulesData[0].body, 'Checked in at 1:05 PM')
  const out = googleBadgeObject('issuer', { ...base, checkedInAt: '2026-12-18T19:00:00Z', checkedOutAt: '2026-12-18T20:00:00Z', hours: 1 }, 'America/New_York')
  assert.equal(out.textModulesData[0].body, 'Checked out · 1 hour')
  assert.equal(out.textModulesData[1].body, '2:00 PM – 3:00 PM')
})

test('clockIn falls back on a bad time zone', () => {
  assert.equal(clockIn('2026-12-18T19:05:00Z', 'Not/AZone'), '1:05 PM')
})

test('fingerprint changes on check-in and check-out only', () => {
  const a = badgeFingerprint(base)
  assert.equal(a, badgeFingerprint({ ...base, organizer: 'Someone else' }))
  assert.notEqual(a, badgeFingerprint({ ...base, checkedInAt: '2026-12-18T19:05:00Z' }))
  assert.equal(badgeStatus({ ...base, checkedInAt: 'x' }).state, 'in')
})
