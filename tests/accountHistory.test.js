import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scrubSubject, statusFromResult, brevoStatus } from '../server/emailLog.js'
import { mergeEvents, MAX_EVENTS } from '../server/accountHistory.js'

test('email check hides codes in subjects but keeps years and small numbers', () => {
  assert.equal(scrubSubject('123456 is your VolunTrack sign-in code'), '•••• is your VolunTrack sign-in code')
  assert.equal(scrubSubject('Your code VT-7K2M9Q'), 'Your code ••••')
  assert.equal(scrubSubject('Your 2026 year in review'), 'Your 2026 year in review')
  assert.equal(scrubSubject('You logged 5 hours'), 'You logged 5 hours')
})

test('email check: send results and Brevo events become plain statuses', () => {
  assert.equal(statusFromResult({ sent: true }).status, 'sent')
  assert.equal(statusFromResult({ sent: false, deferred: true }).status, 'not_sent')
  assert.equal(statusFromResult({ sent: false, error: 'Brevo returned 401' }).status, 'failed')
  assert.equal(statusFromResult({ sent: false }).detail, 'No email provider is set up')
  assert.equal(brevoStatus('hard_bounce'), 'hard_bounce')
  assert.equal(brevoStatus('invalid_email'), 'hard_bounce')
  assert.equal(brevoStatus('something_new'), null)
})

test('account history: newest first, capped, undated left out', () => {
  const out = mergeEvents([[{ at: '2026-01-01', text: 'a' }, { at: null, text: 'x' }], [{ at: '2026-03-01', text: 'b' }]])
  assert.deepEqual(out.map((e) => e.text), ['b', 'a'])
  const many = Array.from({ length: MAX_EVENTS + 20 }, (_, i) => ({ at: new Date(2026, 0, 1, 0, i).toISOString(), text: String(i) }))
  assert.equal(mergeEvents([many]).length, MAX_EVENTS)
})
