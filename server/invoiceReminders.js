// Overdue invoice reminders (#1269): the pure part, tested in
// tests/invoiceReminders.test.js. An unpaid invoice with a due date gets up to
// three emails: 3 days before, on the day, and 7 days after. Each stage has a
// window, so a day the job didn't run is caught up, but only the stage for
// today is sent (never two at once), and a stage is sent once per invoice.

import { et } from './emailStrings.js'

export const STAGES = [
  { id: 'before', from: -3, to: -1, label: '3 days before' },
  { id: 'due', from: 0, to: 6, label: 'On the due day' },
  { id: 'after', from: 7, to: 30, label: '7 days after' },
]
export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.id, s.label]))

const dayNum = (d) => Math.round(Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`) / 864e5)

/** The stage due today for an invoice due on `dueOn`, or null. */
export function reminderStage(dueOn, today) {
  if (!dueOn || !today) return null
  const days = dayNum(today) - dayNum(dueOn)
  return STAGES.find((s) => days >= s.from && days <= s.to)?.id || null
}

/** The subject line for a stage. */
export function reminderSubject(stage, invoiceNumber, lang = 'en') {
  const number = invoiceNumber
  if (stage === 'before') return et(lang, 'Reminder: invoice {number} is due in 3 days', { number })
  if (stage === 'due') return et(lang, 'Reminder: invoice {number} is due today', { number })
  return et(lang, 'Invoice {number} is past due', { number })
}

/** The first line of the email for a stage. */
export function reminderIntro(stage, dueText, lang = 'en') {
  const date = dueText
  if (stage === 'before') return et(lang, 'A friendly reminder: this invoice is due on {date}.', { date })
  if (stage === 'due') return et(lang, 'This invoice is due today ({date}).', { date })
  return et(lang, 'This invoice was due on {date} and we haven’t recorded a payment yet. If you’ve already paid, thank you, and please reply from your dashboard so we can match it.', { date })
}

// ---- Bulk email (#1272) ----

export const BULK_MAX = 200
export const BULK_SUBJECT_MAX = 150
export const BULK_MESSAGE_MAX = 5000

/** { subject, message, targets: [{ kind, id }] } from a request, or { error }. */
export function readBulkEmail(body) {
  const subject = String(body?.subject || '').replace(/\s+/g, ' ').trim()
  const message = String(body?.message || '').replace(/\r\n/g, '\n').trim()
  if (!subject) return { error: 'Write a subject.' }
  if (subject.length > BULK_SUBJECT_MAX) return { error: `Keep the subject under ${BULK_SUBJECT_MAX} characters.` }
  if (!message) return { error: 'Write the message.' }
  if (message.length > BULK_MESSAGE_MAX) return { error: `Keep the message under ${BULK_MESSAGE_MAX} characters.` }
  const raw = Array.isArray(body?.targets) ? body.targets : []
  const seen = new Set()
  const targets = []
  for (const t of raw) {
    const [kind, ...rest] = String(t).split(':')
    const id = rest.join(':')
    if (!['school', 'organization'].includes(kind) || !id || seen.has(`${kind}:${id}`)) continue
    seen.add(`${kind}:${id}`)
    targets.push({ kind, id })
  }
  if (!targets.length) return { error: 'Pick at least one school or organization.' }
  if (targets.length > BULK_MAX) return { error: `Pick up to ${BULK_MAX} at a time.` }
  return { subject, message, targets }
}

/** {name} in the subject or message becomes the customer's name. */
export const fillName = (text, name) => String(text).replace(/\{name\}/g, name || 'there')

/** One address per person: the first customer with an address keeps it. */
export function bulkRecipients(customers) {
  const out = []; const skipped = []; const seen = new Set()
  for (const c of customers) {
    const email = String(c.email || '').trim().toLowerCase()
    if (!email) { skipped.push({ ...c, reason: 'No contact email' }); continue }
    if (seen.has(email)) { skipped.push({ ...c, reason: 'Same email as another one picked' }); continue }
    seen.add(email)
    out.push({ ...c, email })
  }
  return { recipients: out, skipped }
}
