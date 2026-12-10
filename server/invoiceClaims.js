// "I've paid" on an invoice (#1312): the customer gives the bank confirmation
// or reference number for a payment, and the invoice waits for an admin to
// match it and mark it paid. Paying several invoices with one payment is off
// unless the admin turned it on for that school or organization. Pure, for tests.

export const MAX_REFERENCE = 100
export const MAX_CLAIM_INVOICES = 12 // the most pay-ahead invoices open at once
export const MAX_REJECT_NOTE = 500

/**
 * Checks what the customer sent. Returns { ids, reference, paidOn, paidTime } or { error }.
 * payTogether: whether this account may cover several invoices with one payment.
 */
export function readClaim(body, { payTogether = false, today = null } = {}) {
  const raw = Array.isArray(body?.invoiceIds) ? body.invoiceIds : body?.invoiceId ? [body.invoiceId] : []
  const ids = [...new Set(raw.map((x) => String(x || '').trim()).filter(Boolean))]
  if (!ids.length) return { error: 'Pick the invoice you paid.' }
  if (ids.length > MAX_CLAIM_INVOICES) return { error: `Pick up to ${MAX_CLAIM_INVOICES} invoices.` }
  if (ids.length > 1 && !payTogether) return { error: 'Each invoice needs its own payment. Send the confirmation number for one invoice at a time.', status: 403 }
  const reference = String(body?.reference ?? '').replace(/\s+/g, ' ').trim()
  if (!reference) return { error: 'Type the confirmation or reference number from your bank.' }
  if (reference.length > MAX_REFERENCE) return { error: `The confirmation number can be up to ${MAX_REFERENCE} characters.` }
  const paid = readPaidWhen(body, today)
  if (paid.error) return { error: paid.error }
  return { ids, reference, paidOn: paid.paidOn, paidTime: paid.paidTime }
}

// When they say they paid (#1320): a day (YYYY-MM-DD) and a time (HH:MM, 24-hour,
// their own clock), both asked for on the form. Not after `today` (with a day
// to spare for time zones) and not more than MAX_PAID_DAYS back.
export const MAX_PAID_DAYS = 400
export function readPaidWhen(body, today) {
  const paidOn = String(body?.paidOn ?? '').trim()
  const paidTime = String(body?.paidTime ?? '').trim()
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(paidOn)
  const day = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN
  if (!m || new Date(day).toISOString().slice(0, 10) !== paidOn) return { error: 'Pick the day you paid.' }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(paidTime)) return { error: 'Pick the time you paid.' }
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(today || ''))
  if (t) {
    const now = Date.UTC(Number(t[1]), Number(t[2]) - 1, Number(t[3]))
    if (day > now + 86400000) return { error: 'The day you paid can’t be in the future.' }
    if (day < now - MAX_PAID_DAYS * 86400000) return { error: 'That day is too long ago. Check the date you paid.' }
  }
  return { paidOn, paidTime }
}

/** Where an invoice's "I've paid" stands: null, 'waiting' or 'rejected'. */
export function claimState(invoice) {
  if (!invoice?.claimed_at || invoice.status !== 'sent') return null
  return invoice.claim_rejected_at ? 'rejected' : 'waiting'
}

export function readRejectNote(note) {
  const text = String(note ?? '').replace(/\s+/g, ' ').trim()
  if (text.length > MAX_REJECT_NOTE) return { error: `Keep the note under ${MAX_REJECT_NOTE} characters.` }
  return { note: text }
}
