// Pure helpers for the #1805 extras (#1837, server/routes/extras.js): Task
// Maker budgets, short online tasks and mentor messages. No database here;
// tests/extras.test.js covers them.
import { csvCell } from '../src/lib/csv.js'

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)
const oneLine = (v, max) => clean(v, max).replace(/\s+/g, ' ')

export const DESCRIPTION_MAX = 200
export const MAX_AMOUNT_CENTS = 10_000_000 // $100,000
export const MAX_MILES = 5000
export const MAX_EXPENSES = 2000

// A plain YYYY-MM-DD that is a real date, not in the future beyond a day of
// time-zone slack and not before 2000.
export function readDay(v, now = new Date()) {
  const s = String(v || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(`${s}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null
  if (s < '2000-01-01') return null
  if (d.getTime() > now.getTime() + 36 * 3600 * 1000) return null
  return s
}

// POST /api/extras/budget body → { value } or { error }.
export function readExpense(body, now = new Date()) {
  const b = body && typeof body === 'object' ? body : {}
  const kind = b.kind === 'mileage' ? 'mileage' : b.kind === 'cost' ? 'cost' : null
  if (!kind) return { error: 'Pick a cost or miles.' }
  const spentOn = readDay(b.spentOn, now)
  if (!spentOn) return { error: 'Pick a real date, not in the future.' }
  const description = oneLine(b.description, DESCRIPTION_MAX)
  if (!description) return { error: 'Say what it was for.' }
  const taskId = b.taskId == null || b.taskId === '' ? null : String(b.taskId)
  if (taskId && !/^[A-Za-z0-9_-]{1,80}$/.test(taskId)) return { error: 'Pick one of your tasks.' }
  if (kind === 'cost') {
    const n = Number(b.amount)
    if (!Number.isFinite(n) || n <= 0) return { error: 'Type an amount over zero.' }
    const cents = Math.round(n * 100)
    if (cents > MAX_AMOUNT_CENTS) return { error: 'That amount is too large.' }
    return { value: { kind, spentOn, description, taskId, amountCents: cents, miles: null } }
  }
  const miles = Math.round(Number(b.miles) * 10) / 10
  if (!Number.isFinite(miles) || miles <= 0) return { error: 'Type the miles driven.' }
  if (miles > MAX_MILES) return { error: 'That is too many miles for one entry.' }
  return { value: { kind, spentOn, description, taskId, amountCents: 0, miles } }
}

export function expenseTotals(rows) {
  let cents = 0
  let miles = 0
  for (const r of rows || []) {
    cents += Number(r.amount_cents) || 0
    miles += Number(r.miles) || 0
  }
  return { amount: Math.round(cents) / 100, miles: Math.round(miles * 10) / 10 }
}

export function expensesCsv(rows) {
  const head = ['Date', 'Type', 'Description', 'Event', 'Amount (USD)', 'Miles', 'Receipt']
  const lines = [head]
  for (const r of rows || []) {
    lines.push([
      r.spent_on,
      r.kind === 'mileage' ? 'Miles' : 'Cost',
      r.description,
      r.task_title || '',
      r.kind === 'cost' ? ((Number(r.amount_cents) || 0) / 100).toFixed(2) : '',
      r.kind === 'mileage' ? String(Number(r.miles) || 0) : '',
      r.has_receipt ? 'Yes' : 'No',
    ])
  }
  const t = expenseTotals(rows)
  lines.push(['Total', '', '', '', t.amount.toFixed(2), String(t.miles), ''])
  return '\uFEFF' + lines.map((r) => r.map(csvCell).join(',')).join('\r\n')
}

// Short online tasks.
export const MICRO_MAX_MINUTES = 240
export function readMicroMinutes(v) {
  if (v === null || v === '' || v === undefined) return { value: null }
  const n = Math.round(Number(v))
  if (!Number.isFinite(n) || n < 5 || n > MICRO_MAX_MINUTES) return { error: `Pick between 5 and ${MICRO_MAX_MINUTES} minutes.` }
  return { value: n }
}

export const PROOF_NOTE_MAX = 1000
export function readProof(body) {
  const note = clean(body?.note, PROOF_NOTE_MAX)
  if (note.length < 10) return { error: 'Say what you did in a sentence or two.' }
  const raw = String(body?.link || '').trim()
  let link = null
  if (raw) {
    try {
      const u = new URL(raw)
      if (u.protocol !== 'https:' || raw.length > 500) throw new Error('bad')
      link = u.toString()
    } catch {
      return { error: 'Use a full https:// link, or leave it empty.' }
    }
  }
  return { value: { note, link } }
}

// Hours for an approved short task: minutes rounded to the quarter hour, at
// least a quarter.
export function microHours(minutes) {
  const q = Math.round((Number(minutes) || 0) / 15) / 4
  return Math.max(0.25, q)
}

// Mentor messages must not carry ways to reach someone outside VolunTrack:
// email addresses, phone numbers, links or social handles.
export const MESSAGE_MAX = 1000
const EMAIL_RE = /[A-Za-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Za-z0-9-]+\s*(?:\.|\(dot\)|\[dot\])\s*[A-Za-z]{2,}/i
const LINK_RE = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|net|org|io|me|gg|app|co|ly|us)\b/i
const HANDLE_RE = /(?:^|\s)@[A-Za-z0-9_.]{2,}/
const SOCIAL_RE = /\b(?:snap(?:chat)?|insta(?:gram)?|whats\s?app|telegram|discord|tiktok|kik|signal|wechat|facebook|messenger)\b/i
export function contactDetailProblem(text) {
  const s = String(text || '')
  const digits = s.replace(/[\s().+-]/g, '').match(/\d{7,}/)
  if (EMAIL_RE.test(s) || digits || LINK_RE.test(s) || HANDLE_RE.test(s) || SOCIAL_RE.test(s)) {
    return 'Keep contact details out of messages: no emails, phone numbers, links or social accounts. Talk here, where your school can see it.'
  }
  return null
}

export function readMentorMessage(body) {
  const text = clean(body?.body, MESSAGE_MAX + 1)
  if (!text) return { error: 'Write a message first.' }
  if (text.length > MESSAGE_MAX) return { error: `Keep it to ${MESSAGE_MAX} characters.` }
  const problem = contactDetailProblem(text)
  if (problem) return { error: problem }
  return { value: text }
}

// First name and last initial, for what each side of a pair sees.
export function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Someone'
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0]
}
