// Overdue invoice reminders (#1269): the pure part, tested in
// tests/invoiceReminders.test.js. An unpaid invoice with a due date gets up to
// three emails: 3 days before, on the day, and 7 days after. Each stage has a
// window, so a day the job didn't run is caught up, but only the stage for
// today is sent (never two at once), and a stage is sent once per invoice.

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
export function reminderSubject(stage, invoiceNumber) {
  if (stage === 'before') return `Reminder: invoice ${invoiceNumber} is due in 3 days`
  if (stage === 'due') return `Reminder: invoice ${invoiceNumber} is due today`
  return `Invoice ${invoiceNumber} is past due`
}

/** The first line of the email for a stage. */
export function reminderIntro(stage, dueText) {
  if (stage === 'before') return `A friendly reminder: this invoice is due on ${dueText}.`
  if (stage === 'due') return `This invoice is due today (${dueText}).`
  return `This invoice was due on ${dueText} and we haven’t recorded a payment yet. If you’ve already paid, thank you, and please reply from your dashboard so we can match it.`
}
