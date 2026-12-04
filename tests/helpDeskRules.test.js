import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanSettings, takingChats, estimateMinutes, median, DEFAULT_SETTINGS } from '../server/helpDeskRules.js'

// 2026-12-02 is a Wednesday. 15:00 UTC = 09:00 in Chicago (CST, UTC-6).
const at = (iso) => new Date(iso)

test('cleanSettings falls back to defaults for junk', () => {
  assert.deepEqual(cleanSettings(null), { ...DEFAULT_SETTINGS, hours: { ...DEFAULT_SETTINGS.hours } })
  const s = cleanSettings({ accepting: 'no', hours: { on: true, tz: 'Mars/Base', from: '25:00', to: '9', days: [9, 'x'] } })
  assert.equal(s.accepting, true)
  assert.equal(s.hours.on, true)
  assert.equal(s.hours.tz, 'America/Chicago')
  assert.equal(s.hours.from, '09:00')
  assert.deepEqual(s.hours.days, [1, 2, 3, 4, 5])
  assert.equal(cleanSettings({ accepting: false }).accepting, false)
})

test('takingChats: switch and hours', () => {
  assert.equal(takingChats({}), true)
  assert.equal(takingChats({ accepting: false }), false)
  const hours = { accepting: true, hours: { on: true, tz: 'America/Chicago', from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] } }
  assert.equal(takingChats(hours, at('2026-12-02T15:00:00Z')), true) // Wed 09:00
  assert.equal(takingChats(hours, at('2026-12-02T14:59:00Z')), false) // Wed 08:59
  assert.equal(takingChats(hours, at('2026-12-02T23:00:00Z')), false) // Wed 17:00
  assert.equal(takingChats(hours, at('2026-12-06T18:00:00Z')), false) // Sun noon
})

test('takingChats: overnight hours belong to the day they began', () => {
  const s = { hours: { on: true, tz: 'America/Chicago', from: '20:00', to: '02:00', days: [5] } } // Fridays
  assert.equal(takingChats(s, at('2026-12-05T03:00:00Z')), true) // Fri 21:00
  assert.equal(takingChats(s, at('2026-12-05T07:00:00Z')), true) // Sat 01:00
  assert.equal(takingChats(s, at('2026-12-05T09:00:00Z')), false) // Sat 03:00
  assert.equal(takingChats(s, at('2026-12-06T03:00:00Z')), false) // Sat 21:00
})

test('estimateMinutes from the median wait', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([1, 2, 3, 4]), 2.5)
  assert.equal(estimateMinutes([], 1), null)
  assert.equal(estimateMinutes([4, 6, 5], 1), 5)
  assert.equal(estimateMinutes([4, 6, 5], 3), 15)
  assert.equal(estimateMinutes([0.1], 1), 1)
  assert.equal(estimateMinutes([90], 5), 120)
})

test('takingChats: needs a helper on unless switched off', () => {
  assert.equal(takingChats({}, new Date(), false), false)
  assert.equal(takingChats({}, new Date(), true), true)
  assert.equal(takingChats({ needHelperOn: false }, new Date(), false), true)
  assert.equal(cleanSettings({}).needHelperOn, true)
  assert.equal(cleanSettings({ needHelperOn: false }).needHelperOn, false)
})
