// The phone widget's numbers for accounts that don't log their own hours
// (#1563): parents, school advisers, event hosts and organizations. Students'
// widget is filled from the hours already on the device (src/hooks/useData).
// Counts only, never a name other than a parent's own children's first names,
// and only for the signed-in account. The app saves the answer on the phone
// for its home-screen and Lock Screen widgets; nothing else reads it.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { clubScope } from '../clubScope.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

const round = (n) => Math.round((Number(n) || 0) * 10) / 10
// Logs dated in this Monday–Sunday week, not rejected.
const THIS_WEEK = `l.date >= date_trunc('week', current_date)::date AND COALESCE(l.verification_status, 'none') <> 'rejected'`

async function parentSummary(userId) {
  const { rows } = await query(
    `SELECT u.id, split_part(COALESCE(u.name, ''), ' ', 1) AS first,
            COALESCE((SELECT SUM(l.hours) FROM logs l
                       WHERE l.user_id = u.id AND ${THIS_WEEK}
                         AND l.created_at >= COALESCE(k.visible_from, k.created_at)), 0)::float AS hours
       FROM parent_child_links k JOIN users u ON u.id = k.child_id
      WHERE k.parent_id = $1
      ORDER BY u.created_at`,
    [userId],
  )
  return {
    kind: 'parent',
    children: rows.length,
    childName: rows.length === 1 ? rows[0].first || null : null,
    weekHours: round(rows.reduce((n, r) => n + r.hours, 0)),
  }
}

async function schoolSummary(userId) {
  const { rows: me } = await query('SELECT school_id FROM users WHERE id = $1', [userId])
  const schoolId = me[0]?.school_id
  if (!schoolId) return { kind: 'school', toCheck: 0, weekHours: 0 }
  const scope = await clubScope(userId)
  const ids = scope ? [...scope] : null
  const mine = ids ? ' AND l.user_id = ANY($2::text[])' : ''
  const args = ids ? [schoolId, ids] : [schoolId]
  const [{ rows: check }, { rows: week }] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS n FROM logs l JOIN users u ON u.id = l.user_id
        WHERE u.school_id = $1 AND u.role = 'student' AND l.verification_status IN ('none', 'pending')${mine}`,
      args,
    ),
    query(
      `SELECT COALESCE(SUM(l.hours), 0)::float AS hours FROM logs l JOIN users u ON u.id = l.user_id
        WHERE u.school_id = $1 AND u.role = 'student' AND ${THIS_WEEK}${mine}`,
      args,
    ),
  ])
  return { kind: 'school', toCheck: check[0].n, weekHours: round(week[0].hours) }
}

async function hostSummary(userId) {
  const mine = '(t.created_by = $1 OR EXISTS (SELECT 1 FROM task_cohosts c WHERE c.task_id = t.id AND c.user_id = $1))'
  const [{ rows: next }, { rows: pending }] = await Promise.all([
    query(
      `SELECT t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.slots_total AS spots,
              (SELECT COUNT(*)::int FROM public_task_signups s WHERE s.task_id = t.id AND s.status IN ('pending', 'approved')) AS taken
         FROM public_tasks t
        WHERE ${mine} AND t.status = 'open' AND t.date >= current_date
        ORDER BY t.date, t.time NULLS LAST LIMIT 1`,
      [userId],
    ),
    query(
      `SELECT COUNT(*)::int AS n FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
        WHERE ${mine} AND s.status = 'pending' AND t.date >= current_date`,
      [userId],
    ),
  ])
  const n = next[0]
  return {
    kind: 'host',
    next: n ? { title: String(n.title).slice(0, 60), date: n.date, time: n.time || null, taken: n.taken, spots: n.spots } : null,
    pending: pending[0].n,
  }
}

async function orgSummary(userId) {
  const { rows } = await query(
    `SELECT COUNT(DISTINCT s.id)::int AS schools,
            COALESCE((SELECT SUM(l.hours) FROM logs l JOIN users u ON u.id = l.user_id
                       JOIN schools s2 ON s2.id = u.school_id
                      WHERE s2.organization_id = o.id AND u.role = 'student' AND ${THIS_WEEK}), 0)::float AS hours
       FROM users me JOIN organizations o ON o.id = me.organization_id
       LEFT JOIN schools s ON s.organization_id = o.id
      WHERE me.id = $1
      GROUP BY o.id`,
    [userId],
  )
  return { kind: 'org', schools: rows[0]?.schools || 0, weekHours: round(rows[0]?.hours) }
}

// The Apple Watch's list of the person's own upcoming event sign-ups and
// where each stands (#1577): approved, waiting for the host or a parent,
// waitlisted (with their place) or cancelled by the host. Only their own,
// titles cut short, the next five.
async function upcomingSignups(userId) {
  const { rows } = await query(
    `SELECT t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time,
            CASE WHEN t.status = 'cancelled' THEN 'cancelled' ELSE s.status END AS status,
            CASE WHEN s.status = 'waitlisted' THEN (
              SELECT COUNT(*)::int + 1 FROM public_task_signups w
               WHERE w.task_id = s.task_id AND w.status = 'waitlisted' AND w.signed_up_at < s.signed_up_at
            ) END AS place
       FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
      WHERE s.user_id = $1 AND t.date >= current_date
        AND s.status IN ('pending', 'approved', 'waitlisted', 'parent_pending')
      ORDER BY t.date, t.time NULLS LAST
      LIMIT 5`,
    [userId],
  )
  return rows.map((r) => ({ title: String(r.title).slice(0, 60), date: r.date, time: r.time || null, status: r.status, place: r.place ?? null }))
}

// GET /api/widget/events
router.get('/events', limiter, requireAuth('student', 'volunteer', 'parent', 'school', 'school_staff', 'org'), async (req, res) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  try {
    res.set('Cache-Control', 'private, no-store')
    return res.json({ events: await upcomingSignups(req.auth.sub) })
  } catch (error) {
    console.error('widget events failed:', error)
    return res.status(500).json({ error: 'Could not load your events.' })
  }
})

// GET /api/widget
router.get('/', limiter, requireAuth('parent', 'school', 'school_staff', 'volunteer', 'org'), async (req, res) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  try {
    const role = req.auth.role
    const summary = role === 'parent' ? await parentSummary(req.auth.sub)
      : role === 'volunteer' ? await hostSummary(req.auth.sub)
        : role === 'org' ? await orgSummary(req.auth.sub)
          : await schoolSummary(req.auth.sub)
    res.set('Cache-Control', 'private, no-store')
    return res.json(summary)
  } catch (error) {
    console.error('widget summary failed:', error)
    return res.status(500).json({ error: 'Could not load the widget.' })
  }
})

export default router
