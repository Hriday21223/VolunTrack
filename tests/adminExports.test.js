import { test } from 'node:test'
import assert from 'node:assert/strict'
import { usersCsv } from '../server/routes/adminUsers.js'
import { invoicesCsv } from '../server/routes/invoices.js'
import { weeklySummaryEmail } from '../server/weeklySummary.js'

test('users CSV: plain role names, formula-safe cells, test accounts marked', () => {
  const csv = usersCsv([{ account_code: 'VT-USR-AAAAAA', name: '=HYPERLINK("x")', email: 'a@test.com', role: 'org', created_at: '2026-12-01T10:00:00Z' }])
  const line = csv.split('\r\n')[1]
  assert.match(line, /^VT-USR-AAAAAA,"'=HYPERLINK\(""x""\)",a@test\.com,Organization,/)
  assert.match(line, /,Yes$/)
})

test('invoices CSV: customer name, amounts with cents, deleted customers named', () => {
  const csv = invoicesCsv([{ invoice_number: 'INV-1', customer: null, entity_type: 'school', amount: '45', status: 'sent', created_at: '2026-12-01T10:00:00Z', due_date: '2026-12-15' }])
  assert.match(csv.split('\r\n')[1], /^INV-1,\(deleted\),School,45\.00,,,sent,,,2026-12-01,2026-12-15,,,$/)
})

test('weekly summary email: counts only, plurals right', () => {
  const e = weeklySummaryEmail({ signups: { total: 1, byRole: [{ role: 'parent', n: 1 }] }, hours: { hours: 2, entries: 1, people: 1 }, chats: { started: 0, still_open: 0, waiting: 0 }, errors: { groups: 0, newGroups: 0 }, unpaid: { count: 0, total: 0, overdue: 0 } }, 'https://x.test')
  assert.equal(e.subject, 'VolunTrack this week: 1 sign-up, 2 hours logged')
  assert.match(e.html, /1 \(1 parent\)/)
  assert.match(e.html, /1 entry by 1 person/)
})
