// One timeline per customer (#1337), shown in a school's or organization's
// Notes dialog. Pure: merges rows already read from the database into one
// list, newest first. Admin-only and English, like the rest of the panel.

export const TIMELINE_LIMIT = 300

const money = (n) => (n == null ? null : `$${Number(n).toFixed(2)}`)

const EVENT = {
  invoice_sent: ['invoice', (e) => `Invoice ${e.invoice_number || ''} sent`],
  invoice_paid: ['payment', (e) => `Invoice ${e.invoice_number || ''} paid`],
  invoice_void: ['invoice', (e) => `Invoice ${e.invoice_number || ''} voided`],
  invoice_claimed: ['claim', (e) => `They said ${e.invoice_number || 'an invoice'} is paid`],
  invoice_claim_rejected: ['claim', (e) => `${e.invoice_number || 'Invoice'}: payment not matched`],
  invoice_pending: ['claim', (e) => `${e.invoice_number || 'Invoice'}: pending at the bank`],
  refund_started: ['refund', () => 'Cancellation started (asked them to confirm)'],
  refund_confirmed: ['refund', () => 'They confirmed cancelling'],
  refund_sent: ['refund', () => 'Refund sent'],
  refund_withdrawn: ['refund', () => 'Cancellation withdrawn'],
  status_paid: ['payment', () => 'Marked paid'],
  status_unpaid: ['payment', () => 'Marked unpaid'],
  status_rejected: ['payment', () => 'Payment confirmation rejected'],
}
const STAGE = { before: '3 days before it was due', due: 'on the due day', after: '7 days late' }
const BULK = /^Bulk email sent: /
const CHANGE = [
  [/\/price$/, 'Price changed'],
  [/\/plan$/, 'Plan changed'],
  [/\/due-date$/, 'Renewal date changed'],
  [/\/notes$/, 'Payment notes changed'],
]
export const changeLabel = (path) => (CHANGE.find(([re]) => re.test(path)) || [null, 'Account changed'])[1]

/**
 * @param src {
 *   events:    payment_events + invoice_number [{ id, event_type, amount, notes, created_at, invoice_number }]
 *   reminders: [{ invoice_number, stage, sent_at, sent_to, status }]
 *   notes:     [{ id, body, created_at, author }]
 *   tasks:     [{ id, title, created_at, done_at, created_by_name, done_by_name, assigned_name }]
 *   activity:  admin_activity on this customer [{ id, method, path, status, created_at, admin }]
 *   coupons:   [{ id, kind, percent_off, free_months, code_hint, created_at, redeemed_at, status }]
 *   notices:   payment notices to this customer [{ id, message, created_at }]
 * }
 */
export function buildTimeline(src) {
  const out = []
  const push = (at, type, title, detail = null, by = null) => { if (at) out.push({ at: new Date(at).toISOString(), type, title, detail, by }) }
  for (const e of src.events || []) {
    const [type, title] = EVENT[e.event_type] || ['payment', () => e.event_type]
    push(e.created_at, type, title(e), [money(e.amount), e.notes].filter(Boolean).join(' · ') || null)
  }
  for (const r of src.reminders || []) {
    push(r.sent_at, 'email', `Invoice reminder for ${r.invoice_number}`, `${STAGE[r.stage] || r.stage}${r.status === 'logged' ? ' · test address, not emailed' : r.status === 'failed' ? ' · failed to send' : ''}`)
  }
  for (const n of src.notes || []) {
    if (BULK.test(n.body)) push(n.created_at, 'email', 'Bulk email', n.body.replace(BULK, ''), n.author)
    else push(n.created_at, 'note', 'Note', n.body, n.author)
  }
  for (const t of src.tasks || []) {
    push(t.created_at, 'task', `Follow-up added: ${t.title}`, t.assigned_name ? `For ${t.assigned_name}` : null, t.created_by_name)
    if (t.done_at) push(t.done_at, 'task', `Follow-up done: ${t.title}`, null, t.done_by_name)
  }
  for (const a of src.activity || []) {
    if (a.status && a.status >= 400) continue
    // Marking paid / unpaid by hand already has its own payment row.
    if (/\/payment$/.test(a.path)) continue
    push(a.created_at, 'change', changeLabel(a.path), null, a.admin)
  }
  for (const c of src.coupons || []) {
    const what = c.kind === 'percent' ? `${Number(c.percent_off)}% off` : `${c.free_months} free month${c.free_months === 1 ? '' : 's'}`
    push(c.created_at, 'coupon', `Coupon made: ${what}`, `…${c.code_hint}`)
    if (c.redeemed_at) push(c.redeemed_at, 'coupon', `Coupon used: ${what}`, null)
  }
  for (const n of src.notices || []) push(n.created_at, 'email', 'Payment notice sent', String(n.message || '').slice(0, 200))
  out.sort((a, b) => b.at.localeCompare(a.at))
  return out.slice(0, TIMELINE_LIMIT)
}

// The admin activity paths that change one school or organization (plan,
// price, due date, paid/unpaid, payment notes). Invoices, notices and notes
// have their own rows above.
export function activityPathPattern(kind, id) {
  const safe = String(id).replace(/[^A-Za-z0-9_-]/g, '')
  return `^/api/${kind === 'school' ? 'school' : 'organization'}/admin/${safe}(/|$)`
}
