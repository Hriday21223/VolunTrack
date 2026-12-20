// The phone widget's numbers for accounts that don't log their own hours
// (#1563, #1631): parents, event hosts (Task Makers) and admins. Students'
// widget is filled from the hours already on the device (src/hooks/useData).
// School, co-adviser and organization accounts have no widget.
// Counts only, never a name other than a parent's own children's first names,
// and only for the signed-in account. The app saves the answer on the phone
// for its home-screen and Lock Screen widgets; nothing else reads it.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { attentionFor } from './helpDesk.js'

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

async function parentSummary(userId, today) {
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
  // A child checked in at an event right now (#1631): the newest check-in
  // today that hasn't checked out, within the 12-hour shift limit.
  const { rows: [at] } = await query(
    `SELECT u.id, split_part(COALESCE(u.name, ''), ' ', 1) AS first, t.title, s.share_location
       FROM parent_child_links k
       JOIN users u ON u.id = k.child_id
       JOIN public_task_signups s ON s.user_id = u.id
       JOIN public_tasks t ON t.id = s.task_id
      WHERE k.parent_id = $1 AND s.status = 'approved' AND t.date = $2::date
        AND s.checked_in_at IS NOT NULL AND s.checked_out_at IS NULL
        AND s.checked_in_at > now() - interval '12 hours'
      ORDER BY s.checked_in_at DESC LIMIT 1`,
    [userId, today],
  )
  return {
    kind: 'parent',
    atEvent: at ? { childId: at.id, childName: at.first || null, title: String(at.title).slice(0, 60), sharing: !!at.share_location } : null,
    children: rows.length,
    childName: rows.length === 1 ? rows[0].first || null : null,
    weekHours: round(rows.reduce((n, r) => n + r.hours, 0)),
  }
}

async function hostSummary(userId, today) {
  const mine = '(t.created_by = $1 OR EXISTS (SELECT 1 FROM task_cohosts c WHERE c.task_id = t.id AND c.user_id = $1))'
  const [{ rows: next }, { rows: pending }, { rows: [now] }] = await Promise.all([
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
    // An in-person event today (#1631): how many approved volunteers are in.
    query(
      `SELECT t.id, t.title,
              (SELECT COUNT(*)::int FROM public_task_signups s WHERE s.task_id = t.id AND s.status = 'approved') AS approved,
              (SELECT COUNT(*)::int FROM public_task_signups s WHERE s.task_id = t.id AND s.status = 'approved'
                  AND s.checked_in_at IS NOT NULL AND s.checked_out_at IS NULL) AS checked_in
         FROM public_tasks t
        WHERE ${mine} AND t.date = $2::date AND t.status <> 'cancelled' AND NOT t.is_online
        ORDER BY t.time NULLS LAST LIMIT 1`,
      [userId, today],
    ),
  ])
  const n = next[0]
  return {
    kind: 'host',
    next: n ? { title: String(n.title).slice(0, 60), date: n.date, time: n.time || null, taken: n.taken, spots: n.spots } : null,
    pending: pending[0].n,
    today: now ? { taskId: now.id, title: String(now.title).slice(0, 60), approved: now.approved, checkedIn: now.checked_in } : null,
  }
}

// Admins (#1631): what's waiting in their own areas, counts only.
async function adminSummary(userId) {
  const c = await attentionFor(userId)
  return { kind: 'admin', inbox: c.inbox || 0, helpLine: c.helpLine || 0, feedback: c.feedback || 0, approvals: c.approvals || 0 }
}

// The phone's own date (yyyy-MM-dd) when it's within a day of ours, so
// "today" means the volunteer's today, not the server's UTC date.
function todayFrom(q) {
  const d = String(q || '')
  const now = Date.now()
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const t = Date.parse(`${d}T12:00:00Z`)
    if (Number.isFinite(t) && Math.abs(t - now) <= 36 * 3600 * 1000) return d
  }
  return new Date(now).toISOString().slice(0, 10)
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
router.get('/', limiter, requireAuth('parent', 'volunteer', 'admin'), async (req, res) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  try {
    const role = req.auth.role
    const today = todayFrom(req.query.today)
    const summary = role === 'parent' ? await parentSummary(req.auth.sub, today)
      : role === 'volunteer' ? await hostSummary(req.auth.sub, today)
        : await adminSummary(req.auth.sub)
    res.set('Cache-Control', 'private, no-store')
    return res.json(summary)
  } catch (error) {
    console.error('widget summary failed:', error)
    return res.status(500).json({ error: 'Could not load the widget.' })
  }
})

export default router
