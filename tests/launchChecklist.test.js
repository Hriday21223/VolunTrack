import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildChecklist, checklistSummary, daysToLaunch } from '../server/launchChecklist.js'

const ready = {
  database: true, maintenanceOn: false, openIncidents: 0, liveCheck: { ok: true, hoursAgo: 2 }, sitemapPages: 40, robots: true,
  emailConfigured: true, emailOk: true, emailProvider: 'brevo', brevoWebhook: true, stripe: true, turnstile: true,
  jwt: true, encryption: true, transcript: true, cron: true, testAccounts: 5, testAccountsTotal: 5, appReview: true,
}

test('everything set up is all green', () => {
  const items = buildChecklist(ready)
  assert.deepEqual(checklistSummary(items), { ok: items.length, warn: 0, fail: 0 })
})

test('missing pieces are red or amber, with what to do', () => {
  const items = buildChecklist({ ...ready, stripe: false, database: false, transcript: false, liveCheck: null })
  const by = Object.fromEntries(items.map((i) => [i.id, i]))
  assert.equal(by.stripe.status, 'warn')
  assert.equal(by.database.status, 'fail')
  assert.equal(by.keys.status, 'fail')
  assert.match(by.keys.detail, /TRANSCRIPT_SIGNING_KEY/)
  assert.doesNotMatch(by.keys.detail, /JWT_SECRET/)
  assert.equal(by['live-check'].status, 'warn')
  assert.ok(items.every((i) => i.status === 'ok' || i.fix))
})

test('days to launch', () => {
  assert.equal(daysToLaunch('2026-12-15'), 46)
  assert.equal(daysToLaunch('2027-01-30'), 0)
  assert.equal(daysToLaunch('2027-02-01'), -2)
})
