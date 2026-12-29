import test from 'node:test'
import assert from 'node:assert/strict'
import { monthRange, buildCalendar } from '../server/adviserCalendar.js'

test('adviser calendar: month ranges', () => {
  assert.deepEqual(monthRange('2027-02'), { month: '2027-02', from: '2027-02-01', to: '2027-02-28' })
  assert.equal(monthRange('2028-02').to, '2028-02-29')
  assert.equal(monthRange('2026-12').to, '2026-12-31')
  for (const bad of ['2026-13', '2026-1', '', null, '1999-05', "2026-01'; drop"]) assert.equal(monthRange(bad), null)
})

test('adviser calendar: deadlines, terms, events, assignments and billing in the month, sorted', () => {
  const range = monthRange('2027-03')
  const items = buildCalendar({
    range,
    policy: {
      goals: { deadline: '2027-03-20', totalHours: 40, terms: [{ name: 'Spring', hours: 10, start: '2027-01-10', end: '2027-03-20' }] },
      logRules: { lockedBefore: '2027-03-01' },
    },
    events: [
      { id: 't1', title: 'Food drive', date: '2027-03-05', time: '9:00', signups: 4 },
      { id: 't2', title: 'Cancelled thing', date: '2027-03-06', cancelled: true },
      { id: 't3', title: 'Next month', date: '2027-04-01' },
    ],
    assignments: [{ id: 'a1', title: 'Reflection', club: 'Key Club', due_date: '2027-03-20' }],
    billing: { renewsOn: '2027-03-31', trialEndsAt: null, invoices: [{ number: 'INV-1', due_date: '2027-03-15' }] },
  })
  assert.deepEqual(items.map((i) => `${i.date} ${i.kind}`), [
    '2027-03-01 locked',
    '2027-03-05 event',
    '2027-03-15 invoice',
    '2027-03-20 deadline',
    '2027-03-20 term_end',
    '2027-03-20 assignment',
    '2027-03-31 renewal',
  ])
  const ev = items.find((i) => i.kind === 'event')
  assert.equal(ev.signups, 4)
  assert.equal(ev.name, 'Food drive')
  assert.equal(items.find((i) => i.kind === 'deadline').hours, 40)
})

test('adviser calendar: nothing without a range; co-advisers get no billing', () => {
  assert.deepEqual(buildCalendar({ range: null }), [])
  const items = buildCalendar({ range: monthRange('2027-03'), billing: null, policy: { goals: {} } })
  assert.deepEqual(items, [])
})
