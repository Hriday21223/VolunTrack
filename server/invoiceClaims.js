// "I've paid" on an invoice (#1312): the customer gives the bank confirmation
// or reference number for a payment, and the invoice waits for an admin to
// match it and mark it paid. Paying several invoices with one payment is off
// unless the admin turned it on for that school or organization. Pure, for tests.

export const MAX_REFERENCE = 100
export const MAX_CLAIM_INVOICES = 12 // the most pay-ahead invoices open at once
export const MAX_REJECT_NOTE = 500

/**
 * Checks what the customer sent. Returns { ids, reference } or { error }.
 * payTogether: whether this account may cover several invoices with one payment.
 */
export function readClaim(body, { payTogether = false } = {}) {
  const raw = Array.isArray(body?.invoiceIds) ? body.invoiceIds : body?.invoiceId ? [body.invoiceId] : []
  const ids = [...new Set(raw.map((x) => String(x || '').trim()).filter(Boolean))]
  if (!ids.length) return { error: 'Pick the invoice you paid.' }
  if (ids.length > MAX_CLAIM_INVOICES) return { error: `Pick up to ${MAX_CLAIM_INVOICES} invoices.` }
  if (ids.length > 1 && !payTogether) return { error: 'Each invoice needs its own payment. Send the confirmation number for one invoice at a time.', status: 403 }
  const reference = String(body?.reference ?? '').replace(/\s+/g, ' ').trim()
  if (!reference) return { error: 'Type the confirmation or reference number from your bank.' }
  if (reference.length > MAX_REFERENCE) return { error: `The confirmation number can be up to ${MAX_REFERENCE} characters.` }
  return { ids, reference }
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
