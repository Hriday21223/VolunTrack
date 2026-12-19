import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { CLOSED_OUT_SQL, canManageTask } from '../taskCohosts.js'
import { shortName } from '../eventChat.js'
import {
  readPoint, sharingState, isUnder13, savePoint, forgetPoint, pointFor, pruneOld,
} from '../liveLocation.js'

// Live location at events (#1629). A checked-in volunteer may share where
// they are with the event's organizer and co-hosts and with their own linked
// parents, so nobody gets lost. The rules are in server/liveLocation.js:
// per-event opt-in, a parent's OK for under-13s, only between check-in and
// check-out (12 hours at most), and the location is kept only in memory,
// newest point only, never in the database.
const router = express.Router()
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))
const readLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
// A phone sends a point every 30 s; leave room for a few retries.
const pointLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })

const today = () => new Date().toISOString().slice(0, 10)

// The volunteer's sign-up for this event and everything the rules need.
// A volunteer who blocked the organizer never shares with them.
async function mySignup(taskId, userId) {
  const { rows: [r] } = await query(
    `SELECT s.id, s.status, s.checked_in_at, s.checked_out_at, s.share_location,
            u.under_13, u.turns_13_on, u.live_location_parent_ok_at,
            ${CLOSED_OUT_SQL('t')} AS closed,
            EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = s.user_id AND b.blocked_id = t.created_by) AS blocked,
            EXISTS (SELECT 1 FROM parent_child_links l WHERE l.child_id = s.user_id) AS has_parent
       FROM public_task_signups s
       JOIN public_tasks t ON t.id = s.task_id
       JOIN users u ON u.id = s.user_id
      WHERE s.task_id = $1 AND s.user_id = $2`,
    [String(taskId), String(userId)],
  )
  return r || null
}

function stateOf(r, now = new Date()) {
  const under13 = isUnder13({ under13: r.under_13, turns13On: r.turns_13_on }, today())
  const s = sharingState({
    approved: r.status === 'approved' && !r.blocked && !r.closed,
    checkedInAt: r.checked_in_at,
    checkedOutAt: r.checked_out_at,
    optedIn: r.share_location,
    under13,
    parentOk: Boolean(r.live_location_parent_ok_at),
    now,
  })
  return { ...s, under13 }
}

function mineShape(r) {
  const s = stateOf(r)
  return {
    sharing: s.can,
    reason: s.reason,
    optedIn: Boolean(r.share_location),
    under13: s.under13,
    parentOk: Boolean(r.live_location_parent_ok_at),
    hasParent: Boolean(r.has_parent),
    checkedIn: Boolean(r.checked_in_at && !r.checked_out_at),
  }
}

// GET /mine/:taskId: whether I'm sharing here and, if not, why.
router.get('/mine/:taskId', requireAuth(), readLimiter, requireDb, async (req, res) => {
  try {
    const r = await mySignup(req.params.taskId, req.auth.sub)
    if (!r || r.status !== 'approved') return res.status(404).json({ error: 'You aren’t signed up for this event.' })
    res.json(mineShape(r))
  } catch (error) {
    console.error('live location mine failed:', error.message)
    res.status(500).json({ error: 'Could not load location sharing.' })
  }
})

// PUT /mine/:taskId { share }: turn sharing on or off for this event.
router.put('/mine/:taskId', requireAuth(), readLimiter, requireDb, async (req, res) => {
  try {
    const share = req.body?.share === true
    const r = await mySignup(req.params.taskId, req.auth.sub)
    if (!r || r.status !== 'approved') return res.status(404).json({ error: 'You aren’t signed up for this event.' })
    if (share) {
      const s = stateOf({ ...r, share_location: true })
      if (s.reason === 'needs_parent') return res.status(403).json({ error: 'A parent needs to allow location sharing first, from their VolunTrack account.', reason: 'needs_parent' })
      if (r.blocked || r.closed) return res.status(409).json({ error: 'Location sharing isn’t available for this event.' })
    }
    await query('UPDATE public_task_signups SET share_location = $1 WHERE id = $2', [share, r.id])
    if (!share) forgetPoint(String(req.params.taskId), req.auth.sub)
    res.json(mineShape({ ...r, share_location: share }))
  } catch (error) {
    console.error('live location toggle failed:', error.message)
    res.status(500).json({ error: 'Could not change location sharing.' })
  }
})

// POST /mine/:taskId/point { lat, lng, accuracy }: the phone's newest position.
// Refused (and forgotten) the moment the rules no longer allow it, so a
// check-out stops sharing even if the phone keeps sending.
router.post('/mine/:taskId/point', requireAuth(), pointLimiter, requireDb, async (req, res) => {
  try {
    const taskId = String(req.params.taskId)
    const point = readPoint(req.body)
    if (!point) return res.status(400).json({ error: 'That isn’t a location.' })
    const r = await mySignup(taskId, req.auth.sub)
    if (!r) return res.status(404).json({ error: 'You aren’t signed up for this event.' })
    const s = stateOf(r)
    if (!s.can) {
      forgetPoint(taskId, req.auth.sub)
      return res.status(409).json({ error: 'Location sharing has stopped.', stop: true, reason: s.reason })
    }
    pruneOld()
    savePoint(taskId, req.auth.sub, point)
    res.json({ ok: true })
  } catch (error) {
    console.error('live location point failed:', error.message)
    res.status(500).json({ error: 'Could not send your location.' })
  }
})

// DELETE /mine/:taskId/point: forget my point now (the page stopped sharing).
router.delete('/mine/:taskId/point', requireAuth(), readLimiter, (req, res) => {
  forgetPoint(String(req.params.taskId), req.auth.sub)
  res.json({ ok: true })
})

// Checked-in volunteers of one event with the rules worked out.
async function checkedIn(taskId) {
  const { rows } = await query(
    `SELECT s.user_id, s.status, s.checked_in_at, s.checked_out_at, s.share_location,
            u.name, u.under_13, u.turns_13_on, u.live_location_parent_ok_at,
            false AS closed,
            EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = s.user_id AND b.blocked_id = t.created_by) AS blocked
       FROM public_task_signups s
       JOIN public_tasks t ON t.id = s.task_id
       JOIN users u ON u.id = s.user_id
      WHERE s.task_id = $1 AND s.status = 'approved' AND s.checked_in_at IS NOT NULL AND s.checked_out_at IS NULL`,
    [taskId],
  )
  return rows
}

// GET /task/:taskId: for the organizer and co-hosts, where the checked-in
// volunteers who chose to share are. Ends with the event (closed out).
router.get('/task/:taskId', requireAuth(), readLimiter, requireDb, async (req, res) => {
  try {
    const taskId = String(req.params.taskId)
    const access = await canManageTask(taskId, req.auth.sub)
    if (!access.found) return res.status(404).json({ error: 'Event not found.' })
    if (!access.allowed) return res.status(403).json({ error: 'Only the event’s organizer and co-hosts can see this.' })
    const { rows: [t] } = await query(`SELECT t.title, t.location, ${CLOSED_OUT_SQL('t')} AS closed FROM public_tasks t WHERE t.id = $1`, [taskId])
    if (t?.closed) return res.status(410).json({ error: 'This event has ended.', closed: true })
    const rows = await checkedIn(taskId)
    const people = []
    let notSharing = 0
    for (const r of rows) {
      const s = stateOf(r)
      const p = s.can ? pointFor(taskId, r.user_id) : null
      if (!s.can) { notSharing += 1; continue }
      people.push({ name: shortName(r.name), lat: p?.lat ?? null, lng: p?.lng ?? null, accuracy: p?.accuracy ?? null, at: p ? new Date(p.at).toISOString() : null })
    }
    res.json({ title: t?.title || '', location: t?.location || '', people, notSharing, checkedIn: rows.length })
  } catch (error) {
    console.error('live location task failed:', error.message)
    res.status(500).json({ error: 'Could not load locations.' })
  }
})

async function isParentOf(parentId, childId) {
  const { rows } = await query('SELECT 1 FROM parent_child_links WHERE parent_id = $1 AND child_id = $2', [parentId, String(childId)])
  return rows.length > 0
}

// GET /child/:childId: for a linked parent, where their child is at any event
// they're checked in to and sharing from, plus the under-13 switch.
router.get('/child/:childId', requireAuth('parent'), readLimiter, requireDb, async (req, res) => {
  try {
    const childId = String(req.params.childId)
    if (!(await isParentOf(req.auth.sub, childId))) return res.status(403).json({ error: 'You aren’t linked to this account.' })
    const { rows: [u] } = await query('SELECT under_13, turns_13_on, live_location_parent_ok_at FROM users WHERE id = $1', [childId])
    const { rows } = await query(
      `SELECT s.task_id, s.status, s.checked_in_at, s.checked_out_at, s.share_location, t.title,
              u.under_13, u.turns_13_on, u.live_location_parent_ok_at,
              ${CLOSED_OUT_SQL('t')} AS closed, false AS blocked
         FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id JOIN users u ON u.id = s.user_id
        WHERE s.user_id = $1 AND s.status = 'approved' AND s.checked_in_at IS NOT NULL AND s.checked_out_at IS NULL`,
      [childId],
    )
    const events = []
    for (const r of rows) {
      const s = stateOf(r)
      if (!s.can) continue
      const p = pointFor(String(r.task_id), childId)
      events.push({ taskId: r.task_id, title: r.title, lat: p?.lat ?? null, lng: p?.lng ?? null, accuracy: p?.accuracy ?? null, at: p ? new Date(p.at).toISOString() : null })
    }
    res.json({
      under13: isUnder13({ under13: u?.under_13, turns13On: u?.turns_13_on }, today()),
      parentOk: Boolean(u?.live_location_parent_ok_at),
      events,
    })
  } catch (error) {
    console.error('live location child failed:', error.message)
    res.status(500).json({ error: 'Could not load their location.' })
  }
})

// PUT /child/:childId/allow { allow }: a parent's OK for an under-13 to share
// at events (they still turn it on themselves for each event).
router.put('/child/:childId/allow', requireAuth('parent'), readLimiter, requireDb, async (req, res) => {
  try {
    const childId = String(req.params.childId)
    if (!(await isParentOf(req.auth.sub, childId))) return res.status(403).json({ error: 'You aren’t linked to this account.' })
    const allow = req.body?.allow === true
    await query('UPDATE users SET live_location_parent_ok_at = $1 WHERE id = $2', [allow ? new Date() : null, childId])
    if (!allow) {
      // Taking the OK back stops sharing at every event straight away.
      const { rows } = await query('UPDATE public_task_signups SET share_location = false WHERE user_id = $1 AND share_location RETURNING task_id', [childId])
      for (const r of rows) forgetPoint(String(r.task_id), childId)
    }
    res.json({ parentOk: allow })
  } catch (error) {
    console.error('live location allow failed:', error.message)
    res.status(500).json({ error: 'Could not save that.' })
  }
})

export default router
