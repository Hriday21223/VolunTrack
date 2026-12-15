// What a customer writes as the payment reference on a bank transfer (#1479).
// Shared by the app's "How to pay" box (PaymentDetails.jsx) and the emails
// (paymentInstructionsHtml() in server/email.js), so both show the same.
//
// The reference is the customer's own Account ID, filled in for them. The
// admin's *Payment reference* text (Admin → Settings) may say where it goes
// with {accountId}, e.g. "{accountId} + invoice number"; any other text is
// shown under the ID as a note, unless it only says to use the Account ID.

const ONLY_SAYS_USE_ID = /^(please\s+)?(use|quote|write|put|include|add)\s+(your|the)\s+account\s*id\b[^.]{0,40}\.?$/i
const PLACEHOLDER = /\{\s*account\s*id\s*\}/gi

export function paymentReference(text, accountCode) {
  const code = String(accountCode ?? '').trim()
  const t = String(text ?? '').trim()
  if (!code) return { value: t, note: '' }
  if (t.search(PLACEHOLDER) !== -1) return { value: t.replace(PLACEHOLDER, code), note: '' }
  return { value: code, note: t && !ONLY_SAYS_USE_ID.test(t) ? t : '' }
}
