import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { uid } from '../ids.js'
import { recordAudit, AUDIT } from '../audit.js'
import { notify } from '../notifications.js'
import { featureOnFor, featureOnForSchool, requireFeature } from '../featureAccess.js'
import { hasImageMagic, stripImageMetadata } from '../imageCheck.js'
import { clubScope, inScope, OUT_OF_SCOPE } from '../clubScope.js'
import {
  readExpense, expenseTotals, expensesCsv, MAX_EXPENSES,
  readMicroMinutes, readProof, microHours,
  readMentorMessage, shortName,
} from '../extras.js'

// Extras from the #1805 wish list (#1837), each behind its own switch
// (server/featureSwitches.js):
//   /budget  – task_budget: a Task Maker's event costs, miles and receipt
//              pictures (the task cover photo upload rules), CSV export.
//   /micro   – micro_tasks: short online tasks with a time estimate; a
//              volunteer sends proof, the Task Maker approves the hours.
//   /mentors – mentor_matching: run by the school. Mentors are its staff or
//              adult accounts it approved; the school reads every message and
//              messages can't carry contact details.

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})
const writeLimiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many changes. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/
const OFF = { error: 'This feature is turned off.' }

// ─── Budget, receipts and mileage ──────────────────────────────────────────

const RECEIPT_MAX = 3 * 1024 * 1024
const RECEIPT_TYPES = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }
const rawReceipt = express.raw({ type: Object.keys(RECEIPT_TYPES), limit: RECEIPT_MAX })

const budget = [limiter, requireDb, requireAuth('volunteer'), requireFeature('task_budget')]

const EXPENSE_COLS = `e.id, to_char(e.spent_on, 'YYYY-MM-DD') AS spent_on, e.kind, e.description, e.amount_cents,
  e.miles::float8 AS miles, e.task_id, t.title AS task_title, (e.receipt IS NOT NULL) AS has_receipt`

const expenseJson = (r) => ({
  id: r.id, spentOn: r.spent_on, kind: r.kind, description: r.description,
  amount: (Number(r.amount_cents) || 0) / 100, miles: r.miles == null ? null : Number(r.miles),
  taskId: r.task_id, taskTitle: r.task_title, hasReceipt: r.has_receipt,
})

async function myExpenses(userId) {
  const { rows } = await query(
    `SELECT ${EXPENSE_COLS} FROM task_expenses e LEFT JOIN public_tasks t ON t.id = e.task_id
      WHERE e.user_id = $1 ORDER BY e.spent_on DESC, e.created_at DESC LIMIT ${MAX_EXPENSES}`,
    [userId],
  )
  return rows
}

router.get('/budget', ...budget, async (req, res) => {
  try {
    const rows = await myExpenses(req.auth.sub)
    const { rows: tasks } = await query(
      `SELECT id, title, to_char(date, 'YYYY-MM-DD') AS date FROM public_tasks
        WHERE created_by = $1 ORDER BY date DESC LIMIT 100`,
      [req.auth.sub],
    )
    return res.json({ items: rows.map(expenseJson), totals: expenseTotals(rows), tasks })
  } catch (error) {
    console.error('budget list failed:', error)
    return res.status(500).json({ error: 'Could not load your budget.' })
  }
})

router.get('/budget/export.csv', ...budget, async (req, res) => {
  try {
    const rows = await myExpenses(req.auth.sub)
    res.set('Content-Type', 'text/csv; charset=utf-8')
    res.set('Content-Disposition', 'attachment; filename="voluntrack-budget.csv"')
    res.set('Cache-Control', 'no-store')
    return res.send(expensesCsv(rows))
  } catch (error) {
    console.error('budget csv failed:', error)
    return res.status(500).json({ error: 'Could not make the CSV.' })
  }
})

router.post('/budget', writeLimiter, ...budget, async (req, res) => {
  const r = readExpense(req.body)
  if (r.error) return res.status(400).json({ error: r.error })
  const v = r.value
  try {
    if (v.taskId) {
      const { rows } = await query('SELECT 1 FROM public_tasks WHERE id = $1 AND created_by = $2', [v.taskId, req.auth.sub])
      if (!rows[0]) return res.status(400).json({ error: 'Pick one of your tasks.' })
    }
    const { rows: [count] } = await query('SELECT COUNT(*)::int AS n FROM task_expenses WHERE user_id = $1', [req.auth.sub])
    if (count.n >= MAX_EXPENSES) return res.status(409).json({ error: 'Your budget is full. Export it and delete old entries first.' })
    const id = uid('exp')
    await query(
      `INSERT INTO task_expenses (id, user_id, task_id, kind, spent_on, description, amount_cents, miles)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, req.auth.sub, v.taskId, v.kind, v.spentOn, v.description, v.amountCents, v.miles],
    )
    return res.status(201).json({ ok: true, id })
  } catch (error) {
    console.error('budget add failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

router.delete('/budget/:id', writeLimiter, ...budget, async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM task_expenses WHERE id = $1 AND user_id = $2', [String(req.params.id), req.auth.sub])
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('budget delete failed:', error)
    return res.status(500).json({ error: 'Could not delete that.' })
  }
})

// The body is the picture itself (JPEG / PNG / WebP, under 3 MB), checked and
// stripped of metadata like task cover photos.
router.put('/budget/:id/receipt', writeLimiter, ...budget, (req, res, next) => {
  rawReceipt(req, res, (err) => {
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That picture is too large. Use one under 3 MB.' })
    if (err) return res.status(400).json({ error: 'Could not read that picture.' })
    next()
  })
}, async (req, res) => {
  const mime = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
  const type = RECEIPT_TYPES[mime]
  if (!type || !Buffer.isBuffer(req.body)) return res.status(415).json({ error: 'The receipt must be a JPEG, PNG or WebP picture.' })
  const bytes = Buffer.from(req.body)
  if (!hasImageMagic(type, bytes)) return res.status(400).json({ error: 'That file is not a valid JPEG, PNG or WebP picture.' })
  const cleanBytes = stripImageMetadata(type, bytes)
  if (!cleanBytes || !hasImageMagic(type, cleanBytes)) return res.status(400).json({ error: 'That file is not a valid JPEG, PNG or WebP picture.' })
  try {
    const { rowCount } = await query(
      'UPDATE task_expenses SET receipt = $3, receipt_type = $4 WHERE id = $1 AND user_id = $2',
      [String(req.params.id), req.auth.sub, cleanBytes, mime],
    )
    if (!rowCount) return res.status(404).json({ error: 'Not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('receipt upload failed:', error)
    return res.status(500).json({ error: 'Could not save the receipt.' })
  }
})

router.get('/budget/:id/receipt', ...budget, async (req, res) => {
  try {
    const { rows: [r] } = await query(
      'SELECT receipt, receipt_type FROM task_expenses WHERE id = $1 AND user_id = $2 AND receipt IS NOT NULL',
      [String(req.params.id), req.auth.sub],
    )
    if (!r) return res.status(404).json({ error: 'Not found.' })
    res.set('Content-Type', RECEIPT_TYPES[r.receipt_type] ? r.receipt_type : 'application/octet-stream')
    res.set('Cache-Control', 'private, no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(r.receipt)
  } catch (error) {
    console.error('receipt read failed:', error)
    return res.status(500).json({ error: 'Could not load the receipt.' })
  }
})

// ─── Short online tasks ────────────────────────────────────────────────────

async function ownTask(taskId, userId) {
  if (!ID_RE.test(String(taskId))) return null
  const { rows: [t] } = await query(
    `SELECT id, title, created_by, is_online, micro_minutes, to_char(date, 'YYYY-MM-DD') AS date FROM public_tasks WHERE id = $1`,
    [taskId],
  )
  return t && t.created_by === userId ? t : null
}

// The Task Maker's online tasks, their time estimate, and proofs to decide.
router.get('/micro/organizer', limiter, requireDb, requireAuth('volunteer'), requireFeature('micro_tasks'), async (req, res) => {
  try {
    const { rows: tasks } = await query(
      `SELECT id, title, to_char(date, 'YYYY-MM-DD') AS date, micro_minutes FROM public_tasks
        WHERE created_by = $1 AND is_online AND status = 'open' ORDER BY date DESC LIMIT 50`,
      [req.auth.sub],
    )
    const { rows: proofs } = await query(
      `SELECT p.id, p.task_id, p.note, p.link, p.created_at, t.title, u.name
         FROM micro_task_proofs p JOIN public_tasks t ON t.id = p.task_id JOIN users u ON u.id = p.user_id
        WHERE t.created_by = $1 AND p.status = 'pending' ORDER BY p.created_at LIMIT 100`,
      [req.auth.sub],
    )
    return res.json({
      tasks: tasks.map((t) => ({ id: t.id, title: t.title, date: t.date, minutes: t.micro_minutes })),
      proofs: proofs.map((p) => ({ id: p.id, taskId: p.task_id, taskTitle: p.title, volunteer: shortName(p.name), note: p.note, link: p.link, sentAt: p.created_at })),
    })
  } catch (error) {
    console.error('micro organizer list failed:', error)
    return res.status(500).json({ error: 'Could not load your short tasks.' })
  }
})

router.put('/micro/tasks/:taskId', writeLimiter, requireDb, requireAuth('volunteer'), requireFeature('micro_tasks'), async (req, res) => {
  const m = readMicroMinutes(req.body?.minutes)
  if (m.error) return res.status(400).json({ error: m.error })
  try {
    const t = await ownTask(req.params.taskId, req.auth.sub)
    if (!t) return res.status(404).json({ error: 'Task not found.' })
    if (!t.is_online) return res.status(400).json({ error: 'Only online tasks can be short tasks.' })
    await query('UPDATE public_tasks SET micro_minutes = $2 WHERE id = $1', [t.id, m.value])
    return res.json({ ok: true, minutes: m.value })
  } catch (error) {
    console.error('micro minutes failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// A volunteer's short tasks: ones they signed up for (not turned down) whose
// Task Maker has the feature on.
router.get('/micro/joined', limiter, requireDb, requireAuth('student', 'volunteer'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT t.id, t.title, t.micro_minutes, t.created_by, t.creator_name, to_char(t.date, 'YYYY-MM-DD') AS date,
              p.status AS proof_status
         FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
         LEFT JOIN micro_task_proofs p ON p.task_id = t.id AND p.user_id = s.user_id
        WHERE s.user_id = $1 AND s.status IN ('pending','approved') AND t.is_online AND t.micro_minutes IS NOT NULL
        ORDER BY t.date DESC LIMIT 30`,
      [req.auth.sub],
    )
    const out = []
    for (const r of rows) {
      if (await featureOnFor(r.created_by, 'micro_tasks')) {
        out.push({ id: r.id, title: r.title, minutes: r.micro_minutes, by: r.creator_name, date: r.date, proofStatus: r.proof_status || null })
      }
    }
    return res.json({ tasks: out })
  } catch (error) {
    console.error('micro joined failed:', error)
    return res.status(500).json({ error: 'Could not load your short tasks.' })
  }
})

router.post('/micro/tasks/:taskId/proof', writeLimiter, requireDb, requireAuth('student', 'volunteer'), async (req, res) => {
  const p = readProof(req.body)
  if (p.error) return res.status(400).json({ error: p.error })
  const taskId = String(req.params.taskId)
  if (!ID_RE.test(taskId)) return res.status(404).json({ error: 'Task not found.' })
  try {
    const { rows: [t] } = await query(
      `SELECT t.id, t.title, t.created_by FROM public_tasks t
         JOIN public_task_signups s ON s.task_id = t.id AND s.user_id = $2 AND s.status IN ('pending','approved')
        WHERE t.id = $1 AND t.is_online AND t.micro_minutes IS NOT NULL`,
      [taskId, req.auth.sub],
    )
    if (!t) return res.status(404).json({ error: 'Sign up for this short task first.' })
    if (!(await featureOnFor(t.created_by, 'micro_tasks'))) return res.status(403).json(OFF)
    // A new proof replaces one that was sent back; an approved one stays.
    const { rows } = await query(
      `INSERT INTO micro_task_proofs (id, task_id, user_id, note, link) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (task_id, user_id) DO UPDATE SET note = EXCLUDED.note, link = EXCLUDED.link, status = 'pending',
              created_at = now(), decided_at = NULL
        WHERE micro_task_proofs.status <> 'approved'
       RETURNING id`,
      [uid('mtp'), taskId, req.auth.sub, p.value.note, p.value.link],
    )
    if (!rows[0]) return res.status(409).json({ error: 'Your proof was already approved.' })
    notify(t.created_by, { kind: 'attendance_nudge', title: `Proof sent for ${t.title}`, body: 'Approve or send it back on My Tasks.', link: '/my-tasks' })
    return res.status(201).json({ ok: true })
  } catch (error) {
    console.error('micro proof failed:', error)
    return res.status(500).json({ error: 'Could not send your proof.' })
  }
})

router.post('/micro/proofs/:id/decide', writeLimiter, requireDb, requireAuth('volunteer'), requireFeature('micro_tasks'), async (req, res) => {
  const approve = req.body?.approve === true
  try {
    const { rows: [p] } = await query(
      `SELECT p.id, p.user_id, p.task_id, t.title, t.micro_minutes, to_char(t.date, 'YYYY-MM-DD') AS date
         FROM micro_task_proofs p JOIN public_tasks t ON t.id = p.task_id
        WHERE p.id = $1 AND t.created_by = $2 AND p.status = 'pending'`,
      [String(req.params.id), req.auth.sub],
    )
    if (!p) return res.status(404).json({ error: 'Not found, or already decided.' })
    let logId = null
    if (approve) {
      logId = uid('log')
      await query(
        `INSERT INTO logs (id, user_id, date, activity, category, hours, notes, verified_by, task_id, verification_status)
         VALUES ($1, $2, CURRENT_DATE, $3, 'Community Service', $4, $5, $6, $7, 'approved')`,
        [logId, p.user_id, p.title, microHours(p.micro_minutes), 'Short online task: proof approved by the Task Maker.', req.auth.sub, p.task_id],
      )
    }
    const { rowCount } = await query(
      `UPDATE micro_task_proofs SET status = $2, decided_at = now(), log_id = $3 WHERE id = $1 AND status = 'pending'`,
      [p.id, approve ? 'approved' : 'rejected', logId],
    )
    if (!rowCount && logId) await query('DELETE FROM logs WHERE id = $1', [logId])
    notify(p.user_id, approve
      ? { kind: 'hours_approved', title: `Hours approved: ${p.title}`, body: 'Your proof for this short task was approved.', link: '/reports' }
      : { kind: 'hours_rejected', title: `Proof sent back: ${p.title}`, body: 'You can send it again from My Tasks.', link: '/my-tasks' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('micro decide failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// ─── Mentor matching (run by the school) ───────────────────────────────────

async function schoolOf(userId) {
  const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [userId])
  return me?.school_id || null
}

const schoolSide = [limiter, requireDb, requireAuth('school', 'school_staff'), requireFeature('mentor_matching')]

router.get('/mentors/school', ...schoolSide, async (req, res) => {
  try {
    const schoolId = await schoolOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const scope = await clubScope(req.auth.sub)
    const { rows: mentors } = await query(
      `SELECT m.id, m.about, u.name, u.role FROM school_mentors m JOIN users u ON u.id = m.user_id
        WHERE m.school_id = $1 ORDER BY u.name`,
      [schoolId],
    )
    const { rows: pairs } = await query(
      `SELECT p.id, p.mentor_id, p.student_id, p.created_at, mu.name AS mentor_name, su.name AS student_name,
              (SELECT COUNT(*)::int FROM mentor_messages x WHERE x.pair_id = p.id) AS messages
         FROM mentor_pairs p JOIN school_mentors m ON m.id = p.mentor_id JOIN users mu ON mu.id = m.user_id
         JOIN users su ON su.id = p.student_id
        WHERE p.school_id = $1 AND p.ended_at IS NULL ORDER BY p.created_at DESC`,
      [schoolId],
    )
    const { rows: students } = await query(
      `SELECT id, name FROM users WHERE school_id = $1 AND role = 'student' ORDER BY name LIMIT 2000`,
      [schoolId],
    )
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, schoolId, meta: { view: 'mentor_matching' } })
    return res.json({
      mentors: mentors.map((m) => ({ id: m.id, name: m.name, staff: m.role === 'school' || m.role === 'school_staff', about: m.about })),
      pairs: pairs.filter((p) => inScope(scope, p.student_id)).map((p) => ({ id: p.id, mentorId: p.mentor_id, mentorName: p.mentor_name, studentName: p.student_name, messages: p.messages, since: p.created_at })),
      students: students.filter((s) => inScope(scope, s.id)).map((s) => ({ id: s.id, name: s.name })),
    })
  } catch (error) {
    console.error('mentor school list failed:', error)
    return res.status(500).json({ error: 'Could not load mentors.' })
  }
})

// Approve a mentor by the email of an existing account: the school's own
// staff, or an adult account (parent or Task Maker, both 18+ at sign-up).
router.post('/mentors/school/mentors', writeLimiter, ...schoolSide, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const about = String(req.body?.about || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!email || email.length > 254) return res.status(400).json({ error: 'Type the email of their VolunTrack account.' })
  try {
    const schoolId = await schoolOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const { rows: [u] } = await query(
      `SELECT id, role, school_id, paused_at, username FROM users WHERE lower(email) = $1 LIMIT 1`,
      [email],
    )
    const staff = u && (u.role === 'school' || u.role === 'school_staff') && u.school_id === schoolId
    const adult = u && (u.role === 'parent' || u.role === 'volunteer') && !u.username
    if (!u || u.paused_at || !(staff || adult)) {
      return res.status(400).json({ error: 'No account we can add. Mentors must be your school’s staff, or an adult parent or Task Maker account.' })
    }
    const id = uid('mnt')
    const { rows } = await query(
      `INSERT INTO school_mentors (id, school_id, user_id, about, approved_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (school_id, user_id) DO NOTHING RETURNING id`,
      [id, schoolId, u.id, about || null, req.auth.sub],
    )
    if (!rows[0]) return res.status(409).json({ error: 'They are already a mentor here.' })
    recordAudit(req, { action: AUDIT.MENTOR_CHANGED, schoolId, subjectUserId: u.id, meta: { change: 'mentor_added' } })
    return res.status(201).json({ ok: true, id })
  } catch (error) {
    console.error('mentor add failed:', error)
    return res.status(500).json({ error: 'Could not add them.' })
  }
})

router.delete('/mentors/school/mentors/:id', writeLimiter, ...schoolSide, async (req, res) => {
  try {
    const schoolId = await schoolOf(req.auth.sub)
    const { rows } = await query('DELETE FROM school_mentors WHERE id = $1 AND school_id = $2 RETURNING user_id', [String(req.params.id), schoolId])
    if (!rows[0]) return res.status(404).json({ error: 'Not found.' })
    recordAudit(req, { action: AUDIT.MENTOR_CHANGED, schoolId, subjectUserId: rows[0].user_id, meta: { change: 'mentor_removed' } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('mentor remove failed:', error)
    return res.status(500).json({ error: 'Could not remove them.' })
  }
})

router.post('/mentors/school/pairs', writeLimiter, ...schoolSide, async (req, res) => {
  const mentorId = String(req.body?.mentorId || '')
  const studentId = String(req.body?.studentId || '')
  try {
    const schoolId = await schoolOf(req.auth.sub)
    if (!inScope(await clubScope(req.auth.sub), studentId)) return res.status(403).json({ error: OUT_OF_SCOPE })
    const { rows: [m] } = await query('SELECT id, user_id FROM school_mentors WHERE id = $1 AND school_id = $2', [mentorId, schoolId])
    const { rows: [s] } = await query(`SELECT id FROM users WHERE id = $1 AND school_id = $2 AND role = 'student'`, [studentId, schoolId])
    if (!m || !s) return res.status(400).json({ error: 'Pick a mentor and a student from your school.' })
    if (m.user_id === s.id) return res.status(400).json({ error: 'Pick a different mentor.' })
    const id = uid('mpr')
    const { rows } = await query(
      `INSERT INTO mentor_pairs (id, school_id, mentor_id, student_id, created_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT DO NOTHING RETURNING id`,
      [id, schoolId, m.id, s.id, req.auth.sub],
    )
    if (!rows[0]) return res.status(409).json({ error: 'They are already paired.' })
    recordAudit(req, { action: AUDIT.MENTOR_CHANGED, schoolId, subjectUserId: s.id, meta: { change: 'paired', pairId: id } })
    return res.status(201).json({ ok: true, id })
  } catch (error) {
    console.error('mentor pair failed:', error)
    return res.status(500).json({ error: 'Could not pair them.' })
  }
})

router.delete('/mentors/school/pairs/:id', writeLimiter, ...schoolSide, async (req, res) => {
  try {
    const schoolId = await schoolOf(req.auth.sub)
    const { rows } = await query(
      'UPDATE mentor_pairs SET ended_at = now() WHERE id = $1 AND school_id = $2 AND ended_at IS NULL RETURNING student_id',
      [String(req.params.id), schoolId],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Not found.' })
    recordAudit(req, { action: AUDIT.MENTOR_CHANGED, schoolId, subjectUserId: rows[0].student_id, meta: { change: 'ended', pairId: req.params.id } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('mentor end failed:', error)
    return res.status(500).json({ error: 'Could not end it.' })
  }
})

async function pairMessages(pairId) {
  const { rows } = await query(
    `SELECT x.id, x.body, x.created_at, x.sender_id, u.name FROM mentor_messages x LEFT JOIN users u ON u.id = x.sender_id
      WHERE x.pair_id = $1 ORDER BY x.created_at LIMIT 500`,
    [pairId],
  )
  return rows
}

router.get('/mentors/school/pairs/:id/messages', ...schoolSide, async (req, res) => {
  try {
    const schoolId = await schoolOf(req.auth.sub)
    const { rows: [p] } = await query('SELECT id, student_id FROM mentor_pairs WHERE id = $1 AND school_id = $2', [String(req.params.id), schoolId])
    if (!p) return res.status(404).json({ error: 'Not found.' })
    if (!inScope(await clubScope(req.auth.sub), p.student_id)) return res.status(403).json({ error: OUT_OF_SCOPE })
    const rows = await pairMessages(p.id)
    recordAudit(req, { action: AUDIT.MENTOR_MESSAGES_READ, schoolId, subjectUserId: p.student_id, meta: { pairId: p.id } })
    return res.json({ messages: rows.map((m) => ({ id: m.id, body: m.body, at: m.created_at, from: m.name || 'Someone' })) })
  } catch (error) {
    console.error('mentor school messages failed:', error)
    return res.status(500).json({ error: 'Could not load messages.' })
  }
})

// The student's or mentor's own pairs. The switch is the pair's school's.
async function myPairs(userId) {
  const { rows } = await query(
    `SELECT p.id, p.school_id, p.student_id, m.user_id AS mentor_user, mu.name AS mentor_name, su.name AS student_name, s.name AS school_name
       FROM mentor_pairs p JOIN school_mentors m ON m.id = p.mentor_id JOIN users mu ON mu.id = m.user_id
       JOIN users su ON su.id = p.student_id JOIN schools s ON s.id = p.school_id
      WHERE p.ended_at IS NULL AND (p.student_id = $1 OR m.user_id = $1)`,
    [userId],
  )
  const out = []
  for (const r of rows) if (await featureOnForSchool(r.school_id, 'mentor_matching')) out.push(r)
  return out
}

router.get('/mentors/mine', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const pairs = await myPairs(req.auth.sub)
    return res.json({
      pairs: pairs.map((p) => ({
        id: p.id,
        iAm: p.student_id === req.auth.sub ? 'student' : 'mentor',
        with: shortName(p.student_id === req.auth.sub ? p.mentor_name : p.student_name),
        school: p.school_name,
      })),
    })
  } catch (error) {
    console.error('mentor mine failed:', error)
    return res.status(500).json({ error: 'Could not load your mentors.' })
  }
})

async function myPair(req) {
  const id = String(req.params.id)
  return (await myPairs(req.auth.sub)).find((p) => p.id === id) || null
}

router.get('/mentors/pairs/:id/messages', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    const p = await myPair(req)
    if (!p) return res.status(404).json({ error: 'Not found.' })
    const rows = await pairMessages(p.id)
    return res.json({ messages: rows.map((m) => ({ id: m.id, body: m.body, at: m.created_at, mine: m.sender_id === req.auth.sub, from: shortName(m.name) })) })
  } catch (error) {
    console.error('mentor messages failed:', error)
    return res.status(500).json({ error: 'Could not load messages.' })
  }
})

router.post('/mentors/pairs/:id/messages', writeLimiter, requireDb, requireAuth(), async (req, res) => {
  const m = readMentorMessage(req.body)
  if (m.error) return res.status(400).json({ error: m.error })
  try {
    const p = await myPair(req)
    if (!p) return res.status(404).json({ error: 'Not found.' })
    await query('INSERT INTO mentor_messages (id, pair_id, sender_id, body) VALUES ($1, $2, $3, $4)', [uid('mmsg'), p.id, req.auth.sub, m.value])
    return res.status(201).json({ ok: true })
  } catch (error) {
    console.error('mentor send failed:', error)
    return res.status(500).json({ error: 'Could not send that.' })
  }
})

export default router
