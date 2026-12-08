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

test('weekly summary email: a line per co-admin (#1235), names escaped', () => {
  const base = { signups: { total: 0, byRole: [] }, hours: { hours: 0, entries: 0, people: 0 }, chats: { started: 0, still_open: 0, waiting: 0 }, errors: { groups: 0, newGroups: 0 }, unpaid: { count: 0, total: 0, overdue: 0 } }
  assert.doesNotMatch(weeklySummaryEmail(base).html, /Your team/)
  const e = weeklySummaryEmail({ ...base, team: [
    { name: 'Sam <b>', actions: 12, refused: 2, inboxReplies: 1, helpChats: 3, approvalsAsked: 2, approvalsDeclined: 1 },
    { name: 'Ana', actions: 0, refused: 0, inboxReplies: 0, helpChats: 0, approvalsAsked: 0, approvalsDeclined: 0 },
  ] }, 'https://x.test')
  assert.match(e.html, /Your team/)
  assert.match(e.html, /Sam &lt;b&gt;/)
  assert.match(e.html, /12 changes, 1 Inbox reply, helped in 3 chats, asked for your OK 2 times \(1 declined\), refused 2 times/)
  assert.match(e.html, /Ana<\/td><td[^>]*>Nothing this week/)
})

test('admin access presets name only real areas (#1235)', async () => {
  const { PRESETS, AREA_IDS, MAX_TEMP_DAYS } = await import('../server/adminPermissions.js')
  assert.ok(PRESETS.length >= 3)
  for (const p of PRESETS) for (const a of p.areas) assert.ok(AREA_IDS.includes(a), `${p.id}: ${a}`)
  assert.equal(MAX_TEMP_DAYS, 30)
})
