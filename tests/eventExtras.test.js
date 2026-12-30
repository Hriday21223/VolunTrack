import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBackgroundCheck, readCarpoolPost, readReschedule, shortName, looksLikeIdNumber } from '../server/eventExtras.js'

test('background checks keep only status, date and who checked', () => {
  const ok = readBackgroundCheck({ personName: ' Pat  Lee ', role: 'supervisor', status: 'cleared', checkedOn: '2026-12-01', checkedBy: 'Office' }, { today: '2026-12-29' })
  assert.deepEqual(ok.value, { personName: 'Pat Lee', role: 'supervisor', status: 'cleared', checkedOn: '2026-12-01', checkedBy: 'Office' })
  assert.equal(readBackgroundCheck({ personName: 'Pat', status: 'pending' }).value.checkedOn, null)
  assert.ok(readBackgroundCheck({ personName: 'Pat', status: 'cleared' }).error)
  assert.ok(readBackgroundCheck({ personName: 'Pat', status: 'bogus' }).error)
  assert.ok(readBackgroundCheck({ personName: 'Pat', status: 'cleared', checkedOn: '2026-02-30', checkedBy: 'x' }).error)
  assert.ok(readBackgroundCheck({ personName: 'Pat', status: 'cleared', checkedOn: '2027-01-05', checkedBy: 'x' }, { today: '2026-12-29' }).error)
  assert.ok(readBackgroundCheck({ personName: 'Pat 123-45-6789', status: 'pending' }).error)
  assert.equal(readBackgroundCheck({ personName: 'Pat', status: 'pending', role: 'boss' }).value.role, 'other')
})

test('ID-number detector', () => {
  assert.equal(looksLikeIdNumber('123-45-6789'), true)
  assert.equal(looksLikeIdNumber('D1234567'), true)
  assert.equal(looksLikeIdNumber('Room 12'), false)
  assert.equal(looksLikeIdNumber('Ms. Garcia'), false)
})

test('carpool posts refuse contact details in the note', () => {
  const base = { kind: 'offer', seats: 3, taskId: 't1', childId: 'c1' }
  assert.equal(readCarpoolPost({ ...base, note: 'Leaving from the library at 8' }).value.seats, 3)
  assert.ok(readCarpoolPost({ ...base, note: 'call 214-555-0123' }).error)
  assert.ok(readCarpoolPost({ ...base, note: 'mail me a@b.co' }).error)
  assert.ok(readCarpoolPost({ ...base, seats: 0 }).error)
  assert.ok(readCarpoolPost({ ...base, kind: 'sell' }).error)
  assert.equal(readCarpoolPost({ ...base, shareEmail: 'yes' }).value.shareEmail, false)
})

test('short names', () => {
  assert.equal(shortName('Maria Lopez Garcia'), 'Maria G.')
  assert.equal(shortName('Cher'), 'Cher')
  assert.equal(shortName(''), 'A parent')
})

test('reschedule', () => {
  assert.deepEqual(readReschedule({ mode: 'postponed', note: 'storm' }).value, { mode: 'postponed', note: 'storm' })
  const r = readReschedule({ mode: 'rescheduled', date: '2027-01-10', time: '9 AM' }, { today: '2026-12-29', currentDate: '2027-01-03' })
  assert.equal(r.value.date, '2027-01-10')
  assert.ok(readReschedule({ mode: 'rescheduled', date: '2026-12-01' }, { today: '2026-12-29' }).error)
  assert.ok(readReschedule({ mode: 'rescheduled', date: '2027-01-03' }, { today: '2026-12-29', currentDate: '2027-01-03' }).error)
  assert.ok(readReschedule({ mode: 'rescheduled', date: '2027-01-10' }, { hasShifts: true }).error)
  assert.ok(readReschedule({ mode: 'later' }).error)
})
