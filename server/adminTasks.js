// The admin team's to-do list (#1267) and customer follow-ups (#1266): pure
// checks, tested in tests/adminTasks.test.js, plus the shared queries.
import { query } from './db.js'

export const MAX_TITLE = 200
export const MAX_NOTES = 1000
export const MAX_NOTE = 1000
export const MAX_OPEN_TASKS = 500
export const STAGES = ['interested', 'trial', 'paying', 'renewal_due', 'lost']
export const STAGE_LABEL = { interested: 'Interested', trial: 'Trial', paying: 'Paying', renewal_due: 'Renewal due', lost: 'Not now' }
// What a task can point at, and the area an admin needs to link it.
export const LINK_AREA = { school: 'schools', organization: 'schools', person: 'users', thread: 'inbox' }
export const CUSTOMER_KINDS = ['school', 'organization']

const DAY = /^\d{4}-\d{2}-\d{2}$/
const realDay = (s) => DAY.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s)
const clean = (s, max) => String(s ?? '').replace(/\r\n/g, '\n').trim().slice(0, max)

/** { title, notes, assignedTo, dueOn, link } from a request, or { error }. */
export function readTask(body, { partial = false } = {}) {
  const out = {}
  if (!partial || body?.title !== undefined) {
    const title = String(body?.title ?? '').replace(/\s+/g, ' ').trim()
    if (!title) return { error: 'Write what needs doing.' }
    if (title.length > MAX_TITLE) return { error: `Keep it under ${MAX_TITLE} characters.` }
    out.title = title
  }
  if (!partial || body?.notes !== undefined) out.notes = clean(body?.notes, MAX_NOTES) || null
  if (!partial || body?.dueOn !== undefined) {
    const due = body?.dueOn ? String(body.dueOn) : null
    if (due && !realDay(due)) return { error: 'Pick a real due date.' }
    out.dueOn = due
  }
  if (!partial || body?.assignedTo !== undefined) out.assignedTo = body?.assignedTo ? String(body.assignedTo).slice(0, 80) : null
  if (!partial || body?.link !== undefined) {
    const l = body?.link
    if (l && l.kind) {
      if (!LINK_AREA[l.kind] || !l.id) return { error: 'That link isn’t something a task can point at.' }
      out.link = { kind: l.kind, id: String(l.id).slice(0, 80) }
    } else out.link = null
  }
  return out
}

/** A customer note's text, or { error }. */
export function readNote(body) {
  const text = clean(body?.body, MAX_NOTE + 1)
  if (!text) return { error: 'Write a note.' }
  if (text.length > MAX_NOTE) return { error: `Keep a note under ${MAX_NOTE} characters.` }
  return { text }
}

/** Stage and last-contact date, or { error }. Each is optional. */
export function readCustomerInfo(body, today) {
  const out = {}
  if (body?.stage !== undefined) {
    if (body.stage !== null && body.stage !== '' && !STAGES.includes(body.stage)) return { error: 'Pick a stage from the list.' }
    out.stage = body.stage || null
  }
  if (body?.lastContactOn !== undefined) {
    const d = body.lastContactOn ? String(body.lastContactOn) : null
    if (d && !realDay(d)) return { error: 'Pick a real date.' }
    if (d && today && d > today) return { error: 'The last contact can’t be in the future.' }
    out.lastContactOn = d
  }
  return out
}

/** 'overdue' | 'today' | 'soon' (next 7 days) | 'later' | 'none' for a due date. */
export function dueState(dueOn, today) {
  if (!dueOn) return 'none'
  if (dueOn < today) return 'overdue'
  if (dueOn === today) return 'today'
  const days = (Date.parse(`${dueOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 864e5
  return days <= 7 ? 'soon' : 'later'
}

export const TODAY_SQL = `(now() AT TIME ZONE 'America/Chicago')::date`

export const TASK_SELECT = `SELECT t.id, t.title, t.notes, t.assigned_to, a.name AS assigned_name, to_char(t.due_on, 'YYYY-MM-DD') AS due_on,
    t.link_kind, t.link_id, t.link_label, t.created_by, c.name AS created_name, t.created_at, t.done_at, d.name AS done_name
  FROM admin_tasks t
  LEFT JOIN users a ON a.id = t.assigned_to
  LEFT JOIN users c ON c.id = t.created_by
  LEFT JOIN users d ON d.id = t.done_by`

export function linkPath(kind, id) {
  if (kind === 'school') return `/admin/schools?crm=${encodeURIComponent(id)}`
  if (kind === 'organization') return `/admin/organizations?crm=${encodeURIComponent(id)}`
  if (kind === 'person') return `/admin/people?user=${encodeURIComponent(id)}`
  if (kind === 'thread') return `/admin/inbox?thread=${encodeURIComponent(id)}`
  return null
}

export const taskJson = (r) => ({
  id: r.id, title: r.title, notes: r.notes, assignedTo: r.assigned_to, assignedName: r.assigned_name || null, dueOn: r.due_on,
  link: r.link_kind ? { kind: r.link_kind, id: r.link_id, label: r.link_label, to: linkPath(r.link_kind, r.link_id) } : null,
  createdBy: r.created_by, createdName: r.created_name || null, createdAt: r.created_at,
  doneAt: r.done_at, doneName: r.done_name || null,
})

/** My open tasks that are due today or overdue, for the morning email. */
export async function tasksDueFor(adminId) {
  const { rows } = await query(
    `${TASK_SELECT} WHERE t.assigned_to = $1 AND t.done_at IS NULL AND t.due_on IS NOT NULL AND t.due_on <= ${TODAY_SQL}
      ORDER BY t.due_on, t.created_at LIMIT 20`,
    [adminId],
  )
  return rows.map(taskJson)
}

/** A label for a linked thing, checked to exist: → string or null. */
export async function linkLabel(kind, id) {
  if (kind === 'school') return (await query('SELECT name FROM schools WHERE id = $1', [id])).rows[0]?.name || null
  if (kind === 'organization') return (await query('SELECT name FROM organizations WHERE id = $1', [id])).rows[0]?.name || null
  if (kind === 'person') {
    const { rows: [u] } = await query('SELECT name, email FROM users WHERE id = $1', [id])
    return u ? (u.name || u.email) : null
  }
  if (kind === 'thread') {
    const { rows: [m] } = await query(`SELECT name, subject FROM contact_messages WHERE thread_id = $1 ORDER BY created_at LIMIT 1`, [id])
    return m ? `${m.name || 'Someone'}: ${m.subject || 'Message'}` : null
  }
  return null
}
