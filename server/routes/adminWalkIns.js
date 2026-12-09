import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { CODE_MAX_SENDS, CODE_MAX_TRIES } from '../quickWalkIns.js'

// Admin → Events → Walk-in check-ins (#1225): how quick check-ins without an
// account (#1210) are going. Per event: walk-ins in and out, and the emailed
// codes still around. Codes are deleted once used and a day after they expire,
// so "waiting" and "problem" are about the last day or so; walk-ins cover the
// chosen window. Needs the Events area (server/adminPermissions.js).
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))

export const WINDOWS = [7, 30, 90]
export const windowDays = (v) => (WINDOWS.includes(Number(v)) ? Number(v) : 30)

router.get('/', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const days = windowDays(req.query.days)
  try {
    const { rows: events } = await query(
      `WITH w AS (
         SELECT task_id,
                count(*)::int AS walk_ins,
                count(*) FILTER (WHERE checked_out_at IS NOT NULL)::int AS checked_out,
                max(checked_in_at) AS last_at
           FROM public_task_email_signups
          WHERE walk_in AND checked_in_at > now() - ($1 || ' days')::interval
          GROUP BY task_id
       ), c AS (
         SELECT task_id,
                count(*) FILTER (WHERE expires_at > now() AND attempts < $3)::int AS waiting,
                count(*) FILTER (WHERE expires_at <= now())::int AS unused,
                count(*) FILTER (WHERE sends >= $2 OR attempts >= $3)::int AS problems,
                max(sent_at) AS last_sent
           FROM public_task_quick_codes GROUP BY task_id
       )
       SELECT t.id, t.title, t.date, COALESCE(t.creator_name, u.name) AS organizer,
              COALESCE(w.walk_ins, 0) AS walk_ins, COALESCE(w.checked_out, 0) AS checked_out,
              COALESCE(c.waiting, 0) AS waiting, COALESCE(c.unused, 0) AS unused, COALESCE(c.problems, 0) AS problems,
              GREATEST(w.last_at, c.last_sent) AS last_at
         FROM public_tasks t
         LEFT JOIN users u ON u.id = t.created_by
         LEFT JOIN w ON w.task_id = t.id
         LEFT JOIN c ON c.task_id = t.id
        WHERE w.task_id IS NOT NULL OR c.task_id IS NOT NULL
        ORDER BY GREATEST(w.last_at, c.last_sent) DESC NULLS LAST
        LIMIT 200`,
      [String(days), CODE_MAX_SENDS, CODE_MAX_TRIES],
    )
    const { rows: problems } = await query(
      `SELECT q.task_id, t.title, q.email, q.sends, q.attempts, q.sent_at, q.expires_at > now() AS live
         FROM public_task_quick_codes q JOIN public_tasks t ON t.id = q.task_id
        WHERE q.sends >= $1 OR q.attempts >= $2
        ORDER BY q.sent_at DESC LIMIT 100`,
      [CODE_MAX_SENDS, CODE_MAX_TRIES],
    )
    const totals = events.reduce((a, e) => ({
      walkIns: a.walkIns + e.walk_ins, checkedOut: a.checkedOut + e.checked_out, waiting: a.waiting + e.waiting, problems: a.problems + e.problems,
    }), { walkIns: 0, checkedOut: 0, waiting: 0, problems: 0 })
    return res.json({
      days,
      totals,
      events: events.map((e) => ({
        id: e.id, title: e.title, date: e.date, organizer: e.organizer || null,
        walkIns: e.walk_ins, checkedOut: e.checked_out, waiting: e.waiting, unused: e.unused, problems: e.problems, lastAt: e.last_at,
      })),
      problems: problems.map((p) => ({
        taskId: p.task_id, title: p.title, email: p.email, sends: p.sends, attempts: p.attempts, sentAt: p.sent_at, live: p.live,
        why: p.attempts >= CODE_MAX_TRIES ? 'tries' : 'sends',
      })),
      limits: { sends: CODE_MAX_SENDS, tries: CODE_MAX_TRIES },
    })
  } catch (error) {
    console.error('admin walk-ins failed:', error.message)
    return res.status(500).json({ error: 'Could not load walk-in check-ins.' })
  }
})

export default router
