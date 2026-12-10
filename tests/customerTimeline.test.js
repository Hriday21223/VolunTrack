import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTimeline, activityPathPattern, changeLabel } from '../server/customerTimeline.js'

test('merges every source, newest first', () => {
  const t = buildTimeline({
    events: [
      { event_type: 'invoice_sent', amount: '90', invoice_number: 'INV-1', created_at: '2026-12-01T10:00:00Z' },
      { event_type: 'invoice_paid', amount: '90', invoice_number: 'INV-1', created_at: '2026-12-05T10:00:00Z' },
      { event_type: 'refund_confirmed', amount: '40', notes: 'REF-000001: …', created_at: '2026-12-09T10:00:00Z' },
    ],
    reminders: [{ invoice_number: 'INV-1', stage: 'due', sent_at: '2026-12-03T10:00:00Z', status: 'sent' }],
    notes: [
      { body: 'Called the principal', created_at: '2026-12-02T10:00:00Z', author: 'Ana' },
      { body: 'Bulk email sent: Winter update', created_at: '2026-12-04T10:00:00Z', author: 'Ana' },
    ],
    tasks: [{ title: 'Call about renewal', created_at: '2026-12-06T10:00:00Z', done_at: '2026-12-07T10:00:00Z', created_by_name: 'Ana', done_by_name: 'Ben' }],
    activity: [
      { method: 'PATCH', path: '/api/school/admin/s1/plan', status: 200, created_at: '2026-12-08T10:00:00Z', admin: 'Ana' },
      { method: 'PATCH', path: '/api/school/admin/s1/price', status: 403, created_at: '2026-12-08T11:00:00Z', admin: 'Ana' },
    ],
    coupons: [{ kind: 'percent', percent_off: '20.00', code_hint: 'AB12', created_at: '2026-11-30T10:00:00Z', redeemed_at: null }],
    notices: [{ message: 'Please pay', created_at: '2026-11-29T10:00:00Z' }],
  })
  assert.deepEqual(t.map((x) => x.title), [
    'They confirmed cancelling', 'Plan changed', 'Follow-up done: Call about renewal', 'Follow-up added: Call about renewal',
    'Invoice INV-1 paid', 'Bulk email', 'Invoice reminder for INV-1', 'Note', 'Invoice INV-1 sent', 'Coupon made: 20% off', 'Payment notice sent',
  ])
  assert.equal(t.find((x) => x.title === 'Bulk email').detail, 'Winter update')
  assert.equal(t[0].detail, '$40.00 · REF-000001: …')
  assert.equal(t.find((x) => x.type === 'change').by, 'Ana')
})

test('activity paths and labels', () => {
  assert.equal(activityPathPattern('school', "s1'; DROP"), '^/api/school/admin/s1DROP(/|$)')
  assert.match('/api/organization/admin/o1/due-date', new RegExp(activityPathPattern('organization', 'o1')))
  assert.doesNotMatch('/api/organization/admin/o10/price', new RegExp(activityPathPattern('organization', 'o1')))
  assert.equal(changeLabel('/api/school/admin/s1/due-date'), 'Renewal date changed')
  assert.equal(buildTimeline({ activity: [{ method: 'PATCH', path: '/api/school/admin/s1/payment', status: 200, created_at: '2026-12-01' }] }).length, 0)
  assert.equal(changeLabel('/api/school/admin/s1'), 'Account changed')
})
