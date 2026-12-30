// Optional extras from #1805 (#1838), mounted at /api/engagement. Each part is
// behind its own feature switch (server/featureSwitches.js) and checks it on
// the server: quests, daily check-in, journal, shoutouts, photo gallery and
// the public impact page. Pure rules: server/engagement.js.

import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { recordAudit, AUDIT } from '../audit.js'
import { notify } from '../notifications.js'
import { clubScope, inScope } from '../clubScope.js'
import { isFeatureOn } from '../featureSwitches.js'
import { adminOffList, featureOnFor, requireFeature } from '../featureAccess.js'
import { stripImageMetadata } from '../imageCheck.js'
import { parseImage } from './helpDesk.js'
import { MANAGED_BY_SQL, canManageTask } from '../taskCohosts.js'
import { schoolIsActive, schoolActiveCols } from '../schoolActive.js'
import { impactFor } from '../impact.js'
import {
  readQuest, questProgress, MAX_OPEN_QUESTS, acceptableCheckInDay, dayStreak,
  readJournalEntry, JOURNAL_MAX_ENTRIES, readShoutout, readCaption, REMOVAL_NOTE_MAX_CHARS,
  publicImpactShape,
} from '../engagement.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX,
  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' },
})
const writeLimiter = rateLimit({
  keyGenerator: perPersonKey, windowMs: 60 * 60 * 1000, max: 60,
  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many changes just now. Please try again later.' },
})
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 300,
  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/
const OFF = { error: 'This feature is turned off.' }
const STAFF = ['school', 'school_staff']

async function me(userId) {
  const { rows } = await query('SELECT id, role, name, school_id FROM users WHERE id = $1', [userId])
  return rows[0] || null
}

// A feature for a whole school (no signed-in member needed): the admin's kill
// list, the school's own choice, then its organization's.
export async function featureOnForSchool(schoolId, key) {
  try {
    const { rows: [row] } = await query(
      `SELECT s.feature_switches AS school, o.feature_switches AS org
         FROM schools s LEFT JOIN organizations o ON o.id = s.organization_id WHERE s.id = $1`,
      [schoolId],
    )
    if (!row) return false
    return isFeatureOn(key, { adminOff: await adminOffList(), schoolSwitches: row.school || null, orgSwitches: row.org || null })
  } catch (error) {
    console.error('school feature check failed:', error.message)
    return false
  }
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || ''
const today = () => new Date().toISOString().slice(0, 10)

// ─── Quests ──────────────────────────────────────────────────────────────

async function questHours(userId, q) {
  const { rows } = await query(
    `SELECT COALESCE(SUM(hours), 0)::float AS h FROM logs
      WHERE user_id = $1 AND verification_status IS DISTINCT FROM 'rejected'
        AND date BETWEEN $2::date AND $3::date AND ($4::text IS NULL OR category = $4)`,
    [userId, q.starts_on, q.ends_on, q.category || null],
  )
  return rows[0].h
}

const shapeQuest = (q) => ({
  id: q.id, title: q.title, category: q.category || '', targetHours: Number(q.target_hours),
  startsOn: q.starts_on, endsOn: q.ends_on,
})
const QUEST_COLS = `id, title, category, target_hours, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on`

router.get('/quests/school', limiter, requireDb, requireAuth(...STAFF), requireFeature('quests'), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.status(403).json({ error: 'Your account is not linked to a school.' })
    const { rows } = await query(`SELECT ${QUEST_COLS} FROM school_quests WHERE school_id = $1 ORDER BY ends_on DESC LIMIT 50`, [u.school_id])
    const quests = []
    for (const q of rows) {
      // How many students finished: a count only.
      const { rows: [c] } = await query(
        `SELECT COUNT(*)::int AS n FROM (
           SELECT l.user_id FROM logs l JOIN users s ON s.id = l.user_id
            WHERE s.school_id = $1 AND s.role = 'student' AND l.verification_status IS DISTINCT FROM 'rejected'
              AND l.date BETWEEN $2::date AND $3::date AND ($4::text IS NULL OR l.category = $4)
            GROUP BY l.user_id HAVING SUM(l.hours) >= $5) x`,
        [u.school_id, q.starts_on, q.ends_on, q.category || null, q.target_hours],
      )
      quests.push({ ...shapeQuest(q), studentsDone: c.n })
    }
    return res.json({ quests })
  } catch (error) {
    console.error('quests list failed:', error)
    return res.status(500).json({ error: 'Could not load quests.' })
  }
})

router.post('/quests/school', writeLimiter, requireDb, requireAuth(...STAFF), requireFeature('quests'), async (req, res) => {
  const r = readQuest(req.body || {})
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.status(403).json({ error: 'Your account is not linked to a school.' })
    const { rows: [c] } = await query('SELECT COUNT(*)::int AS n FROM school_quests WHERE school_id = $1 AND ends_on >= CURRENT_DATE', [u.school_id])
    if (c.n >= MAX_OPEN_QUESTS) return res.status(409).json({ error: `You can have up to ${MAX_OPEN_QUESTS} quests running at once.` })
    const id = uid('qst')
    const q = r.quest
    await query(
      `INSERT INTO school_quests (id, school_id, title, category, target_hours, starts_on, ends_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, u.school_id, q.title, q.category || null, q.targetHours, q.startsOn, q.endsOn, u.id],
    )
    return res.status(201).json({ quest: { id, ...q, studentsDone: 0 } })
  } catch (error) {
    console.error('quest create failed:', error)
    return res.status(500).json({ error: 'Could not save the quest.' })
  }
})

router.delete('/quests/school/:id', writeLimiter, requireDb, requireAuth(...STAFF), requireFeature('quests'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Quest not found.' })
  try {
    const u = await me(req.auth.sub)
    const { rowCount } = await query('DELETE FROM school_quests WHERE id = $1 AND school_id = $2', [req.params.id, u?.school_id || ''])
    if (!rowCount) return res.status(404).json({ error: 'Quest not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('quest delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the quest.' })
  }
})

router.get('/quests/mine', limiter, requireDb, requireAuth('student'), requireFeature('quests'), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.json({ quests: [] })
    const { rows } = await query(
      `SELECT ${QUEST_COLS} FROM school_quests WHERE school_id = $1 AND ends_on >= CURRENT_DATE - 7 AND starts_on <= CURRENT_DATE + 30
        ORDER BY ends_on LIMIT 20`,
      [u.school_id],
    )
    const quests = []
    for (const q of rows) quests.push({ ...shapeQuest(q), ...questProgress(await questHours(u.id, q), q.target_hours) })
    return res.json({ quests })
  } catch (error) {
    console.error('my quests failed:', error)
    return res.status(500).json({ error: 'Could not load quests.' })
  }
})

// ─── Daily check-in ──────────────────────────────────────────────────────

async function checkInState(userId, day) {
  const { rows } = await query(
    `SELECT to_char(day, 'YYYY-MM-DD') AS d FROM daily_checkins WHERE user_id = $1 AND day > $2::date - 400 ORDER BY day DESC`,
    [userId, day],
  )
  const days = rows.map((r) => r.d)
  return { checkedInToday: days.includes(day), streak: dayStreak(days, day), last30: days.filter((d) => d > new Date(Date.parse(`${day}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10)).length }
}

router.get('/checkin', limiter, requireDb, requireAuth('student'), requireFeature('daily_checkin'), async (req, res) => {
  const day = acceptableCheckInDay(String(req.query.day || '')) ? String(req.query.day) : today()
  try {
    return res.json(await checkInState(req.auth.sub, day))
  } catch (error) {
    console.error('check-in read failed:', error)
    return res.status(500).json({ error: 'Could not load your check-ins.' })
  }
})

router.post('/checkin', writeLimiter, requireDb, requireAuth('student'), requireFeature('daily_checkin'), async (req, res) => {
  const day = String(req.body?.day || '')
  if (!acceptableCheckInDay(day)) return res.status(400).json({ error: 'Check in for today only.' })
  try {
    await query('INSERT INTO daily_checkins (user_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.auth.sub, day])
    return res.json(await checkInState(req.auth.sub, day))
  } catch (error) {
    console.error('check-in failed:', error)
    return res.status(500).json({ error: 'Could not check in.' })
  }
})

// ─── Journal (only the student ever reads it) ────────────────────────────

router.get('/journal', limiter, requireDb, requireAuth('student'), requireFeature('journal'), async (req, res) => {
  try {
    const { rows } = await query('SELECT id, body, created_at FROM journal_entries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.auth.sub])
    res.set('Cache-Control', 'no-store')
    return res.json({ entries: rows.map((r) => ({ id: r.id, body: r.body, at: r.created_at })) })
  } catch (error) {
    console.error('journal read failed:', error)
    return res.status(500).json({ error: 'Could not load your journal.' })
  }
})

router.post('/journal', writeLimiter, requireDb, requireAuth('student'), requireFeature('journal'), async (req, res) => {
  const r = readJournalEntry(req.body || {})
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const { rows: [c] } = await query('SELECT COUNT(*)::int AS n FROM journal_entries WHERE user_id = $1', [req.auth.sub])
    if (c.n >= JOURNAL_MAX_ENTRIES) return res.status(409).json({ error: 'Your journal is full. Delete some old entries first.' })
    const id = uid('jrn')
    const { rows: [row] } = await query('INSERT INTO journal_entries (id, user_id, body) VALUES ($1, $2, $3) RETURNING created_at', [id, req.auth.sub, r.body])
    return res.status(201).json({ entry: { id, body: r.body, at: row.created_at } })
  } catch (error) {
    console.error('journal write failed:', error)
    return res.status(500).json({ error: 'Could not save that entry.' })
  }
})

router.delete('/journal/:id', writeLimiter, requireDb, requireAuth('student'), requireFeature('journal'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Entry not found.' })
  try {
    const { rowCount } = await query('DELETE FROM journal_entries WHERE id = $1 AND user_id = $2', [req.params.id, req.auth.sub])
    if (!rowCount) return res.status(404).json({ error: 'Entry not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('journal delete failed:', error)
    return res.status(500).json({ error: 'Could not delete that entry.' })
  }
})

// ─── Shoutouts ───────────────────────────────────────────────────────────

// Students a sender may praise: an adviser's own (club scope applies), or a
// Task Maker's approved volunteers on events they run.
async function shoutoutStudents(u) {
  if (STAFF.includes(u.role)) {
    if (!u.school_id) return []
    const { rows } = await query(`SELECT id, name FROM users WHERE school_id = $1 AND role = 'student' ORDER BY name LIMIT 2000`, [u.school_id])
    const scope = await clubScope(u.id)
    return rows.filter((r) => inScope(scope, r.id))
  }
  const { rows } = await query(
    `SELECT DISTINCT s.id, s.name FROM public_tasks t
       JOIN public_task_signups g ON g.task_id = t.id AND g.status = 'approved'
       JOIN users s ON s.id = g.user_id AND s.role = 'student'
      WHERE ${MANAGED_BY_SQL('t', '$1')} AND t.date >= CURRENT_DATE - 180
      ORDER BY s.name LIMIT 2000`,
    [u.id],
  )
  return rows
}

const SENDERS = ['school', 'school_staff', 'volunteer']

router.get('/shoutouts/students', limiter, requireDb, requireAuth(...SENDERS), requireFeature('shoutouts'), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    const students = await shoutoutStudents(u)
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, objectType: 'shoutout_picker', schoolId: u.school_id || null, meta: { count: students.length } })
    return res.json({ students: students.map((s) => ({ id: s.id, name: s.name })) })
  } catch (error) {
    console.error('shoutout students failed:', error)
    return res.status(500).json({ error: 'Could not load students.' })
  }
})

router.post('/shoutouts', writeLimiter, requireDb, requireAuth(...SENDERS), requireFeature('shoutouts'), async (req, res) => {
  const r = readShoutout(req.body || {})
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const u = await me(req.auth.sub)
    const allowed = (await shoutoutStudents(u)).some((s) => s.id === r.studentId)
    if (!allowed) return res.status(404).json({ error: 'Student not found.' })
    // The student only sees it where their school has shoutouts on.
    if (!(await featureOnFor(r.studentId, 'shoutouts'))) return res.status(409).json({ error: 'Shoutouts are turned off for this student’s school.' })
    const id = uid('sht')
    await query('INSERT INTO shoutouts (id, student_id, sender_id, message) VALUES ($1, $2, $3, $4)', [id, r.studentId, u.id, r.message])
    notify(r.studentId, { kind: 'shoutout', title: `A shoutout from ${firstName(u.name) || 'your adviser'}`, body: r.message, link: '/' })
    return res.status(201).json({ ok: true, id })
  } catch (error) {
    console.error('shoutout failed:', error)
    return res.status(500).json({ error: 'Could not send the shoutout.' })
  }
})

router.get('/shoutouts/sent', limiter, requireDb, requireAuth(...SENDERS), requireFeature('shoutouts'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT x.id, x.message, x.created_at, s.name AS student_name FROM shoutouts x JOIN users s ON s.id = x.student_id
        WHERE x.sender_id = $1 ORDER BY x.created_at DESC LIMIT 30`,
      [req.auth.sub],
    )
    return res.json({ shoutouts: rows.map((r) => ({ id: r.id, message: r.message, at: r.created_at, studentName: r.student_name })) })
  } catch (error) {
    console.error('sent shoutouts failed:', error)
    return res.status(500).json({ error: 'Could not load shoutouts.' })
  }
})

async function shoutoutsFor(studentId) {
  const { rows } = await query(
    `SELECT x.id, x.message, x.created_at, u.name AS sender_name, u.role AS sender_role
       FROM shoutouts x LEFT JOIN users u ON u.id = x.sender_id
      WHERE x.student_id = $1 ORDER BY x.created_at DESC LIMIT 50`,
    [studentId],
  )
  // First name only: the student knows who their adviser or host is.
  return rows.map((r) => ({ id: r.id, message: r.message, at: r.created_at, from: firstName(r.sender_name), fromRole: r.sender_role === 'volunteer' ? 'host' : 'adviser' }))
}

router.get('/shoutouts/mine', limiter, requireDb, requireAuth('student'), requireFeature('shoutouts'), async (req, res) => {
  try {
    return res.json({ shoutouts: await shoutoutsFor(req.auth.sub) })
  } catch (error) {
    console.error('my shoutouts failed:', error)
    return res.status(500).json({ error: 'Could not load shoutouts.' })
  }
})

router.get('/shoutouts/child/:childId', limiter, requireDb, requireAuth('parent'), async (req, res) => {
  const childId = String(req.params.childId)
  if (!ID_RE.test(childId)) return res.status(404).json({ error: 'Child not found.' })
  try {
    const { rows } = await query('SELECT 1 FROM parent_child_links WHERE parent_id = $1 AND child_id = $2', [req.auth.sub, childId])
    if (!rows.length) return res.status(404).json({ error: 'Child not found.' })
    if (!(await featureOnFor(childId, 'shoutouts'))) return res.status(403).json(OFF)
    return res.json({ shoutouts: await shoutoutsFor(childId) })
  } catch (error) {
    console.error('child shoutouts failed:', error)
    return res.status(500).json({ error: 'Could not load shoutouts.' })
  }
})

// ─── Photo gallery ───────────────────────────────────────────────────────
// Bytes live in Postgres and are only ever served through GET /gallery/:id/image
// to someone allowed to see that photo: never a public URL.

const PHOTO_COLS = `p.id, p.school_id, p.task_id, p.uploaded_by, p.caption, p.status, p.created_at,
  p.removal_note, p.removal_requested_at, t.title AS task_title, u.name AS uploader_name, u.role AS uploader_role`

const shapePhoto = (p, { staff = false } = {}) => ({
  id: p.id, caption: p.caption || '', status: p.status, at: p.created_at, taskTitle: p.task_title || null,
  ...(staff ? { uploader: p.uploader_name || '', uploaderRole: p.uploader_role || '', removalRequested: Boolean(p.removal_requested_at), removalNote: p.removal_note || '' } : {}),
})

// Can this student see this approved photo? Same school, and for an event
// photo, signed up (approved) for that event.
async function studentSees(studentId, schoolId, p) {
  if (p.school_id !== schoolId) return false
  if (!p.task_id) return true
  const { rows } = await query(`SELECT 1 FROM public_task_signups WHERE task_id = $1 AND user_id = $2 AND status = 'approved'`, [p.task_id, studentId])
  return rows.length > 0
}

async function loadPhoto(id) {
  const { rows } = await query(
    `SELECT ${PHOTO_COLS} FROM gallery_photos p LEFT JOIN public_tasks t ON t.id = p.task_id LEFT JOIN users u ON u.id = p.uploaded_by WHERE p.id = $1`,
    [id],
  )
  return rows[0] || null
}

// What a Task Maker may upload to: their recent events and, for each, the
// schools whose students they approved (names only).
router.get('/gallery/targets', limiter, requireDb, requireAuth('volunteer'), requireFeature('photo_gallery'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT t.id AS task_id, t.title, to_char(t.date, 'YYYY-MM-DD') AS date, sc.id AS school_id, sc.name AS school_name
         FROM public_tasks t
         JOIN public_task_signups g ON g.task_id = t.id AND g.status = 'approved'
         JOIN users s ON s.id = g.user_id AND s.role = 'student'
         JOIN schools sc ON sc.id = s.school_id
        WHERE ${MANAGED_BY_SQL('t', '$1')} AND t.date BETWEEN CURRENT_DATE - 90 AND CURRENT_DATE + 1
        GROUP BY t.id, t.title, t.date, sc.id, sc.name ORDER BY t.date DESC, sc.name LIMIT 300`,
      [req.auth.sub],
    )
    const tasks = new Map()
    for (const r of rows) {
      if (!tasks.has(r.task_id)) tasks.set(r.task_id, { id: r.task_id, title: r.title, date: r.date, schools: [] })
      tasks.get(r.task_id).schools.push({ id: r.school_id, name: r.school_name })
    }
    return res.json({ tasks: [...tasks.values()] })
  } catch (error) {
    console.error('gallery targets failed:', error)
    return res.status(500).json({ error: 'Could not load your events.' })
  }
})

router.post('/gallery', writeLimiter, requireDb, requireAuth('school', 'school_staff', 'volunteer'), requireFeature('photo_gallery'), async (req, res) => {
  const img = parseImage(req.body?.image)
  if (!img) return res.status(400).json({ error: 'Use a JPEG, PNG or WebP picture under 700 KB.' })
  const clean = stripImageMetadata(img.type.split('/')[1], img.buf)
  if (!clean) return res.status(400).json({ error: 'Could not read that picture.' })
  const caption = readCaption(req.body?.caption)
  try {
    const u = await me(req.auth.sub)
    let schoolId
    let taskId = null
    let status = 'pending'
    if (STAFF.includes(u.role)) {
      if (!u.school_id) return res.status(403).json({ error: 'Your account is not linked to a school.' })
      schoolId = u.school_id
      // An adviser's own upload counts as approved.
      status = 'approved'
    } else {
      taskId = String(req.body?.taskId || '')
      schoolId = String(req.body?.schoolId || '')
      if (!ID_RE.test(taskId) || !ID_RE.test(schoolId)) return res.status(400).json({ error: 'Pick an event and a school.' })
      const access = await canManageTask(taskId, u.id)
      if (!access.allowed) return res.status(404).json({ error: 'Event not found.' })
      const { rows } = await query(
        `SELECT 1 FROM public_task_signups g JOIN users s ON s.id = g.user_id
          WHERE g.task_id = $1 AND g.status = 'approved' AND s.school_id = $2 LIMIT 1`,
        [taskId, schoolId],
      )
      if (!rows.length) return res.status(400).json({ error: 'No students from that school are on this event.' })
      if (!(await featureOnForSchool(schoolId, 'photo_gallery'))) return res.status(409).json({ error: 'That school has the photo gallery turned off.' })
    }
    const id = uid('gph')
    await query(
      `INSERT INTO gallery_photos (id, school_id, task_id, uploaded_by, caption, image_type, image_data, status, approved_by, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [id, schoolId, taskId, u.id, caption || null, img.type, clean, status, status === 'approved' ? u.id : null, status === 'approved' ? new Date() : null],
    )
    return res.status(201).json({ id, status })
  } catch (error) {
    console.error('gallery upload failed:', error)
    return res.status(500).json({ error: 'Could not upload the photo.' })
  }
})

// Advisers: everything for their school, waiting ones and removal asks first.
router.get('/gallery/school', limiter, requireDb, requireAuth(...STAFF), requireFeature('photo_gallery'), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.status(403).json({ error: 'Your account is not linked to a school.' })
    const { rows } = await query(
      `SELECT ${PHOTO_COLS} FROM gallery_photos p LEFT JOIN public_tasks t ON t.id = p.task_id LEFT JOIN users u ON u.id = p.uploaded_by
        WHERE p.school_id = $1 ORDER BY (p.status = 'approved'), p.created_at DESC LIMIT 200`,
      [u.school_id],
    )
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, objectType: 'gallery', schoolId: u.school_id, meta: { photos: rows.length } })
    return res.json({ photos: rows.map((p) => shapePhoto(p, { staff: true })) })
  } catch (error) {
    console.error('school gallery failed:', error)
    return res.status(500).json({ error: 'Could not load photos.' })
  }
})

router.post('/gallery/:id/approve', writeLimiter, requireDb, requireAuth(...STAFF), requireFeature('photo_gallery'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Photo not found.' })
  try {
    const u = await me(req.auth.sub)
    const { rowCount } = await query(
      `UPDATE gallery_photos SET status = 'approved', approved_by = $3, approved_at = now(),
              removal_requested_by = NULL, removal_note = NULL, removal_requested_at = NULL
        WHERE id = $1 AND school_id = $2`,
      [req.params.id, u?.school_id || '', u?.id],
    )
    if (!rowCount) return res.status(404).json({ error: 'Photo not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('gallery approve failed:', error)
    return res.status(500).json({ error: 'Could not approve the photo.' })
  }
})

router.delete('/gallery/:id', writeLimiter, requireDb, requireAuth('school', 'school_staff', 'volunteer'), requireFeature('photo_gallery'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Photo not found.' })
  try {
    const u = await me(req.auth.sub)
    // Advisers delete any photo of their school; a Task Maker their own.
    const { rowCount } = STAFF.includes(u.role)
      ? await query('DELETE FROM gallery_photos WHERE id = $1 AND school_id = $2', [req.params.id, u.school_id || ''])
      : await query('DELETE FROM gallery_photos WHERE id = $1 AND uploaded_by = $2', [req.params.id, u.id])
    if (!rowCount) return res.status(404).json({ error: 'Photo not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('gallery delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the photo.' })
  }
})

// A Task Maker's own uploads and whether they were approved.
router.get('/gallery/uploads', limiter, requireDb, requireAuth('volunteer'), requireFeature('photo_gallery'), async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT ${PHOTO_COLS}, sc.name AS school_name FROM gallery_photos p LEFT JOIN public_tasks t ON t.id = p.task_id
         LEFT JOIN users u ON u.id = p.uploaded_by JOIN schools sc ON sc.id = p.school_id
        WHERE p.uploaded_by = $1 ORDER BY p.created_at DESC LIMIT 100`,
      [req.auth.sub],
    )
    return res.json({ photos: rows.map((p) => ({ ...shapePhoto(p), schoolName: p.school_name })) })
  } catch (error) {
    console.error('my uploads failed:', error)
    return res.status(500).json({ error: 'Could not load your photos.' })
  }
})

router.get('/gallery/mine', limiter, requireDb, requireAuth('student'), requireFeature('photo_gallery'), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.json({ photos: [] })
    const { rows } = await query(
      `SELECT ${PHOTO_COLS} FROM gallery_photos p LEFT JOIN public_tasks t ON t.id = p.task_id LEFT JOIN users u ON u.id = p.uploaded_by
        WHERE p.school_id = $1 AND p.status = 'approved'
          AND (p.task_id IS NULL OR EXISTS (SELECT 1 FROM public_task_signups g WHERE g.task_id = p.task_id AND g.user_id = $2 AND g.status = 'approved'))
        ORDER BY p.created_at DESC LIMIT 60`,
      [u.school_id, u.id],
    )
    return res.json({ photos: rows.map((p) => shapePhoto(p)) })
  } catch (error) {
    console.error('student gallery failed:', error)
    return res.status(500).json({ error: 'Could not load photos.' })
  }
})

router.get('/gallery/:id/image', limiter, requireDb, requireAuth(), requireFeature('photo_gallery'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Photo not found.' })
  try {
    const p = await loadPhoto(req.params.id)
    const u = p && await me(req.auth.sub)
    let ok = false
    if (p && u) {
      if (STAFF.includes(u.role)) ok = u.school_id === p.school_id
      else if (u.role === 'volunteer') ok = p.uploaded_by === u.id
      else if (u.role === 'student') ok = p.status === 'approved' && await studentSees(u.id, u.school_id, p)
    }
    if (!ok) return res.status(404).json({ error: 'Photo not found.' })
    const { rows: [img] } = await query('SELECT image_type, image_data FROM gallery_photos WHERE id = $1', [p.id])
    res.set('Content-Type', img.image_type)
    res.set('Cache-Control', 'private, no-store')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(img.image_data)
  } catch (error) {
    console.error('gallery image failed:', error)
    return res.status(500).json({ error: 'Could not load the photo.' })
  }
})

// A student asks for a photo to come down: it's hidden at once, and an
// adviser then deletes it (or puts it back).
router.post('/gallery/:id/removal', writeLimiter, requireDb, requireAuth('student'), requireFeature('photo_gallery'), async (req, res) => {
  if (!ID_RE.test(req.params.id)) return res.status(404).json({ error: 'Photo not found.' })
  const note = String(req.body?.note || '').trim().slice(0, REMOVAL_NOTE_MAX_CHARS)
  try {
    const p = await loadPhoto(req.params.id)
    const u = await me(req.auth.sub)
    if (!p || p.status !== 'approved' || !(await studentSees(u.id, u.school_id, p))) return res.status(404).json({ error: 'Photo not found.' })
    await query(
      `UPDATE gallery_photos SET status = 'hidden', removal_requested_by = $2, removal_note = $3, removal_requested_at = now() WHERE id = $1`,
      [p.id, u.id, note || null],
    )
    return res.json({ ok: true })
  } catch (error) {
    console.error('gallery removal failed:', error)
    return res.status(500).json({ error: 'Could not send that request.' })
  }
})

// ─── Public impact page ──────────────────────────────────────────────────

// The school's own link and whether it's on.
router.get('/impact-page/link', limiter, requireDb, requireAuth(...STAFF), async (req, res) => {
  try {
    const u = await me(req.auth.sub)
    if (!u?.school_id) return res.status(403).json({ error: 'Your account is not linked to a school.' })
    const { rows: [s] } = await query('SELECT pin FROM schools WHERE id = $1', [u.school_id])
    const on = await featureOnForSchool(u.school_id, 'public_impact_page')
    return res.json({ on, code: on ? s?.pin || null : null })
  } catch (error) {
    console.error('impact link failed:', error)
    return res.status(500).json({ error: 'Could not load your page link.' })
  }
})

// Public: GET /api/engagement/impact-page/<school code>. Totals for this school
// year only, and only while the school has the page turned on.
router.get('/impact-page/:code', publicLimiter, requireDb, async (req, res) => {
  const code = String(req.params.code || '').trim().toLowerCase()
  const notFound = () => res.status(404).json({ error: 'This page isn’t available.' })
  if (!/^[a-z]+-?\d{3,5}$/.test(code)) return notFound()
  try {
    const { rows: [s] } = await query(`SELECT s.id, s.name, ${schoolActiveCols('s')} FROM schools s WHERE s.pin = $1 LIMIT 1`, [code])
    if (!s || !schoolIsActive(s) || !(await featureOnForSchool(s.id, 'public_impact_page'))) return notFound()
    const impact = await impactFor([s.id], 'year')
    res.set('Cache-Control', 'public, max-age=300')
    return res.json(publicImpactShape(s, impact))
  } catch (error) {
    console.error('public impact page failed:', error)
    return res.status(500).json({ error: 'Could not load this page.' })
  }
})

export default router
