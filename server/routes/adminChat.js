import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'

// Admin team chat (#1116). Every admin (the main admin and invited ones,
// whatever their areas) can use it: one shared room, `team`, and a private
// chat with each other admin, whose room id is that admin's user id.
// recipient_id NULL = the shared room. Read state is a last_read_at per
// admin per room. The panel polls while the tab is open and visible.
const router = express.Router()

// The open tab polls every few seconds, so this is looser than other admin routes.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 400, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const sendLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'You are sending messages too fast. Wait a moment.' } })

export const MAX_BODY = 2000
const KEEP_DAYS = 365
const PAGE = 200
let lastPrune = 0

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

// 'team', or the id of another current admin. Anything else is refused.
export async function resolveRoom(room, me) {
  const r = String(room || '')
  if (r === 'team') return 'team'
  if (!r || r === me || r.length > 64) return null
  const { rows } = await query('SELECT id FROM users WHERE id = $1 AND role = $2', [r, 'admin'])
  return rows[0] ? r : null
}

export function cleanBody(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n').trim()
  if (!text || text.length > MAX_BODY) return null
  return text
}

// Messages in a room as the viewer sees it.
function roomWhere(room, me, params) {
  if (room === 'team') return 'm.recipient_id IS NULL'
  params.push(me, room)
  const a = params.length - 1
  const b = params.length
  return `((m.sender_id = $${a} AND m.recipient_id = $${b}) OR (m.sender_id = $${b} AND m.recipient_id = $${a}))`
}

const shape = (row, me) => ({
  id: row.id,
  senderId: row.sender_id,
  senderName: row.sender_name || 'A former admin',
  mine: row.sender_id === me,
  body: row.body,
  createdAt: row.created_at,
})

// GET /api/admin/chat/rooms — the shared room and one per other admin, each
// with its unread count and last message.
router.get('/rooms', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const [{ rows: admins }, { rows: unread }, { rows: last }] = await Promise.all([
      query('SELECT id, name, email FROM users WHERE role = $1 AND id <> $2 ORDER BY name', ['admin', me]),
      query(
        `SELECT CASE WHEN m.recipient_id IS NULL THEN 'team' ELSE m.sender_id END AS room, COUNT(*)::int AS n
           FROM admin_chat_messages m
           LEFT JOIN admin_chat_reads r ON r.user_id = $1
                AND r.room = CASE WHEN m.recipient_id IS NULL THEN 'team' ELSE m.sender_id END
          WHERE m.sender_id IS DISTINCT FROM $1
            AND (m.recipient_id IS NULL OR m.recipient_id = $1)
            AND m.created_at > COALESCE(r.last_read_at, 'epoch')
          GROUP BY 1`,
        [me],
      ),
      query(
        `SELECT DISTINCT ON (room) room, body, created_at, sender_id FROM (
           SELECT CASE WHEN m.recipient_id IS NULL THEN 'team'
                       WHEN m.sender_id = $1 THEN m.recipient_id ELSE m.sender_id END AS room,
                  m.body, m.created_at, m.sender_id
             FROM admin_chat_messages m
            WHERE m.recipient_id IS NULL OR m.recipient_id = $1 OR m.sender_id = $1
         ) x ORDER BY room, created_at DESC`,
        [me],
      ),
    ])
    const unreadBy = Object.fromEntries(unread.map((u) => [u.room, u.n]))
    const lastBy = Object.fromEntries(last.map((l) => [l.room, { body: l.body.slice(0, 120), createdAt: l.created_at, mine: l.sender_id === me }]))
    const rooms = [
      { id: 'team', name: 'All admins', unread: unreadBy.team || 0, last: lastBy.team || null },
      ...admins.map((a) => ({ id: a.id, name: a.name || a.email, email: a.email, unread: unreadBy[a.id] || 0, last: lastBy[a.id] || null })),
    ]
    return res.json({ rooms, total: rooms.reduce((n, r) => n + r.unread, 0) })
  } catch (error) {
    console.error('admin chat rooms failed:', error)
    return res.status(500).json({ error: 'Could not load the team chat.' })
  }
})

// GET /api/admin/chat/unread — just the total, for the tab's badge.
router.get('/unread', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const { rows } = await query(
      `SELECT COUNT(*)::int AS n
         FROM admin_chat_messages m
         LEFT JOIN admin_chat_reads r ON r.user_id = $1
              AND r.room = CASE WHEN m.recipient_id IS NULL THEN 'team' ELSE m.sender_id END
        WHERE m.sender_id IS DISTINCT FROM $1
          AND (m.recipient_id IS NULL OR m.recipient_id = $1)
          AND m.created_at > COALESCE(r.last_read_at, 'epoch')`,
      [me],
    )
    return res.json({ total: rows[0]?.n || 0 })
  } catch (error) {
    console.error('admin chat unread failed:', error)
    return res.status(500).json({ error: 'Could not load the team chat.' })
  }
})

// GET /api/admin/chat/messages?room=&after= — the latest messages in a room,
// or only those after a time (for polling).
router.get('/messages', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.query.room, me)
    if (!room) return res.status(400).json({ error: 'Pick a chat.' })
    const params = []
    let where = roomWhere(room, me, params)
    const after = req.query.after ? new Date(String(req.query.after)) : null
    if (after && !Number.isNaN(after.getTime())) {
      params.push(after.toISOString())
      where += ` AND m.created_at > $${params.length}`
    }
    const { rows } = await query(
      `SELECT * FROM (
         SELECT m.id, m.sender_id, m.body, m.created_at, u.name AS sender_name
           FROM admin_chat_messages m LEFT JOIN users u ON u.id = m.sender_id
          WHERE ${where}
          ORDER BY m.created_at DESC LIMIT ${PAGE}
       ) x ORDER BY created_at ASC`,
      params,
    )
    return res.json({ room, messages: rows.map((r) => shape(r, me)) })
  } catch (error) {
    console.error('admin chat messages failed:', error)
    return res.status(500).json({ error: 'Could not load the messages.' })
  }
})

// POST /api/admin/chat/messages { room, body }
router.post('/messages', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.body?.room, me)
    if (!room) return res.status(400).json({ error: 'Pick a chat.' })
    const body = cleanBody(req.body?.body)
    if (!body) return res.status(400).json({ error: `Write a message of up to ${MAX_BODY} characters.` })
    const { rows } = await query(
      `INSERT INTO admin_chat_messages (id, sender_id, recipient_id, body) VALUES ($1, $2, $3, $4)
       RETURNING id, sender_id, body, created_at, (SELECT name FROM users WHERE id = $2) AS sender_name`,
      [uid('chat'), me, room === 'team' ? null : room, body],
    )
    // Sending counts as reading everything up to now in that room.
    await query(
      `INSERT INTO admin_chat_reads (user_id, room, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (user_id, room) DO UPDATE SET last_read_at = now()`,
      [me, room],
    )
    if (Date.now() - lastPrune > 24 * 60 * 60 * 1000) {
      lastPrune = Date.now()
      query('DELETE FROM admin_chat_messages WHERE created_at < now() - make_interval(days => $1)', [KEEP_DAYS]).catch(() => {})
    }
    return res.status(201).json({ message: shape(rows[0], me) })
  } catch (error) {
    console.error('admin chat send failed:', error)
    return res.status(500).json({ error: 'Could not send the message.' })
  }
})

// POST /api/admin/chat/read { room } — mark a room read up to now.
router.post('/read', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.body?.room, me)
    if (!room) return res.status(400).json({ error: 'Pick a chat.' })
    await query(
      `INSERT INTO admin_chat_reads (user_id, room, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (user_id, room) DO UPDATE SET last_read_at = now()`,
      [me, room],
    )
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat read failed:', error)
    return res.status(500).json({ error: 'Could not update the chat.' })
  }
})

// DELETE /api/admin/chat/messages/:id — only your own message.
router.delete('/messages/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM admin_chat_messages WHERE id = $1 AND sender_id = $2', [String(req.params.id), req.auth.sub])
    if (!rowCount) return res.status(404).json({ error: 'That message is gone or isn\'t yours.' })
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the message.' })
  }
})

export default router
