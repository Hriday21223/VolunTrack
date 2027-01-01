import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { sameSideSql } from '../mainAdmin.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { notifyAdmins } from '../adminNotify.js'
import { readTask, taskJson, linkLabel, LINK_AREA, TASK_SELECT, TODAY_SQL, MAX_OPEN_TASKS } from '../adminTasks.js'

// Admin → Tasks (#1267): the team's to-do list. Every admin has it (no RULES
// entry). A task can be given to an admin with a due date and point at a
// school, organization, person or Inbox thread; pointing needs the area for
// that thing, and a co-admin without it sees the task but not what it points
// at. Open tasks given to me show in My work and the morning email.
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

// Hide what a task points at from an admin who can't open it.
export function forViewer(task, permissions) {
  if (!task.link || permissions.includes(LINK_AREA[task.link.kind])) return task
  return { ...task, link: { kind: task.link.kind, id: null, label: null, to: null } }
}

async function today() {
  const { rows: [r] } = await query(`SELECT to_char(${TODAY_SQL}, 'YYYY-MM-DD') AS d`)
  return r.d
}

async function team(viewer) {
  const { rows } = await query(`SELECT u.id, COALESCE(u.name, u.email) AS name, u.admin_away_at IS NOT NULL AS away FROM users u WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')} ORDER BY name`, [viewer])
  return rows
}

// GET /api/admin/tasks?view=mine|team|done&link=<kind>:<id>
router.get('/', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { permissions, isMain } = await adminAccess(me)
    const view = ['mine', 'team', 'done'].includes(req.query.view) ? req.query.view : 'mine'
    const params = [me]
    let where
    const link = String(req.query.link || '')
    if (link.includes(':')) {
      const [kind, ...rest] = link.split(':')
      if (!LINK_AREA[kind] || !permissions.includes(LINK_AREA[kind])) return res.status(403).json({ error: 'You can’t open that.' })
      params.push(kind, rest.join(':'))
      where = `t.link_kind = $2 AND t.link_id = $3 AND (t.done_at IS NULL OR t.done_at > now() - interval '30 days')`
    } else if (view === 'done') where = `t.done_at > now() - interval '30 days'`
    else if (view === 'team') where = 't.done_at IS NULL'
    else where = 't.done_at IS NULL AND (t.assigned_to = $1 OR (t.assigned_to IS NULL AND t.created_by = $1))'
    const order = view === 'done' && !link ? 't.done_at DESC' : 't.done_at IS NOT NULL, t.due_on ASC NULLS LAST, t.created_at DESC'
    const { rows } = await query(`${TASK_SELECT} WHERE ${where} AND ($1::text IS NOT NULL) ORDER BY ${order} LIMIT 300`, params)
    return res.json({ today: await today(), me, isMain, tasks: rows.map(taskJson).map((t) => forViewer(t, permissions)), admins: await team(me) })
  } catch (error) {
    console.error('tasks list failed:', error.message)
    return res.status(500).json({ error: 'Could not load the tasks.' })
  }
})

// Checks who it's for and what it points at. → { assignee, link } or { error, status }
async function checkTarget(t, me, permissions) {
  let assignee = null
  if (t.assignedTo) {
    const { rows: [a] } = await query(`SELECT id, name, admin_away_at FROM users WHERE id = $1 AND role = 'admin'`, [t.assignedTo])
    if (!a) return { error: 'That person isn’t an admin.', status: 400 }
    if (a.admin_away_at && a.id !== me) return { error: `${a.name || 'That admin'} is away right now. Pick someone else.`, status: 409 }
    assignee = a.id
  }
  let link = null
  if (t.link) {
    if (!permissions.includes(LINK_AREA[t.link.kind])) return { error: 'You can’t link a task to that.', status: 403 }
    const label = await linkLabel(t.link.kind, t.link.id)
    if (!label) return { error: 'That isn’t there any more.', status: 404 }
    link = { ...t.link, label: label.slice(0, 200) }
  }
  return { assignee, link }
}

function tellAssignee(assignee, me, title, dueOn) {
  if (!assignee || assignee === me) return
  query('SELECT name FROM users WHERE id = $1', [me]).then(({ rows: [u] }) => notifyAdmins([assignee], {
    kind: 'admin_task', title: `${u?.name || 'An admin'} gave you a task`, body: dueOn ? `${title} · due ${dueOn}` : title, link: '/admin/tasks',
  })).catch(() => {})
}

// POST /api/admin/tasks { title, notes, assignedTo, dueOn, link: { kind, id } }
router.post('/', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const t = readTask(req.body)
    if (t.error) return res.status(400).json({ error: t.error })
    const { permissions } = await adminAccess(me)
    const target = await checkTarget(t, me, permissions)
    if (target.error) return res.status(target.status).json({ error: target.error })
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM admin_tasks WHERE done_at IS NULL')
    if (n >= MAX_OPEN_TASKS) return res.status(429).json({ error: `The team has ${MAX_OPEN_TASKS} open tasks. Finish or delete some first.` })
    const id = uid('task')
    await query(
      `INSERT INTO admin_tasks (id, title, notes, assigned_to, due_on, link_kind, link_id, link_label, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, t.title, t.notes, target.assignee, t.dueOn, target.link?.kind || null, target.link?.id || null, target.link?.label || null, me],
    )
    tellAssignee(target.assignee, me, t.title, t.dueOn)
    const { rows: [row] } = await query(`${TASK_SELECT} WHERE t.id = $1`, [id])
    return res.status(201).json({ task: taskJson(row) })
  } catch (error) {
    console.error('task create failed:', error.message)
    return res.status(500).json({ error: 'Could not add the task.' })
  }
})

// The task, if this admin may change it: whoever made it, whoever it's for,
// or the main admin.
async function mine(id, me) {
  const { rows: [t] } = await query('SELECT * FROM admin_tasks WHERE id = $1', [String(id)])
  if (!t) return { error: 'That task is gone.', status: 404 }
  const { isMain, permissions } = await adminAccess(me)
  if (!isMain && t.created_by !== me && t.assigned_to !== me && t.assigned_to !== null) {
    return { error: 'Only the person it’s for, whoever made it or the main admin can change it.', status: 403 }
  }
  return { t, isMain, permissions }
}

// PUT /api/admin/tasks/:id { title?, notes?, assignedTo?, dueOn?, link? }
router.put('/:id', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const got = await mine(req.params.id, me)
    if (got.error) return res.status(got.status).json({ error: got.error })
    const t = readTask(req.body, { partial: true })
    if (t.error) return res.status(400).json({ error: t.error })
    const target = await checkTarget({ assignedTo: t.assignedTo, link: t.link }, me, got.permissions)
    if (target.error) return res.status(target.status).json({ error: target.error })
    const sets = ['updated_at = now()']
    const params = [got.t.id]
    const put = (col, v) => { params.push(v); sets.push(`${col} = $${params.length}`) }
    if (t.title !== undefined) put('title', t.title)
    if (t.notes !== undefined) put('notes', t.notes)
    if (t.dueOn !== undefined) put('due_on', t.dueOn)
    if (t.assignedTo !== undefined) put('assigned_to', target.assignee)
    if (t.link !== undefined) { put('link_kind', target.link?.kind || null); put('link_id', target.link?.id || null); put('link_label', target.link?.label || null) }
    await query(`UPDATE admin_tasks SET ${sets.join(', ')} WHERE id = $1`, params)
    if (t.assignedTo !== undefined && target.assignee !== got.t.assigned_to) tellAssignee(target.assignee, me, t.title || got.t.title, t.dueOn ?? null)
    const { rows: [row] } = await query(`${TASK_SELECT} WHERE t.id = $1`, [got.t.id])
    return res.json({ task: forViewer(taskJson(row), got.permissions) })
  } catch (error) {
    console.error('task update failed:', error.message)
    return res.status(500).json({ error: 'Could not save the task.' })
  }
})

// POST /api/admin/tasks/:id/done | /reopen
router.post('/:id/:action(done|reopen)', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const got = await mine(req.params.id, me)
    if (got.error) return res.status(got.status).json({ error: got.error })
    const done = req.params.action === 'done'
    await query(
      `UPDATE admin_tasks SET done_at = ${done ? 'now()' : 'NULL'}, done_by = $2, updated_at = now() WHERE id = $1`,
      [got.t.id, done ? me : null],
    )
    // Tell whoever made it when someone else finishes it.
    if (done && got.t.created_by && got.t.created_by !== me) {
      query('SELECT name FROM users WHERE id = $1', [me]).then(({ rows: [u] }) => notifyAdmins([got.t.created_by], {
        kind: 'admin_task', title: `${u?.name || 'An admin'} finished a task`, body: got.t.title, link: '/admin/tasks?view=done',
      })).catch(() => {})
    }
    const { rows: [row] } = await query(`${TASK_SELECT} WHERE t.id = $1`, [got.t.id])
    return res.json({ task: forViewer(taskJson(row), got.permissions) })
  } catch (error) {
    console.error('task done failed:', error.message)
    return res.status(500).json({ error: 'Could not update the task.' })
  }
})

// DELETE /api/admin/tasks/:id — whoever made it or the main admin.
router.delete('/:id', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { rows: [t] } = await query('SELECT created_by FROM admin_tasks WHERE id = $1', [String(req.params.id)])
    if (!t) return res.status(404).json({ error: 'That task is gone.' })
    const { isMain } = await adminAccess(me)
    if (!isMain && t.created_by !== me) return res.status(403).json({ error: 'Only whoever made it or the main admin can delete it.' })
    await query('DELETE FROM admin_tasks WHERE id = $1', [String(req.params.id)])
    return res.status(204).end()
  } catch (error) {
    console.error('task delete failed:', error.message)
    return res.status(500).json({ error: 'Could not delete the task.' })
  }
})

export default router
