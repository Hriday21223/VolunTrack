import { isObjectionable, OBJECTIONABLE_MESSAGE } from '../contentFilter.js'
import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { uid } from '../ids.js'
import { notify } from '../notifications.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { escapeHtml } from '../html.js'
import { CLOSED_OUT_SQL, canManageTask } from '../taskCohosts.js'
import { cleanBody, shortName, permissionsFor, KEEP_DAYS_AFTER_EVENT, NOTIFY_EVERY_MINUTES } from '../eventChat.js'
import { REPORT_REASONS } from './reports.js'

// Event group messages (#1625). One group chat per volunteer task: the
// organizer and co-hosts post, approved volunteers can reply, and everyone in
// the event sees every message. There are no private one-to-one chats, since
// we can't tell which volunteers are adults. A linked parent of an approved
// volunteer reads the chat (never posts). Someone who blocked the organizer
// isn't in it. Volunteers are shown by first name and last initial. The chat
// ends when the event is closed out (CLOSED_OUT_SQL), like the organizer's
// view of its volunteers, and its messages are deleted 30 days after the
// event. Notices are a bell + push, at most every 15 minutes per person per
// event, never while muted.
const router = express.Router()
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))
const readLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const sendLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 60, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const reportLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })

const chatLink = (taskId) => `/event-chat/${encodeURIComponent(taskId)}`

// An approved volunteer who hasn't blocked the task's creator.
const VOLUNTEER_SQL = (taskAlias, userParam) => `EXISTS (
  SELECT 1 FROM public_task_signups s WHERE s.task_id = ${taskAlias}.id AND s.user_id = ${userParam} AND s.status = 'approved'
     AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = s.user_id AND b.blocked_id = ${taskAlias}.created_by))`
const PARENT_SQL = (taskAlias, userParam) => `EXISTS (
  SELECT 1 FROM public_task_signups s JOIN parent_child_links l ON l.child_id = s.user_id
   WHERE s.task_id = ${taskAlias}.id AND l.parent_id = ${userParam} AND s.status = 'approved')`
const HOST_SQL = (taskAlias, userParam) => `(${taskAlias}.created_by = ${userParam} OR EXISTS (
  SELECT 1 FROM task_cohosts c JOIN users cu ON cu.id = c.user_id
   WHERE c.task_id = ${taskAlias}.id AND c.user_id = ${userParam} AND cu.posting_suspended_at IS NULL))`

// The event and this person's place in it, or null when it doesn't exist.
async function placeIn(taskId, userId) {
  const { rows: [t] } = await query(
    `SELECT t.id, t.title, t.date, t.created_by, ${CLOSED_OUT_SQL('t')} AS closed,
            ${VOLUNTEER_SQL('t', '$2')} AS volunteer, ${PARENT_SQL('t', '$2')} AS parent,
            (SELECT posting_suspended_at IS NOT NULL FROM users WHERE id = $2) AS suspended
       FROM public_tasks t WHERE t.id = $1`,
    [String(taskId), String(userId)],
  )
  if (!t) return null
  const access = await canManageTask(t.id, userId)
  const place = access.allowed ? 'host' : t.volunteer ? 'volunteer' : t.parent ? 'parent' : null
  return { task: t, place, can: permissionsFor(place, { closed: t.closed, suspended: t.suspended }) }
}

function refuse(res, found) {
  if (!found) return res.status(404).json({ error: 'Event not found.' })
  if (!found.place) return res.status(403).json({ error: 'Only the event’s organizer, its approved volunteers and their parents can see these messages.' })
  return res.status(410).json({ error: 'This event’s messages have ended.', closed: true })
}

async function messagesFor(taskId, me) {
  const { rows } = await query(
    `SELECT m.id, m.sender_id, m.is_host, m.body, m.deleted_at, m.created_at, u.name
       FROM event_chat_messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.task_id = $1
        -- Someone this person blocked (#1649) disappears from their view.
        AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = $2 AND b.blocked_id = m.sender_id)
      ORDER BY m.created_at DESC LIMIT 300`,
    [taskId, me],
  )
  return rows.reverse().map((m) => ({
    id: m.id,
    mine: m.sender_id === me,
    host: m.is_host,
    // Hosts are named in full (people need to know who the organizer is);
    // volunteers by first name and last initial.
    from: m.is_host ? (m.name || 'Organizer') : shortName(m.name),
    body: m.deleted_at ? '' : m.body,
    deleted: !!m.deleted_at,
    at: m.created_at,
  }))
}

const prune = () => query(
  `DELETE FROM event_chat_messages m USING public_tasks t
    WHERE t.id = m.task_id AND t.date < CURRENT_DATE - ${KEEP_DAYS_AFTER_EVENT}`,
).catch(() => {})

// GET /api/event-chat/mine — the events whose messages I can see (still open).
router.get('/mine', readLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  try {
    const { rows } = await query(
      `SELECT t.id, t.title, t.date,
              CASE WHEN ${HOST_SQL('t', '$1')} THEN 'host' WHEN ${VOLUNTEER_SQL('t', '$1')} THEN 'volunteer' ELSE 'parent' END AS place,
              COALESCE(r.muted, false) AS muted,
              (SELECT COUNT(*)::int FROM event_chat_messages m
                WHERE m.task_id = t.id AND m.deleted_at IS NULL AND m.sender_id IS DISTINCT FROM $1
                  AND m.created_at > COALESCE(r.last_read_at, 'epoch')) AS unread,
              (SELECT MAX(m.created_at) FROM event_chat_messages m WHERE m.task_id = t.id) AS last_at
         FROM public_tasks t
         LEFT JOIN event_chat_reads r ON r.task_id = t.id AND r.user_id = $1
        WHERE NOT ${CLOSED_OUT_SQL('t')}
          AND (${HOST_SQL('t', '$1')} OR ${VOLUNTEER_SQL('t', '$1')} OR ${PARENT_SQL('t', '$1')})
        ORDER BY t.date ASC, t.id LIMIT 50`,
      [me],
    )
    return res.json({
      events: rows.map((r) => ({ id: r.id, title: r.title, date: r.date, place: r.place, muted: r.muted, unread: r.muted ? 0 : r.unread, lastAt: r.last_at })),
      unread: rows.reduce((n, r) => n + (r.muted ? 0 : r.unread), 0),
    })
  } catch (error) {
    console.error('event chats failed:', error.message)
    return res.status(500).json({ error: 'Could not load your event messages.' })
  }
})

// GET /api/event-chat/:taskId — the messages (and marks them read).
router.get('/:taskId', readLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    const { rows: [r] } = await query(
      `INSERT INTO event_chat_reads (task_id, user_id, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (task_id, user_id) DO UPDATE SET last_read_at = now() RETURNING muted`,
      [found.task.id, me],
    )
    return res.json({
      event: { id: found.task.id, title: found.task.title, date: found.task.date },
      place: found.place,
      can: { post: found.can.post, moderate: found.can.moderate },
      muted: !!r?.muted,
      messages: await messagesFor(found.task.id, me),
    })
  } catch (error) {
    console.error('event chat failed:', error.message)
    return res.status(500).json({ error: 'Could not load the messages.' })
  }
})

// Bell + push for everyone else in the event: hosts and approved volunteers
// (not parents), not muted, at most every 15 minutes while unread.
async function tellOthers(task, senderId, body) {
  const { rows } = await query(
    `WITH members AS (
       SELECT t.created_by AS user_id FROM public_tasks t WHERE t.id = $1
       UNION SELECT c.user_id FROM task_cohosts c WHERE c.task_id = $1
       UNION SELECT s.user_id FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id
              WHERE s.task_id = $1 AND s.status = 'approved'
                AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = s.user_id AND b.blocked_id = t.created_by)
     )
     INSERT INTO event_chat_reads (task_id, user_id, last_read_at, notified_at)
     SELECT $1, m.user_id, to_timestamp(0), now() FROM members m WHERE m.user_id IS NOT NULL AND m.user_id <> $2
       AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.blocker_id = m.user_id AND b.blocked_id = $2)
     ON CONFLICT (task_id, user_id) DO UPDATE SET notified_at = now()
       WHERE event_chat_reads.muted = false
         AND (event_chat_reads.notified_at IS NULL
              OR event_chat_reads.notified_at < event_chat_reads.last_read_at
              OR event_chat_reads.notified_at < now() - make_interval(mins => $3))
     RETURNING user_id`,
    [task.id, senderId, NOTIFY_EVERY_MINUTES],
  )
  const preview = body.length > 120 ? `${body.slice(0, 117)}…` : body
  for (const r of rows) notify(r.user_id, { kind: 'event_message', title: task.title, body: preview, link: chatLink(task.id) })
}

// POST /api/event-chat/:taskId { body }
router.post('/:taskId', sendLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  const { body, error } = cleanBody(req.body?.body)
  if (error) return res.status(400).json({ error })
  if (isObjectionable(body)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE, objectionable: true })
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    if (!found.can.post) return res.status(403).json({ error: 'You can read these messages but not write here.' })
    await query(
      'INSERT INTO event_chat_messages (id, task_id, sender_id, is_host, body) VALUES ($1, $2, $3, $4, $5)',
      [uid('ecm'), found.task.id, me, found.place === 'host', body],
    )
    await query(
      `INSERT INTO event_chat_reads (task_id, user_id, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (task_id, user_id) DO UPDATE SET last_read_at = now()`,
      [found.task.id, me],
    )
    tellOthers(found.task, me, body).catch((e) => console.error('event chat notice failed:', e.message))
    prune()
    return res.status(201).json({ messages: await messagesFor(found.task.id, me) })
  } catch (e) {
    console.error('event chat send failed:', e.message)
    return res.status(500).json({ error: 'Could not send your message.' })
  }
})

// DELETE /api/event-chat/:taskId/messages/:id — your own, or any as a host.
router.delete('/:taskId/messages/:id', sendLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    const { rowCount } = await query(
      `UPDATE event_chat_messages SET deleted_at = now(), body = ''
        WHERE id = $1 AND task_id = $2 AND deleted_at IS NULL AND (sender_id = $3 OR $4)`,
      [String(req.params.id), found.task.id, me, found.can.moderate],
    )
    if (!rowCount) return res.status(404).json({ error: 'Message not found.' })
    return res.json({ messages: await messagesFor(found.task.id, me) })
  } catch (e) {
    console.error('event chat delete failed:', e.message)
    return res.status(500).json({ error: 'Could not delete the message.' })
  }
})

// PUT /api/event-chat/:taskId/mute { muted }
router.put('/:taskId/mute', readLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  const muted = req.body?.muted === true
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    await query(
      `INSERT INTO event_chat_reads (task_id, user_id, muted) VALUES ($1, $2, $3)
       ON CONFLICT (task_id, user_id) DO UPDATE SET muted = $3`,
      [found.task.id, me, muted],
    )
    return res.json({ muted })
  } catch (e) {
    console.error('event chat mute failed:', e.message)
    return res.status(500).json({ error: 'Could not change that.' })
  }
})

// POST /api/event-chat/:taskId/messages/:id/report { reason, details? }
// Goes to Admin → Reports like a reported event, naming the message's writer.
// POST /api/event-chat/:taskId/messages/:id/block — block whoever wrote it
// (#1649). Their messages disappear from your view at once, you get no notices
// for them, and they're listed in Settings → Blocked people to undo.
router.post('/:taskId/messages/:id/block', reportLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    const { rows: [m] } = await query('SELECT sender_id FROM event_chat_messages WHERE id = $1 AND task_id = $2', [String(req.params.id), found.task.id])
    if (!m?.sender_id) return res.status(404).json({ error: 'Message not found.' })
    if (m.sender_id === me) return res.status(400).json({ error: 'You can’t block yourself.' })
    await query('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [me, m.sender_id])
    const again = await placeIn(req.params.taskId, me)
    return res.json({ ok: true, messages: await messagesFor(found.task.id, me), can: again?.can ? { post: again.can.post, moderate: again.can.moderate } : null })
  } catch (e) {
    console.error('event chat block failed:', e.message)
    return res.status(500).json({ error: 'Could not block.' })
  }
})

router.post('/:taskId/messages/:id/report', reportLimiter, requireDb, requireAuth(), async (req, res) => {
  const me = req.auth.sub
  const reason = String(req.body?.reason || '')
  const details = String(req.body?.details || '').trim().slice(0, 500)
  if (!REPORT_REASONS[reason]) return res.status(400).json({ error: 'Choose a reason.' })
  try {
    const found = await placeIn(req.params.taskId, me)
    if (!found?.can.read) return refuse(res, found)
    const { rows: [m] } = await query(
      `SELECT m.sender_id, m.body, u.name FROM event_chat_messages m LEFT JOIN users u ON u.id = m.sender_id
        WHERE m.id = $1 AND m.task_id = $2 AND m.deleted_at IS NULL`,
      [String(req.params.id), found.task.id],
    )
    if (!m) return res.status(404).json({ error: 'Message not found.' })
    if (m.sender_id === me) return res.status(400).json({ error: 'You can’t report your own message.' })
    const text = `Event message: “${m.body.slice(0, 600)}”${details ? `\nWhy: ${details}` : ''}`
    const { rows: [saved] } = await query(
      `INSERT INTO content_reports (id, reporter_id, task_id, reported_user_id, reason, details)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (reporter_id, task_id) WHERE status = 'pending'
       DO UPDATE SET reason = EXCLUDED.reason, details = EXCLUDED.details, reported_user_id = EXCLUDED.reported_user_id
       RETURNING id`,
      [uid('rpt'), me, found.task.id, m.sender_id, reason, text],
    )
    const to = process.env.ADMIN_EMAIL
    if (saved && to) {
      const link = `${String(process.env.FRONTEND_URL || '').replace(/\/$/, '')}/admin/reports`
      sendEmail({
        to,
        subject: `Report: a message in ${found.task.title}`,
        html: `<p>A message in an event's group chat was reported.</p>
<p><strong>Event:</strong> ${escapeHtml(found.task.title)}<br><strong>Written by:</strong> ${escapeHtml(m.name || 'a deleted account')}</p>
<p><strong>Reason:</strong> ${escapeHtml(REPORT_REASONS[reason])}<br><strong>Message:</strong> ${escapeHtml(m.body.slice(0, 600))}${details ? `<br><strong>Details:</strong> ${escapeHtml(details)}` : ''}</p>
<p>Review it in <a href="${link}">Feedback → Reports</a>. Apple expects reports to be acted on within 24 hours.</p>${emailFooterHtml()}`,
      }).catch((e) => console.error('message report email failed:', e.message))
    }
    return res.status(201).json({ ok: true })
  } catch (e) {
    console.error('event chat report failed:', e.message)
    return res.status(500).json({ error: 'Could not send the report.' })
  }
})

export default router
