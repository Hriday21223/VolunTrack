import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readSendAt, MAX_SCHEDULE_DAYS } from '../server/routes/announcements.js'
import { readRecent } from '../server/adminRecent.js'

test('scheduled announcements: when to send (#1237)', () => {
  const now = Date.parse('2026-12-08T12:00:00Z')
  assert.deepEqual(readSendAt(null, now), { at: null })
  assert.deepEqual(readSendAt('2026-12-08T12:00:30Z', now), { at: null }, 'under a minute away sends now')
  assert.deepEqual(readSendAt('2026-12-01T00:00:00Z', now), { at: null }, 'already past (an approval that waited) sends now')
  assert.equal(readSendAt('2026-12-09T09:00:00Z', now).at.toISOString(), '2026-12-09T09:00:00.000Z')
  assert.match(readSendAt('soon', now).error, /valid/)
  assert.match(readSendAt(new Date(now + (MAX_SCHEDULE_DAYS + 1) * 864e5).toISOString(), now).error, /60 days/)
})

test('recently viewed keeps only admin-panel links and known kinds (#1237)', () => {
  assert.deepEqual(readRecent({ kind: 'school', id: 'sch_1', title: ' Demo  High ', detail: 'School', to: '/admin/schools?q=VT-SCH-1' }),
    { kind: 'school', id: 'sch_1', title: 'Demo High', detail: 'School', to: '/admin/schools?q=VT-SCH-1' })
  assert.equal(readRecent({ kind: 'person', id: 'u', title: 'x', to: 'https://evil.test/admin/users' }), null)
  assert.equal(readRecent({ kind: 'person', id: 'u', title: 'x', to: '//evil.test' }), null)
  assert.equal(readRecent({ kind: 'person', id: 'u', title: 'x', to: '/settings' }), null)
  assert.equal(readRecent({ kind: 'secret', id: 'u', title: 'x', to: '/admin/users' }), null)
  assert.equal(readRecent({ kind: 'person', id: 'u', title: '', to: '/admin/users' }), null)
})
