// Mounted at /api/safety (#1842, part of #1805). Two optional features for
// schools, each behind its own switch (server/featureSwitches.js):
//  - anomaly_flags: hours that look unusual, for the adviser to look at
//    (server/anomalyFlags.js). Never rejects or changes an entry.
//  - data_retention: how long the school keeps its notes and messages about
//    students who left or graduated (server/dataRetention.js). Deleting only
//    happens when the main school account presses Delete on a preview.

import express from 'express'
import { createHash } from 'node:crypto'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase, getPool } from '../db.js'
import { requireAuth } from '../auth.js'
import { recordAudit, AUDIT } from '../audit.js'
import { requireFeature } from '../featureAccess.js'
import { clubScope, inScope } from '../clubScope.js'
import { findAnomalies } from '../anomalyFlags.js'
import { readRetentionYears, planRetention, MIN_YEARS, MAX_YEARS } from '../dataRetention.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const sha = (s) => createHash('sha256').update(String(s)).digest('hex')

async function schoolIdOf(userId) {
  const { rows } = await query('SELECT school_id FROM users WHERE id = $1', [userId])
  return rows[0]?.school_id || null
}

// ── Hours that look unusual ───────────────────────────────────────────────
const MAX_DAYS = 365

// GET /anomalies?days=90&all=1 — flags over this school's students' entries
// from the last `days` days (default 90). `all` also lists ones marked fine.
router.get('/anomalies', limiter, requireDb, requireAuth('school', 'school_staff'), requireFeature('anomaly_flags'), async (req, res) => {
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const days = Math.min(MAX_DAYS, Math.max(7, Number.parseInt(req.query.days, 10) || 90))
    const scope = await clubScope(req.auth.sub)
    const { rows: students } = await query(`SELECT id, name FROM users WHERE school_id = $1 AND role = 'student'`, [schoolId])
    const mine = students.filter((s) => inScope(scope, s.id))
    const ids = mine.map((s) => s.id)
    const names = new Map(mine.map((s) => [s.id, s.name]))
    if (ids.length === 0) return res.json({ flags: [], days })

    const [{ rows: logs }, { rows: checkins }, { rows: signoffs }, { rows: reviewed }] = await Promise.all([
      query(
        `SELECT id, user_id, to_char(date, 'YYYY-MM-DD') AS date, activity, hours
           FROM logs WHERE user_id = ANY($1) AND date >= CURRENT_DATE - $2::int AND verification_status <> 'rejected'`,
        [ids, days],
      ),
      query(
        `SELECT s.user_id, s.task_id, t.title, s.checked_in_at, s.checked_out_at
           FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
          WHERE s.user_id = ANY($1) AND s.checked_in_at IS NOT NULL AND s.checked_out_at IS NOT NULL
            AND s.checked_in_at >= now() - make_interval(days => $2::int)`,
        [ids, days],
      ),
      // Every approved sign-off by a supervisor who signed one of these
      // students' entries; `proven` = this one's email was confirmed.
      query(
        `SELECT lower(v.supervisor_email) AS email, COALESCE(v.signer_name, v.supervisor_name) AS name,
                v.log_id, v.student_user_id,
                (v.delivery = 'voluntrack' OR v.email_confirmed_at IS NOT NULL) AS proven
           FROM supervisor_verifications v
          WHERE v.status = 'approved' AND v.student_user_id = ANY($1)
            AND COALESCE(v.responded_at, v.created_at) >= now() - make_interval(days => $2::int)`,
        [ids, days],
      ),
      query('SELECT flag_key FROM anomaly_flag_reviews WHERE school_id = $1', [schoolId]),
    ])

    const flags = findAnomalies({
      logs: logs.map((l) => ({ id: l.id, userId: l.user_id, date: l.date, activity: l.activity, hours: l.hours })),
      checkins: checkins.map((c) => ({ userId: c.user_id, taskId: c.task_id, title: c.title, in: c.checked_in_at, out: c.checked_out_at })),
      signoffs: signoffs.map((s) => ({ supervisorKey: sha(s.email), supervisorName: s.name, logId: s.log_id, userId: s.student_user_id, proven: s.proven })),
    })
    const fine = new Set(reviewed.map((r) => r.flag_key))
    const showAll = req.query.all === '1'
    const out = flags
      .map((f) => ({ id: sha(f.key).slice(0, 32), ...f, key: undefined }))
      .map((f) => ({ ...f, reviewed: fine.has(f.id), students: f.userIds.map((id) => ({ id, name: names.get(id) || '' })) }))
      .filter((f) => showAll || !f.reviewed)
    recordAudit(req, { action: AUDIT.ANOMALY_FLAGS_READ, schoolId, objectType: 'school', objectId: schoolId, meta: { flags: out.length, days } })
    return res.json({ flags: out, days })
  } catch (error) {
    console.error('anomaly flags failed:', error)
    return res.status(500).json({ error: 'Could not check the hours.' })
  }
})

// POST /anomalies/:id/review { fine: true | false } — "Looks fine" hides a
// flag for this school; false shows it again. Never changes the entries.
router.post('/anomalies/:id/review', limiter, requireDb, requireAuth('school', 'school_staff'), requireFeature('anomaly_flags'), async (req, res) => {
  const id = String(req.params.id || '')
  if (!/^[a-f0-9]{32}$/.test(id)) return res.status(400).json({ error: 'Unknown flag.' })
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    if (req.body?.fine === false) {
      await query('DELETE FROM anomaly_flag_reviews WHERE school_id = $1 AND flag_key = $2', [schoolId, id])
    } else {
      await query(
        `INSERT INTO anomaly_flag_reviews (school_id, flag_key, reviewed_by) VALUES ($1, $2, $3)
         ON CONFLICT (school_id, flag_key) DO UPDATE SET reviewed_by = EXCLUDED.reviewed_by, reviewed_at = now()`,
        [schoolId, id, req.auth.sub],
      )
    }
    recordAudit(req, { action: AUDIT.ANOMALY_FLAG_REVIEWED, schoolId, objectType: 'anomaly_flag', objectId: id, meta: { fine: req.body?.fine !== false } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('anomaly review failed:', error)
    return res.status(500).json({ error: 'Could not save that.' })
  }
})

// ── Data retention ───────────────────────────────────────────────────────

// Students this school still holds records about who left it (notes or a
// message thread, while they're no longer on its list), and graduates still
// on its list. `since` is when they left: for a graduate the grade move that
// made them "Graduated"; for someone who left, the newest record the school
// holds about them (so the date can only come out later, never earlier).
async function retentionCandidates(schoolId) {
  const { rows: left } = await query(
    `WITH n AS (SELECT student_id, COUNT(*)::int AS notes, MAX(created_at) AS last FROM student_notes WHERE school_id = $1 GROUP BY student_id),
          c AS (SELECT student_id, COUNT(*)::int AS chats, MAX(updated_at) AS last FROM school_chats WHERE school_id = $1 GROUP BY student_id)
     SELECT u.id, u.name, COALESCE(n.notes, 0) AS notes, COALESCE(c.chats, 0) AS chats,
            GREATEST(n.last, c.last) AS since
       FROM users u
       LEFT JOIN n ON n.student_id = u.id
       LEFT JOIN c ON c.student_id = u.id
      WHERE (n.student_id IS NOT NULL OR c.student_id IS NOT NULL)
        AND u.school_id IS DISTINCT FROM $1`,
    [schoolId],
  )
  const { rows: grads } = await query(
    `SELECT u.id, u.name,
            (SELECT COUNT(*)::int FROM student_notes WHERE school_id = $1 AND student_id = u.id) AS notes,
            (SELECT COUNT(*)::int FROM school_chats WHERE school_id = $1 AND student_id = u.id) AS chats,
            (SELECT MAX(r.run_at) FROM school_grade_rollovers r, jsonb_array_elements(r.changes) ch
              WHERE r.school_id = $1 AND r.undone_at IS NULL
                AND ch->>'userId' = u.id AND lower(ch->>'to') = 'graduated') AS since
       FROM users u
      WHERE u.school_id = $1 AND u.role = 'student' AND lower(COALESCE(u.grade, '')) = 'graduated'`,
    [schoolId],
  )
  return [
    ...left.map((r) => ({ studentId: r.id, name: r.name, reason: 'left', since: r.since, notes: r.notes, chats: r.chats })),
    // A graduate with no recorded grade move has no known date: never included.
    ...grads.filter((r) => r.since).map((r) => ({ studentId: r.id, name: r.name, reason: 'graduated', since: r.since, notes: r.notes, chats: r.chats })),
  ]
}

async function retentionPlan(schoolId) {
  const { rows } = await query('SELECT retention_years FROM schools WHERE id = $1', [schoolId])
  const years = rows[0]?.retention_years || null
  const plan = planRetention(await retentionCandidates(schoolId), years)
  // The preview's fingerprint: Delete only works on exactly the list shown.
  const token = sha(`${schoolId}|${years}|${plan.due.join(',')}`).slice(0, 32)
  return { years, ...plan, token }
}

// GET /retention — the school's choice. Co-advisers read; the main account edits.
router.get('/retention', limiter, requireDb, requireAuth('school', 'school_staff'), requireFeature('data_retention'), async (req, res) => {
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const { rows } = await query('SELECT retention_years FROM schools WHERE id = $1', [schoolId])
    return res.json({ years: rows[0]?.retention_years || null, min: MIN_YEARS, max: MAX_YEARS, canEdit: req.auth.role === 'school' })
  } catch (error) {
    console.error('retention read failed:', error)
    return res.status(500).json({ error: 'Could not load the setting.' })
  }
})

// PUT /retention { years: null | 1..7 } — main school account only.
router.put('/retention', limiter, requireDb, requireAuth('school'), requireFeature('data_retention'), async (req, res) => {
  const r = readRetentionYears(req.body?.years)
  if (r.error) return res.status(400).json({ error: r.error })
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    await query('UPDATE schools SET retention_years = $2 WHERE id = $1', [schoolId, r.years])
    recordAudit(req, { action: AUDIT.RETENTION_CHANGED, schoolId, objectType: 'school', objectId: schoolId, meta: { years: r.years } })
    return res.json({ years: r.years })
  } catch (error) {
    console.error('retention save failed:', error)
    return res.status(500).json({ error: 'Could not save the setting.' })
  }
})

// GET /retention/preview — who would be affected, when, and what; nothing
// is deleted. `due` ones are the only ones Delete would touch today.
router.get('/retention/preview', limiter, requireDb, requireAuth('school'), requireFeature('data_retention'), async (req, res) => {
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const plan = await retentionPlan(schoolId)
    recordAudit(req, { action: AUDIT.RETENTION_PREVIEWED, schoolId, objectType: 'school', objectId: schoolId, meta: { listed: plan.items.length, due: plan.due.length } })
    return res.json({
      years: plan.years,
      token: plan.token,
      dueCount: plan.due.length,
      items: plan.items.slice(0, 500).map((i) => ({
        studentId: i.studentId, name: i.name, reason: i.reason, since: i.since, deleteOn: i.deleteOn, due: i.due, notes: i.notes, chats: i.chats,
      })),
    })
  } catch (error) {
    console.error('retention preview failed:', error)
    return res.status(500).json({ error: 'Could not build the list.' })
  }
})

// POST /retention/run { token } — deletes what the preview listed as due,
// only if the list is still exactly the same (else 409: look again).
router.post('/retention/run', limiter, requireDb, requireAuth('school'), requireFeature('data_retention'), async (req, res) => {
  try {
    const schoolId = await schoolIdOf(req.auth.sub)
    if (!schoolId) return res.status(404).json({ error: 'School not found.' })
    const plan = await retentionPlan(schoolId)
    if (!plan.years) return res.status(400).json({ error: 'Choose how long to keep the data first.' })
    if (String(req.body?.token || '') !== plan.token) {
      return res.status(409).json({ error: 'The list changed since you looked. Check it again before deleting.', changed: true })
    }
    if (plan.due.length === 0) return res.json({ deleted: 0 })
    const graduates = new Set(plan.items.filter((i) => i.due && i.reason === 'graduated').map((i) => String(i.studentId)))
    const client = await getPool().connect()
    let notes = 0
    let chats = 0
    let unlinked = 0
    try {
      await client.query('BEGIN')
      const n = await client.query('DELETE FROM student_notes WHERE school_id = $1 AND student_id = ANY($2)', [schoolId, plan.due])
      const c = await client.query('DELETE FROM school_chats WHERE school_id = $1 AND student_id = ANY($2)', [schoolId, plan.due])
      notes = n.rowCount
      chats = c.rowCount
      if (graduates.size > 0) {
        const g = [...graduates]
        await client.query('DELETE FROM club_members WHERE user_id = ANY($2) AND club_id IN (SELECT id FROM school_clubs WHERE school_id = $1)', [schoolId, g])
        const u = await client.query(
          `UPDATE users SET school_id = NULL WHERE id = ANY($2) AND school_id = $1 AND role = 'student' AND lower(COALESCE(grade, '')) = 'graduated'`,
          [schoolId, g],
        )
        unlinked = u.rowCount
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
    recordAudit(req, { action: AUDIT.RETENTION_RUN, schoolId, objectType: 'school', objectId: schoolId, meta: { students: plan.due.length, notes, chats, unlinked, years: plan.years } })
    return res.json({ deleted: plan.due.length, notes, chats, unlinked })
  } catch (error) {
    console.error('retention run failed:', error)
    return res.status(500).json({ error: 'Could not delete the data. Nothing was changed.' })
  }
})

export default router
