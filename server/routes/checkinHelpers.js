// Event check-in helpers (#1801), /api/checkin-helpers. A Task Maker or school
// (anyone canManageTask() lets run the event) gives a helper a link that can
// ONLY show that one event's check-in QR code and the 4-digit codes volunteers
// read off it, until the end of the event's day. No roster, no contact or
// emergency details, no other events, no exports, nothing else in the app.
//
// The link is /checkin-helper#t=<token> (after '#', so it never reaches a
// server log or a Referer); only a hash is stored. Each request checks the row,
// so turning a link off stops it at once. Making, turning off and using a link
// are audited, against the organizer who made it.
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { addressKey } from '../addressKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { uid, generateToken } from '../ids.js'
import { recordAudit, AUDIT } from '../audit.js'
import { canManageTask, refuseTaskAccess } from '../taskCohosts.js'
import { checkinCode, CHECKIN_WINDOW_MS } from './school.js'
import {
  newOpaqueToken, tokenHash, looksLikeToken, helperLinkExpiry, helperLabel, helperLinkProblem, helperScreen, HELPER_MAX_ACTIVE,
} from '../helperRoles.js'

const router = express.Router()

const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false })
// The helper's screen polls every few seconds through a whole event.
const helperLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  keyGenerator: (req) => `helper:${addressKey(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a minute.' },
})

router.use((req, res, next) => {
  if (!hasDatabase()) return res.status(503).json({ error: 'Not available.' })
  res.set('Cache-Control', 'no-store')
  next()
})

const linkOut = (r) => ({
  id: r.id, label: r.label, expiresAt: r.expires_at, revokedAt: r.revoked_at || null,
  lastUsedAt: r.last_used_at || null, createdAt: r.created_at,
  active: !r.revoked_at && new Date(r.expires_at) > new Date(),
})

// GET /tasks/:taskId — the organizer's helper links for one event.
router.get('/tasks/:taskId', limiter, requireAuth(), async (req, res) => {
  try {
    if (refuseTaskAccess(res, await canManageTask(req.params.taskId, req.auth.sub), "Only the task's organizer or a co-host can see its check-in helpers.")) return
    const { rows } = await query(
      'SELECT id, label, expires_at, revoked_at, last_used_at, created_at FROM checkin_helper_links WHERE task_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.params.taskId],
    )
    return res.json({ links: rows.map(linkOut) })
  } catch (error) {
    console.error('checkin helpers list failed:', error)
    return res.status(500).json({ error: 'Could not load the helper links.' })
  }
})

// POST /tasks/:taskId { label, hours? } → { link, path } (the path is shown once).
router.post('/tasks/:taskId', limiter, requireAuth(), async (req, res) => {
  try {
    const access = await canManageTask(req.params.taskId, req.auth.sub)
    if (refuseTaskAccess(res, access, "Only the task's organizer or a co-host can give a helper a check-in link.")) return
    const { rows: [task] } = await query('SELECT id, status, is_online, date, created_by FROM public_tasks WHERE id = $1', [req.params.taskId])
    if (!task) return res.status(404).json({ error: 'Task not found.' })
    if (task.status === 'cancelled') return res.status(400).json({ error: 'This task was cancelled.' })
    if (task.is_online) return res.status(400).json({ error: 'An online task has no check-in at the door.' })
    const expiresAt = helperLinkExpiry(task.date, new Date(), req.body?.hours)
    if (!expiresAt) return res.status(400).json({ error: 'This event is over.' })
    const { rows: [{ n }] } = await query(
      'SELECT COUNT(*)::int AS n FROM checkin_helper_links WHERE task_id = $1 AND revoked_at IS NULL AND expires_at > now()',
      [task.id],
    )
    if (n >= HELPER_MAX_ACTIVE) return res.status(409).json({ error: `At most ${HELPER_MAX_ACTIVE} helper links at once. Turn one off first.` })
    const { token, hash } = newOpaqueToken()
    const id = uid('chl')
    const label = helperLabel(req.body?.label) || 'Helper'
    const { rows: [row] } = await query(
      `INSERT INTO checkin_helper_links (id, task_id, created_by, label, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, label, expires_at, revoked_at, last_used_at, created_at`,
      [id, task.id, req.auth.sub, label, hash, expiresAt],
    )
    recordAudit(req, { action: AUDIT.CHECKIN_HELPER_CREATED, objectType: 'public_task', objectId: task.id, meta: { linkId: id, expiresAt } })
    return res.status(201).json({ link: linkOut(row), path: `/checkin-helper#t=${token}` })
  } catch (error) {
    console.error('checkin helper create failed:', error)
    return res.status(500).json({ error: 'Could not make the helper link.' })
  }
})

// DELETE /:id — turns a helper link off at once.
router.delete('/:id', limiter, requireAuth(), async (req, res) => {
  try {
    const { rows: [link] } = await query('SELECT id, task_id FROM checkin_helper_links WHERE id = $1', [req.params.id])
    if (!link) return res.status(404).json({ error: 'Helper link not found.' })
    if (refuseTaskAccess(res, await canManageTask(link.task_id, req.auth.sub), "Only the task's organizer or a co-host can turn a helper link off.")) return
    await query('UPDATE checkin_helper_links SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [link.id])
    recordAudit(req, { action: AUDIT.CHECKIN_HELPER_REVOKED, objectType: 'public_task', objectId: link.task_id, meta: { linkId: link.id } })
    return res.json({ ok: true })
  } catch (error) {
    console.error('checkin helper revoke failed:', error)
    return res.status(500).json({ error: 'Could not turn the link off.' })
  }
})

// GET /helper (X-Helper-Token) — the helper's whole view: the event's name,
// day and place, the current QR code (only around the event's day), counts
// and the 4-digit codes of people scanning right now (first name + initial).
router.get('/helper', helperLimiter, async (req, res) => {
  const token = String(req.get('x-helper-token') || '')
  if (!looksLikeToken(token)) return res.status(401).json({ error: 'This check-in link doesn’t work. Ask the organizer for a new one.' })
  try {
    const { rows: [link] } = await query(
      `SELECT l.id, l.task_id, l.created_by, l.label, l.expires_at, l.revoked_at, l.last_used_at,
              t.title, to_char(t.date, 'YYYY-MM-DD') AS date, t.time, t.location, t.status AS task_status, t.checkin_secret,
              (t.date BETWEEN current_date - 1 AND current_date + 1) AS around_today
         FROM checkin_helper_links l JOIN public_tasks t ON t.id = l.task_id
        WHERE l.token_hash = $1`,
      [tokenHash(token)],
    )
    const problem = helperLinkProblem(link, null)
    if (!problem.ok) return res.status(problem.status).json({ error: problem.error, stopped: true })
    // Audited when first used and then at most every 30 minutes.
    const { rowCount: noted } = await query(
      `UPDATE checkin_helper_links SET last_used_at = now()
        WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '30 minutes')`,
      [link.id],
    )
    if (noted) {
      recordAudit({ auth: { sub: link.created_by, role: 'checkin_helper' }, ip: req.ip, headers: req.headers }, {
        action: AUDIT.CHECKIN_HELPER_USED, objectType: 'public_task', objectId: link.task_id, meta: { linkId: link.id },
      })
    }
    const base = { event: { title: link.title, date: link.date, time: link.time || null, location: link.location || null }, label: link.label, expiresAt: link.expires_at }
    if (!link.around_today) return res.json({ ...base, open: false })
    let secret = link.checkin_secret
    if (!secret) {
      await query('UPDATE public_tasks SET checkin_secret = $1 WHERE id = $2 AND checkin_secret IS NULL', [generateToken(), link.task_id])
      secret = (await query('SELECT checkin_secret FROM public_tasks WHERE id = $1', [link.task_id])).rows[0].checkin_secret
    }
    const { rows: people } = await query(
      `SELECT u.name, s.checked_in_at, s.checked_out_at,
              CASE WHEN s.screen_code_expires_at > now() THEN s.screen_code END AS screen_code
         FROM public_task_signups s JOIN users u ON u.id = s.user_id
        WHERE s.task_id = $1 AND s.status = 'approved'`,
      [link.task_id],
    )
    const windowIndex = Math.floor(Date.now() / CHECKIN_WINDOW_MS)
    return res.json({
      ...base,
      open: true,
      taskId: link.task_id,
      code: checkinCode(secret, link.task_id, windowIndex),
      refreshIn: Math.ceil(((windowIndex + 1) * CHECKIN_WINDOW_MS - Date.now()) / 1000),
      ...helperScreen(people),
    })
  } catch (error) {
    console.error('checkin helper view failed:', error)
    return res.status(500).json({ error: 'Could not load check-in.' })
  }
})

export default router
