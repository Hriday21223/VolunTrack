import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supervisorEmailState, SUPERVISOR_REQUEST_SUBJECT, scrubSubject } from '../server/emailLog.js'
import { draftWorthKeeping, draftFields, parseDraft, DRAFT_DAYS } from '../src/lib/logDraft.js'
import { hourTotals } from '../src/lib/hourTotals.js'

test('supervisor email status in plain states (#1795)', () => {
  assert.equal(supervisorEmailState('sent'), 'sent')
  assert.equal(supervisorEmailState('delivered'), 'delivered')
  assert.equal(supervisorEmailState('opened'), 'delivered')
  assert.equal(supervisorEmailState('soft_bounce'), 'delayed')
  assert.equal(supervisorEmailState('hard_bounce'), 'bounced')
  assert.equal(supervisorEmailState('blocked'), 'bounced')
  assert.equal(supervisorEmailState('failed'), 'bounced')
  assert.equal(supervisorEmailState('spam'), 'spam')
  assert.equal(supervisorEmailState('not_sent'), 'not_sent')
  assert.equal(supervisorEmailState(undefined), null)
  // The log stores the subject scrubbed; this one must survive unchanged.
  assert.equal(scrubSubject(SUPERVISOR_REQUEST_SUBJECT), SUPERVISOR_REQUEST_SUBJECT)
})

test('a Log Hours draft keeps typed fields only (#1795)', () => {
  assert.equal(draftWorthKeeping({ activity: '', date: '2026-12-28', category: 'Education' }), false)
  assert.equal(draftWorthKeeping({ activity: ' Food bank ' }), true)
  const kept = draftFields({ activity: 'Food bank', proof: { dataUrl: 'x' }, supervisorSignature: 'data:', verificationToken: 't', notes: 'n' })
  assert.deepEqual(kept, { activity: 'Food bank', notes: 'n' })
})

test('a stored draft is offered only while fresh and readable', () => {
  const now = Date.parse('2026-12-28T12:00:00Z')
  const raw = JSON.stringify({ form: { activity: 'Library', proof: 'big' }, savedAt: '2026-12-27T12:00:00Z' })
  assert.deepEqual(parseDraft(raw, now), { form: { activity: 'Library' }, savedAt: '2026-12-27T12:00:00Z' })
  const old = JSON.stringify({ form: { activity: 'Library' }, savedAt: new Date(now - (DRAFT_DAYS + 1) * 86_400_000).toISOString() })
  assert.equal(parseDraft(old, now), null)
  assert.equal(parseDraft('{not json', now), null)
  assert.equal(parseDraft(null, now), null)
  assert.equal(parseDraft(JSON.stringify({ form: { activity: '' }, savedAt: '2026-12-27T12:00:00Z' }), now), null)
})

test('hour totals split approved, waiting and not sent; rejected count nowhere', () => {
  const t = hourTotals([
    { hours: 2, verificationStatus: 'approved' },
    { hours: 1.5, verification_status: 'pending' },
    { hours: 3, verificationStatus: 'none' },
    { hours: 1 },
    { hours: 5, verificationStatus: 'rejected' },
  ])
  assert.deepEqual(t, { total: 7.5, approved: 2, pending: 1.5, notSent: 4 })
  assert.deepEqual(hourTotals(null), { total: 0, approved: 0, pending: 0, notSent: 0 })
})
