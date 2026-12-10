import test from 'node:test'
import assert from 'node:assert/strict'
import { orgPathLocked } from '../server/orgLock.js'

test('an unpaid organization is kept out of what it manages', () => {
  for (const p of ['/api/organization/schools', '/api/organization/invite-school', '/api/announcements/org', '/api/announcements/org/a1/end',
    '/api/requirements/organization', '/api/storage/config', '/api/tenant/branding', '/api/school/reports/hours?from=1', '/api/audit', '/api/webhooks', '/api/api-keys']) {
    assert.equal(orgPathLocked(p), true, p)
  }
})

test('it can still pay, read notices and reach us', () => {
  for (const p of ['/api/invoices/mine', '/api/invoices/claim', '/api/invoices/pay-ahead', '/api/invoices/inv_1/checkout', '/api/coupons/redeem',
    '/api/settings/payment-instructions', '/api/announcements/mine', '/api/auth/me', '/api/notifications', '/api/help-desk/status', '/api/contact', '/api/referral/mine']) {
    assert.equal(orgPathLocked(p), false, p)
  }
})
