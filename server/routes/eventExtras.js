// Event extras (#1839, part of #1805), mounted at /api/event-extras. Each part
// is behind its own feature switch (server/featureSwitches.js):
//   background_checks — a school's list of adults and their check status
//   carpool           — parents' ride board for one event, adviser-approved
//   event_reschedule  — a Task Maker marks an event postponed or moves it
// Rules and checkers: server/eventExtras.js.

import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { uid } from '../ids.js'
import { recordAudit, AUDIT } from '../audit.js'
import { notify } from '../notifications.js'
import { canManageTask, refuseTaskAccess } from '../taskCohosts.js'
import { featureOnFor, adminOffList } from '../featureAccess.js'
import { schoolActiveCols, schoolIsActive, schoolInactiveMessage, schoolLimited, PENDING_LIMITED_MESSAGE } from '../schoolActive.js'
import { isObjectionable, OBJECTIONABLE_MESSAGE } from '../contentFilter.js'
import {
  readBackgroundCheck, readCarpoolPost, readReschedule, shortName, featureOnForSchool,
  MAX_CHECKS_PER_SCHOOL, MAX_OPEN_POSTS_PER_PARENT,
} from '../eventExtras.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

const OFF = { error: 'This feature is turned off.' }

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })

// School admins and co-admins of an active school with `key` switched on.
// Sets req.schoolId.
function schoolGate(key) {
  return async (req, res, next) => {
    try {
      const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
      if (!me?.school_id) return res.status(400).json({ error: 'No school linked to your account.' })
      const { rows: [school] } = await query(`SELECT ${schoolActiveCols('s')} FROM schools s WHERE s.id = $1`, [me.school_id])
      if (!school) return res.status(404).json({ error: 'School not found.' })
      if (!schoolIsActive(school)) return res.status(403).json({ error: schoolInactiveMessage(school) })
      if (schoolLimited(school) && req.method !== 'GET') return res.status(403).json({ error: PENDING_LIMITED_MESSAGE, pendingLimited: true })
      if (!(await featureOnForSchool(me.school_id, key))) return res.status(403).json({ ...OFF, featureOff: key })
      req.schoolId = me.school_id
      next()
    } catch (error) {
      console.error('event extras school check failed:', error)
      return res.status(500).json({ error: 'Could not check your school.' })
    }
  }
}

// ── Background checks ─────────────────────────────────────────────────────

const checkShape = (r) => ({
  id: r.id, personName: r.person_name, role: r.role, status: r.status,
  checkedOn: r.checked_on, checkedBy: r.checked_by, updatedAt: r.updated_at,
})
const CHECK_COLS = `id, person_name, role, status, to_char(checked_on, 'YYYY-MM-DD') AS checked_on, checked_by, updated_at`

router.get('/background-checks', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('background_checks'), async (req, res) => {
  try {
    const { rows } = await query(`SELECT ${CHECK_COLS} FROM background_checks WHERE school_id = $1 ORDER BY person_name`, [req.schoolId])
    return res.json({ checks: rows.map(checkShape) })
  } catch (error) {
    console.error('background checks read failed:', error)
    return res.status(500).json({ error: 'Could not load the list.' })
  }
})

router.post('/background-checks', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('background_checks'), async (req, res) => {
  const r = readBackgroundCheck(req.body, { today: today() })
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM background_checks WHERE school_id = $1', [req.schoolId])
    if (n >= MAX_CHECKS_PER_SCHOOL) return res.status(400).json({ error: 'The list is full. Remove someone first.' })
    const v = r.value
    const { rows: [row] } = await query(
      `INSERT INTO background_checks (id, school_id, person_name, role, status, checked_on, checked_by, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${CHECK_COLS}`,
      [uid('bgc'), req.schoolId, v.personName, v.role, v.status, v.checkedOn, v.checkedBy, req.auth.sub],
    )
    recordAudit(req, { action: AUDIT.BACKGROUND_CHECK_CHANGED, objectType: 'background_check', objectId: row.id, meta: { change: 'added', status: v.status } })
    return res.status(201).json({ check: checkShape(row) })
  } catch (error) {
    console.error('background check add failed:', error)
    return res.status(500).json({ error: 'Could not save it.' })
  }
})

router.put('/background-checks/:id', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('background_checks'), async (req, res) => {
  const r = readBackgroundCheck(req.body, { today: today() })
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const v = r.value
    const { rows: [row] } = await query(
      `UPDATE background_checks SET person_name = $3, role = $4, status = $5, checked_on = $6, checked_by = $7, recorded_by = $8, updated_at = now()
        WHERE id = $1 AND school_id = $2 RETURNING ${CHECK_COLS}`,
      [req.params.id, req.schoolId, v.personName, v.role, v.status, v.checkedOn, v.checkedBy, req.auth.sub],
    )
    if (!row) return res.status(404).json({ error: 'Not found.' })
    recordAudit(req, { action: AUDIT.BACKGROUND_CHECK_CHANGED, objectType: 'background_check', objectId: row.id, meta: { change: 'updated', status: v.status } })
    return res.json({ check: checkShape(row) })
  } catch (error) {
    console.error('background check update failed:', error)
    return res.status(500).json({ error: 'Could not save it.' })
  }
})

router.delete('/background-checks/:id', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('background_checks'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM background_checks WHERE id = $1 AND school_id = $2', [req.params.id, req.schoolId])
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    recordAudit(req, { action: AUDIT.BACKGROUND_CHECK_CHANGED, objectType: 'background_check', objectId: req.params.id, meta: { change: 'removed' } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('background check delete failed:', error)
    return res.status(500).json({ error: 'Could not remove it.' })
  }
})

// ── Carpool board ─────────────────────────────────────────────────────────
// Parents only. A parent sees the board for an upcoming event one of their
// linked children (a student at a school with the board on) signed up for,
// and only posts from parents at that same school, approved by its adviser.
// Students' names and contact details are never on it.

// The parent's (child, school, event) pairs the board is open for.
async function parentEvents(parentId) {
  const { rows } = await query(
    `SELECT DISTINCT c.id AS child_id, split_part(c.name, ' ', 1) AS child_first, c.school_id, t.id AS task_id, t.title,
            to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location, t.is_online
       FROM parent_child_links l
       JOIN users c ON c.id = l.child_id AND c.role = 'student' AND c.school_id IS NOT NULL
       JOIN public_task_signups s ON s.user_id = c.id AND s.status IN ('pending', 'approved')
       JOIN public_tasks t ON t.id = s.task_id AND t.status <> 'cancelled' AND t.date >= CURRENT_DATE
      WHERE l.parent_id = $1
      ORDER BY date, t.title`,
    [parentId],
  )
  const out = []
  const allowed = new Map()
  for (const r of rows) {
    if (!allowed.has(r.school_id)) allowed.set(r.school_id, await featureOnForSchool(r.school_id, 'carpool'))
    if (allowed.get(r.school_id)) out.push(r)
  }
  return out
}

const postShape = (r, mine) => ({
  id: r.id, taskId: r.task_id, kind: r.kind, seats: r.seats, note: r.note || '', status: r.status,
  name: shortName(r.parent_name),
  // Their own email, only when they ticked "Show my email" and it's approved.
  email: r.share_email && (mine || r.status === 'approved') ? r.parent_email : null,
  mine, createdAt: r.created_at,
})

router.get('/carpool/mine', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const events = await parentEvents(req.auth.sub)
    if (events.length === 0) return res.json({ events: [] })
    const { rows: posts } = await query(
      `SELECT p.*, u.name AS parent_name, u.email AS parent_email FROM carpool_posts p JOIN users u ON u.id = p.parent_id
        WHERE p.task_id = ANY($1::text[]) AND p.school_id = ANY($2::text[])
          AND (p.status = 'approved' OR p.parent_id = $3)
        ORDER BY p.created_at`,
      [events.map((e) => e.task_id), [...new Set(events.map((e) => e.school_id))], req.auth.sub],
    )
    // One board per event and school (two children at one event share it).
    const boards = new Map()
    for (const e of events) {
      const k = `${e.task_id}|${e.school_id}`
      if (!boards.has(k)) {
        boards.set(k, {
          taskId: e.task_id, title: e.title, date: e.date, time: e.time, location: e.is_online ? null : e.location,
          children: [],
          posts: posts.filter((p) => p.task_id === e.task_id && p.school_id === e.school_id).map((p) => postShape(p, p.parent_id === req.auth.sub)),
        })
      }
      boards.get(k).children.push({ id: e.child_id, firstName: e.child_first })
    }
    return res.json({ events: [...boards.values()] })
  } catch (error) {
    console.error('carpool board read failed:', error)
    return res.status(500).json({ error: 'Could not load the carpool board.' })
  }
})

router.post('/carpool', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const r = readCarpoolPost(req.body)
  if (r.error) return res.status(400).json({ error: r.error })
  if (r.value.note && isObjectionable(r.value.note)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE, objectionable: true })
  try {
    const v = r.value
    const event = (await parentEvents(req.auth.sub)).find((e) => e.task_id === v.taskId && e.child_id === v.childId)
    if (!event) return res.status(404).json({ error: 'The carpool board isn’t open for that event.' })
    const { rows: [{ n }] } = await query(
      "SELECT COUNT(*)::int AS n FROM carpool_posts WHERE parent_id = $1 AND status IN ('pending', 'approved')",
      [req.auth.sub],
    )
    if (n >= MAX_OPEN_POSTS_PER_PARENT) return res.status(400).json({ error: 'You have the most posts open. Remove one first.' })
    const { rows: [dupe] } = await query(
      "SELECT 1 FROM carpool_posts WHERE parent_id = $1 AND task_id = $2 AND school_id = $3 AND status IN ('pending', 'approved')",
      [req.auth.sub, v.taskId, event.school_id],
    )
    if (dupe) return res.status(409).json({ error: 'You already have a post for this event. Remove it to post again.' })
    const id = uid('cpl')
    await query(
      `INSERT INTO carpool_posts (id, task_id, school_id, parent_id, kind, seats, note, share_email)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, v.taskId, event.school_id, req.auth.sub, v.kind, v.seats, v.note || null, v.shareEmail],
    )
    return res.status(201).json({ ok: true, id, status: 'pending' })
  } catch (error) {
    console.error('carpool post failed:', error)
    return res.status(500).json({ error: 'Could not post it.' })
  }
})

router.delete('/carpool/:id', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM carpool_posts WHERE id = $1 AND parent_id = $2', [req.params.id, req.auth.sub])
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('carpool delete failed:', error)
    return res.status(500).json({ error: 'Could not remove it.' })
  }
})

// The school's side: posts waiting for approval and approved ones still ahead.
router.get('/carpool/school', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('carpool'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT p.*, u.name AS parent_name, u.email AS parent_email, t.title, to_char(t.date, 'YYYY-MM-DD') AS date
         FROM carpool_posts p JOIN users u ON u.id = p.parent_id JOIN public_tasks t ON t.id = p.task_id
        WHERE p.school_id = $1 AND p.status IN ('pending', 'approved') AND t.date >= CURRENT_DATE
        ORDER BY (p.status = 'pending') DESC, t.date, p.created_at
        LIMIT 200`,
      [req.schoolId],
    )
    return res.json({
      posts: rows.map((r) => ({ ...postShape(r, false), parentName: r.parent_name, email: r.share_email ? r.parent_email : null, title: r.title, date: r.date })),
    })
  } catch (error) {
    console.error('carpool school read failed:', error)
    return res.status(500).json({ error: 'Could not load the carpool posts.' })
  }
})

router.post('/carpool/:id/decide', limiter, requireDb, requireAuth('school', 'school_staff'), schoolGate('carpool'), async (req, res) => {
  if (typeof req.body?.approve !== 'boolean') return res.status(400).json({ error: 'Approve or turn down.' })
  const status = req.body.approve ? 'approved' : 'rejected'
  try {
    const { rows: [row] } = await query(
      `UPDATE carpool_posts SET status = $3, decided_by = $4, decided_at = now()
        WHERE id = $1 AND school_id = $2 AND status IN ('pending', 'approved') RETURNING id`,
      [req.params.id, req.schoolId, status, req.auth.sub],
    )
    if (!row) return res.status(404).json({ error: 'Not found.' })
    recordAudit(req, { action: AUDIT.CARPOOL_DECIDED, objectType: 'carpool_post', objectId: row.id, meta: { status } })
    return res.json({ ok: true, status })
  } catch (error) {
    console.error('carpool decide failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// ── Postpone / reschedule ─────────────────────────────────────────────────

// GET /task-status?ids=a,b,c → { statuses: { id: { state, oldDate, note, changedAt } } }
router.get('/task-status', limiter, requireDb, requireAuth(), async (req, res) => {
  const ids = String(req.query.ids || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200)
  if (ids.length === 0) return res.json({ statuses: {} })
  try {
    if ((await adminOffList()).event_reschedule === true) return res.json({ statuses: {} })
    const { rows } = await query(
      `SELECT r.task_id, r.state, to_char(r.old_date, 'YYYY-MM-DD') AS old_date, r.old_time, r.note, r.changed_at
         FROM task_reschedules r JOIN public_tasks t ON t.id = r.task_id
        WHERE r.task_id = ANY($1::text[]) AND t.status <> 'cancelled'`,
      [ids],
    )
    const statuses = {}
    for (const r of rows) statuses[r.task_id] = { state: r.state, oldDate: r.old_date, oldTime: r.old_time, note: r.note || '', changedAt: r.changed_at }
    return res.json({ statuses })
  } catch (error) {
    console.error('task status read failed:', error)
    return res.json({ statuses: {} })
  }
})

// POST /tasks/:id/reschedule { mode: 'postponed' | 'rescheduled', date?, time?, note? }
router.post('/tasks/:id/reschedule', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    if (!(await featureOnFor(req.auth, 'event_reschedule'))) return res.status(403).json({ ...OFF, featureOff: 'event_reschedule' })
    const access = await canManageTask(req.params.id, req.auth.sub, { creatorOnly: true })
    if (refuseTaskAccess(res, access, 'Only the task creator can postpone or reschedule it.')) return
    const { rows: [task] } = await query(
      `SELECT id, title, status, to_char(date, 'YYYY-MM-DD') AS date, time,
              EXISTS (SELECT 1 FROM public_task_shifts sh WHERE sh.task_id = public_tasks.id) AS has_shifts
         FROM public_tasks WHERE id = $1`,
      [req.params.id],
    )
    if (task.status === 'cancelled') return res.status(400).json({ error: 'A cancelled task cannot be changed.' })
    const r = readReschedule(req.body, { today: today(), currentDate: task.date, currentTime: task.time, hasShifts: task.has_shifts })
    if (r.error) return res.status(400).json({ error: r.error })
    if (r.value.note && isObjectionable(r.value.note)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE, objectionable: true })
    const v = r.value
    if (v.mode === 'rescheduled') {
      await query('UPDATE public_tasks SET date = $2, time = COALESCE($3, time), updated_at = now() WHERE id = $1', [task.id, v.date, v.time])
    }
    await query(
      `INSERT INTO task_reschedules (task_id, state, old_date, old_time, note, changed_by, changed_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (task_id) DO UPDATE SET state = $2, old_date = $3, old_time = $4, note = $5, changed_by = $6, changed_at = now()`,
      [task.id, v.mode, task.date, task.time || null, v.note || null, req.auth.sub],
    )

    // Everyone still signed up, and the linked parents of the students.
    const { rows: people } = await query(
      `SELECT DISTINCT u.id, u.role FROM public_task_signups s JOIN users u ON u.id = s.user_id
        WHERE s.task_id = $1 AND s.status IN ('pending', 'approved', 'waitlisted')`,
      [task.id],
    )
    const studentIds = people.filter((p) => p.role === 'student').map((p) => p.id)
    const { rows: parents } = studentIds.length
      ? await query('SELECT DISTINCT parent_id AS id FROM parent_child_links WHERE child_id = ANY($1::text[])', [studentIds])
      : { rows: [] }
    const title = v.mode === 'postponed' ? `Postponed: ${task.title}` : `New date: ${task.title}`
    const body = [v.mode === 'rescheduled' ? `Now on ${v.date}${v.time ? ` at ${v.time}` : ''}.` : 'A new date will follow.', v.note].filter(Boolean).join(' ')
    for (const p of people) notify(p.id, { kind: 'event_rescheduled', title, body, link: `/opportunities?task=${encodeURIComponent(task.id)}` })
    for (const p of parents) notify(p.id, { kind: 'event_rescheduled', title, body, link: '/parent' })

    return res.json({ ok: true, state: v.mode, date: v.mode === 'rescheduled' ? v.date : task.date, notified: people.length + parents.length })
  } catch (error) {
    console.error('task reschedule failed:', error)
    return res.status(500).json({ error: 'Could not change the event.' })
  }
})

export default router
