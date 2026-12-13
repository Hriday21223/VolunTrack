// Invite a friend (#493). A student or volunteer gets a personal link,
// /invite/<code>; a friend who signs up through it is recorded on their
// account (users.invited_by, set in POST /api/auth/register), and the inviter
// sees how many friends joined — a count, never who. That count drives the
// "Bring a Friend" and "Team Builder" badges (src/lib/achievements.js).
//
// Most users are minors, so: no invite link for under-13 accounts, and the
// public lookup gives out only the inviter's first name.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { generateInviteCode } from '../ids.js'
import { SPOTS_USED_SQL } from '../spots.js'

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

export const INVITE_ROLES = ['student', 'volunteer']
const CODE_RE = /^[a-z2-9]{10}$/

export function normalizeInviteCode(raw) {
  const code = String(raw || '').trim().toLowerCase()
  return CODE_RE.test(code) ? code : null
}

// Who owns a code, if they may still invite. Shared with the register route.
export async function inviterForCode(raw) {
  const code = normalizeInviteCode(raw)
  if (!code) return null
  const { rows } = await query(
    `SELECT id, name FROM users
      WHERE invite_code = $1 AND role = ANY($2) AND NOT COALESCE(under_13, false)`,
    [code, INVITE_ROLES],
  )
  return rows[0] || null
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0]?.slice(0, 30) || ''
}

// A friend counts once their account can be used: an under-13 sign-up still
// waiting on a parent doesn't, and is deleted if the parent never answers.
const JOINED_SQL = `SELECT COUNT(*)::int AS n FROM users
                     WHERE invited_by = $1 AND COALESCE(parental_consent_status, '') <> 'pending'`

// GET /api/invites/mine → { code, joined } — makes the code the first time.
router.get('/mine', limiter, requireDb, requireAuth(...INVITE_ROLES), async (req, res) => {
  try {
    const { rows } = await query('SELECT invite_code, under_13 FROM users WHERE id = $1', [req.auth.sub])
    const me = rows[0]
    if (!me) return res.status(404).json({ error: 'Account not found.' })
    if (me.under_13) return res.status(403).json({ error: 'Invites are for students 13 and older.' })

    let code = me.invite_code
    for (let attempt = 0; !code && attempt < 5; attempt++) {
      try {
        const set = await query(
          'UPDATE users SET invite_code = $1 WHERE id = $2 AND invite_code IS NULL RETURNING invite_code',
          [generateInviteCode(), req.auth.sub],
        )
        code = set.rows[0]?.invite_code
        // Another request made it first: read that one.
        if (!code) code = (await query('SELECT invite_code FROM users WHERE id = $1', [req.auth.sub])).rows[0]?.invite_code
      } catch (error) {
        if (error.code !== '23505') throw error // unique clash: try another code
      }
    }
    if (!code) return res.status(500).json({ error: 'Could not make your invite link.' })

    const joined = (await query(JOINED_SQL, [req.auth.sub])).rows[0].n
    return res.json({ code, joined })
  } catch (error) {
    console.error('invite lookup failed:', error)
    return res.status(500).json({ error: 'Could not load your invite link.' })
  }
})

// "Volunteer with me" (#1445): an inviter's personal code plus a task they
// are going to. The task counts only while they still hold a live sign-up
// (pending or approved) and it is open, not past, and its organizer isn't
// suspended. Shared with the sign-up route, which stores the inviter on the
// friend's sign-up (public_task_signups.invited_by) when this holds.
export const LIVE_TASK_SQL = `t.status = 'open' AND t.date >= CURRENT_DATE - 1
  AND NOT EXISTS (SELECT 1 FROM users cu WHERE cu.id = t.created_by AND cu.posting_suspended_at IS NOT NULL)`

export async function inviterGoingTo(db, rawCode, taskId) {
  const code = normalizeInviteCode(rawCode)
  if (!code || typeof taskId !== 'string' || !taskId || taskId.length > 100) return null
  const { rows } = await db.query(
    `SELECT u.id, u.name FROM users u
       JOIN public_task_signups s ON s.user_id = u.id AND s.task_id = $2 AND s.status IN ('pending', 'approved')
       JOIN public_tasks t ON t.id = s.task_id
      WHERE u.invite_code = $1 AND u.role = ANY($3) AND NOT COALESCE(u.under_13, false)
        AND ${LIVE_TASK_SQL}`,
    [code, taskId, INVITE_ROLES],
  )
  return rows[0] || null
}

// GET /api/invites/:code/task/:taskId → { firstName, task } for the
// /with/:code/:taskId page. task is null when the inviter isn't going any
// more or the task has ended; the page then offers the rest of the list.
// Only what the public opportunities list already shows about a task.
router.get('/:code/task/:taskId', limiter, requireDb, async (req, res) => {
  try {
    const inviter = await inviterForCode(req.params.code)
    if (!inviter) return res.status(404).json({ error: 'Invite not found.' })
    const going = await inviterGoingTo({ query }, req.params.code, req.params.taskId)
    let task = null
    if (going) {
      const { rows } = await query(
        `SELECT t.id, t.title, t.description, t.category, to_char(t.date, 'YYYY-MM-DD') AS date, t.time,
                t.is_online, CASE WHEN t.is_online THEN NULL ELSE t.location END AS location,
                t.creator_name, t.slots_total, ${SPOTS_USED_SQL('t.id')} AS slots_filled
           FROM public_tasks t WHERE t.id = $1`,
        [req.params.taskId],
      )
      if (rows[0]) {
        const r = rows[0]
        task = {
          id: r.id,
          title: r.title,
          description: String(r.description || '').slice(0, 500),
          category: r.category,
          date: r.date,
          time: r.time,
          isOnline: r.is_online,
          location: r.location,
          organizer: r.creator_name,
          spotsLeft: Math.max(0, Number(r.slots_total || 0) - Number(r.slots_filled || 0)),
        }
      }
    }
    return res.json({ firstName: firstName(inviter.name), task })
  } catch (error) {
    console.error('volunteer-with lookup failed:', error)
    return res.status(500).json({ error: 'Could not look up that invite.' })
  }
})

// GET /api/invites/:code → { firstName } for the landing page, or 404.
router.get('/:code', limiter, requireDb, async (req, res) => {
  try {
    const inviter = await inviterForCode(req.params.code)
    if (!inviter) return res.status(404).json({ error: 'Invite not found.' })
    return res.json({ firstName: firstName(inviter.name) })
  } catch (error) {
    console.error('invite landing lookup failed:', error)
    return res.status(500).json({ error: 'Could not look up that invite.' })
  }
})

export default router
