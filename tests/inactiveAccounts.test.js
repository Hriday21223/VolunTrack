import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inactiveDeadline, warningEmail, reactivatedEmail, INACTIVE_MONTHS, WARN_DAYS } from '../server/inactiveAccounts.js'

test('inactive accounts: 18 months after last use, warned 30 and 7 days before', () => {
  assert.equal(INACTIVE_MONTHS, 18)
  assert.deepEqual(WARN_DAYS, [30, 7])
  const now = new Date('2026-12-05T00:00:00Z')
  assert.equal(inactiveDeadline('2025-08-01T00:00:00Z', now).toISOString(), '2027-02-01T00:00:00.000Z')
})

test('inactive accounts: never sooner than a full first warning', () => {
  const now = new Date('2026-12-05T00:00:00Z')
  // Last used three years ago (an old account seen for the first time): still 30 days' notice.
  assert.equal(inactiveDeadline('2023-01-01T00:00:00Z', now).toISOString(), '2027-01-04T00:00:00.000Z')
})

test('inactive accounts: the warning names the date, says nothing is deleted, and escapes the name', () => {
  const e = warningEmail({ name: '<b>Maya</b> Lopez', email: 'maya@example.com', language: 'en', deadline: '2027-06-01T00:00:00Z' })
  assert.match(e.subject, /Jun 1, 2027/)
  assert.match(e.html, /Nothing in it is deleted/)
  assert.doesNotMatch(e.html, /<b>Maya/)
  const es = warningEmail({ name: 'Maya', email: 'm@x.com', language: 'es', deadline: '2027-06-01T00:00:00Z' })
  assert.match(es.subject, /inactiva/)
})

test('inactive accounts: the reactivated note is translated', () => {
  assert.match(reactivatedEmail({ name: 'Maya', language: 'en' }).subject, /active again/)
  assert.match(reactivatedEmail({ name: 'Maya', language: 'fr' }).subject, /de nouveau actif/)
})

test('inactive accounts: the PIN email shows the PIN and who is helping, in their language', async () => {
  const { reactivatePinEmail } = await import('../server/inactiveAccounts.js')
  const school = reactivatePinEmail({ name: 'Maya', language: 'en', code: '482913', who: 'Demo <High>' })
  assert.match(school.html, /482913/)
  assert.match(school.html, /Demo &lt;High&gt; is helping/)
  const team = reactivatePinEmail({ name: 'Maya', language: 'es', code: '482913', who: null })
  assert.match(team.html, /El equipo de VolunTrack/)
})
