import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { adminAccess, adminRoleLabel } from '../adminPermissions.js'
import { isMainAdminEmail, sameSideSql } from '../mainAdmin.js'

const isMainEmail = (email) => isMainAdminEmail(email)
import { notifyChat, clearChatNotices, notifyMentions } from '../adminNotify.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { parseImage } from './helpDesk.js'

// Admin team chat (#1116, #1120). Every admin (the main admin and invited
// ones, whatever their areas) can use it. Rooms:
//   'team'        every admin (recipient_id and group_id NULL)
//   '<userId>'    a private chat with that admin (recipient_id set)
//   'g:<groupId>' a group chat of chosen admins (group_id set)
// Read state is a last_read_at per admin per room. The panel polls while the
// tab is open and visible, asking for rows changed (sent, edited or deleted)
// after the last one it saw, via updated_at.
const router = express.Router()

// The open tab polls every few seconds, so this is looser than other admin routes.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const sendLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false, message: { error: 'You are sending messages too fast. Wait a moment.' } })

export const MAX_BODY = 2000
export const MAX_GROUP_NAME = 60
// A message can be edited only this long after it was sent (#1123).
export const EDIT_HOURS = 24
// Deleting a message or a chat can be undone for this long (#1247). The text
// is kept in deleted_body only until then, and cleared a minute after.
export const UNDO_SECONDS = 30
const KEEP_DAYS = 365
const PAGE = 200
const MAX_GROUPS_PER_ADMIN = 20
let lastPrune = 0

// Presence (#1247): the admin panel checks /unread every 30 s while it's
// visible and the chat polls /messages every 5 s, so each of those notes the
// time (at most every 20 s). Seen in the last ONLINE_MS = online.
export const ONLINE_MS = 2 * 60 * 1000
function noteSeen(userId) {
  query(`UPDATE users SET admin_seen_at = now()
          WHERE id = $1 AND (admin_seen_at IS NULL OR admin_seen_at < now() - interval '20 seconds')`, [userId]).catch(() => {})
}
export const isOnline = (seenAt, now = Date.now()) => Boolean(seenAt) && now - new Date(seenAt).getTime() < ONLINE_MS

// Every admin's presence: online, last seen, away mode and approved time off
// that's on now or starts in the next 14 days (dates only, never the reason).
async function presence(viewerId) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.admin_permissions, u.admin_seen_at, u.admin_away_at, u.admin_away_note,
            l.starts_s, l.ends_s
       FROM users u
       LEFT JOIN LATERAL (
         SELECT to_char(starts_on, 'YYYY-MM-DD') AS starts_s, to_char(ends_on, 'YYYY-MM-DD') AS ends_s
           FROM admin_leave_requests
          WHERE admin_id = u.id AND status = 'approved'
            AND ends_on >= (now() AT TIME ZONE 'America/Chicago')::date
            AND starts_on <= (now() AT TIME ZONE 'America/Chicago')::date + 14
          ORDER BY starts_on LIMIT 1) l ON true
      WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')}
      ORDER BY u.name`,
    [viewerId],
  )
  const now = Date.now()
  return rows.map((r) => ({
    id: r.id,
    name: r.name || r.email,
    me: r.id === viewerId,
    role: adminRoleLabel({ isMain: isMainEmail(r.email), permissions: r.admin_permissions }),
    online: r.id === viewerId || isOnline(r.admin_seen_at, now),
    lastSeen: r.admin_seen_at,
    away: r.admin_away_at ? { since: r.admin_away_at, note: r.admin_away_note || '' } : null,
    timeOff: r.starts_s ? { startsOn: r.starts_s, endsOn: r.ends_s } : null,
  }))
}

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

export function cleanBody(body) {
  const text = String(body ?? '').replace(/\r\n/g, '\n').trim()
  if (!text || text.length > MAX_BODY) return null
  return text
}

export function canStillEdit(createdAt, now = Date.now()) {
  return now - new Date(createdAt).getTime() < EDIT_HOURS * 60 * 60 * 1000
}

export function cleanGroupName(name) {
  const text = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (!text || text.length > MAX_GROUP_NAME) return null
  return text
}

// The room a message belongs to, as the viewer ($1) sees it.
const ROOM_SQL = `CASE WHEN m.group_id IS NOT NULL THEN 'g:' || m.group_id
                       WHEN m.recipient_id IS NULL THEN 'team'
                       WHEN m.sender_id = $1 THEN m.recipient_id
                       ELSE m.sender_id END`
// Messages the viewer ($1) may see. A private chat between a real admin and a
// test admin is hidden from both, so it can't leave an unread badge behind.
const VISIBLE_SQL = `((m.group_id IS NULL AND (m.recipient_id IS NULL OR ((m.recipient_id = $1 OR m.sender_id = $1)
     AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id IN (m.sender_id, m.recipient_id) AND NOT ${sameSideSql('o', '$1')}))))
   OR (m.group_id IS NOT NULL AND EXISTS (SELECT 1 FROM admin_chat_group_members gm WHERE gm.group_id = m.group_id AND gm.user_id = $1)))`

// { kind: 'team' } | { kind: 'dm', peer } | { kind: 'self', peer: me } | { kind: 'group', groupId, createdBy }
// for a room the admin may use, else null.
export async function resolveRoom(room, me) {
  const r = String(room || '')
  if (r === 'team') return { kind: 'team', key: 'team' }
  if (!r || r.length > 80) return null
  if (r.startsWith('g:')) {
    const groupId = r.slice(2)
    const { rows } = await query(
      `SELECT g.id, g.created_by FROM admin_chat_groups g
         JOIN admin_chat_group_members gm ON gm.group_id = g.id AND gm.user_id = $2
        WHERE g.id = $1`,
      [groupId, me],
    )
    return rows[0] ? { kind: 'group', key: r, groupId, createdBy: rows[0].created_by } : null
  }
  // Notes to self (#1306): the room id is my own id; messages go from me to me.
  if (r === me) return { kind: 'self', key: me, peer: me }
  const { rows } = await query(`SELECT u.id FROM users u WHERE u.id = $1 AND u.role = 'admin' AND ${sameSideSql('u', '$2')}`, [r, me])
  return rows[0] ? { kind: 'dm', key: r, peer: r } : null
}

// WHERE for a room's messages; me is always $1.
function roomWhere(room, params) {
  // $1 is named so Postgres can type it even though the shared room ignores it.
  if (room.kind === 'team') return '$1::text IS NOT NULL AND m.recipient_id IS NULL AND m.group_id IS NULL'
  if (room.kind === 'group') {
    params.push(room.groupId)
    return `$1::text IS NOT NULL AND m.group_id = $${params.length}`
  }
  params.push(room.peer)
  const p = params.length
  return `m.group_id IS NULL AND ((m.sender_id = $1 AND m.recipient_id = $${p}) OR (m.sender_id = $${p} AND m.recipient_id = $1))`
}

// Read receipts: when each other person in the room last had it open (their
// admin_chat_reads row, keyed by the room as they see it — in a private chat
// that's my id). A message of mine is seen by whoever read at or after it.
async function roomReads(room, me) {
  let rows
  if (room.kind === 'self') return []
  if (room.kind === 'dm') {
    ({ rows } = await query(
      `SELECT u.id, u.name, u.email, r.last_read_at FROM users u
         LEFT JOIN admin_chat_reads r ON r.user_id = u.id AND r.room = $2
        WHERE u.id = $1`, [room.peer, me]))
  } else if (room.kind === 'group') {
    ({ rows } = await query(
      `SELECT u.id, u.name, u.email, r.last_read_at FROM admin_chat_group_members gm
         JOIN users u ON u.id = gm.user_id
         LEFT JOIN admin_chat_reads r ON r.user_id = u.id AND r.room = $2
        WHERE gm.group_id = $1 AND u.id <> $3 ORDER BY u.name`, [room.groupId, room.key, me]))
  } else {
    ({ rows } = await query(
      `SELECT u.id, u.name, u.email, r.last_read_at FROM users u
         LEFT JOIN admin_chat_reads r ON r.user_id = u.id AND r.room = 'team'
        WHERE u.role = 'admin' AND u.id <> $1 AND ${sameSideSql('u', '$1')} ORDER BY u.name`, [me]))
  }
  return rows.map((r) => ({ userId: r.id, name: r.name || r.email, readAt: r.last_read_at || null }))
}

// Typing indicator (#1302): kept in this server's memory only, never stored.
// The composer pings POST /typing every few seconds while there's text; a ping
// lasts TYPING_MS, a send or an emptied box ends it.
export const TYPING_MS = 6000
const typingNow = new Map() // room id (the same for everyone in it) → Map(userId → { name, until })
const nameCache = new Map()
/** One id per room that's the same for both people in a private chat. */
export const sharedRoomId = (room, me) => (room.kind === 'dm' ? `dm:${[me, room.peer].sort().join(':')}` : room.key)
export function setTyping(room, me, name, on) {
  const id = sharedRoomId(room, me)
  const people = typingNow.get(id) || new Map()
  if (on) people.set(me, { name, until: Date.now() + TYPING_MS })
  else people.delete(me)
  if (people.size) typingNow.set(id, people)
  else typingNow.delete(id)
}
/** Names of the others typing in this room right now. */
export function whoIsTyping(room, me, now = Date.now()) {
  const people = typingNow.get(sharedRoomId(room, me))
  if (!people) return []
  const names = []
  for (const [userId, t] of people) {
    if (t.until <= now) people.delete(userId)
    else if (userId !== me) names.push(t.name)
  }
  if (!people.size) typingNow.delete(sharedRoomId(room, me))
  return names
}
async function adminName(id) {
  if (nameCache.has(id)) return nameCache.get(id)
  const { rows } = await query('SELECT name, email FROM users WHERE id = $1', [id])
  const name = rows[0]?.name || rows[0]?.email || 'An admin'
  nameCache.set(id, name)
  return name
}

export const MAX_PINS = 10

// The pinned messages in a room (#1309), newest pin first, whatever page is loaded.
async function roomPins(room, me) {
  const params = [me]
  const where = roomWhere(room, params)
  const { rows } = await query(
    `SELECT m.id, m.body, m.image_type IS NOT NULL AS has_image, (SELECT name FROM users WHERE id = m.sender_id) AS sender_name,
            (SELECT name FROM users WHERE id = m.pinned_by) AS pinned_by_name
       FROM admin_chat_messages m
      WHERE ${where} AND m.pinned_at IS NOT NULL AND m.deleted_at IS NULL
      ORDER BY m.pinned_at DESC LIMIT ${MAX_PINS}`,
    params,
  )
  return rows.map((r) => ({ id: r.id, body: r.body.slice(0, 140), image: r.has_image, senderName: r.sender_name || 'A former admin', pinnedBy: r.pinned_by_name || 'An admin' }))
}

// What comes with every messages answer: receipts, typing and pins.
async function roomExtras(room, me) {
  const [reads, pins] = await Promise.all([roomReads(room, me), roomPins(room, me)])
  return { reads, typing: whoIsTyping(room, me), pins }
}

export const QUOTE_CHARS = 140

const shape = (row, me) => ({
  id: row.id,
  senderId: row.sender_id,
  senderName: row.sender_name || 'A former admin',
  mine: row.sender_id === me,
  body: row.deleted_at ? '' : row.body,
  deleted: Boolean(row.deleted_at),
  edited: Boolean(row.edited_at),
  canEdit: row.sender_id === me && !row.deleted_at && canStillEdit(row.created_at),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  // The message this one answers (#1241): who wrote it and its start, or
  // deleted. Gone entirely once pruned.
  replyTo: row.reply_to ? (row.reply ? {
    id: row.reply_to,
    senderName: row.reply.senderName || 'A former admin',
    body: row.reply.deleted ? '' : String(row.reply.body || ''),
    deleted: Boolean(row.reply.deleted),
  } : { id: row.reply_to, senderName: '', body: '', deleted: true }) : null,
  reactions: row.deleted_at ? [] : groupReactions(row.reactions, me),
  // A picture (#1310), read through GET /messages/:id/image.
  image: Boolean(row.has_image) && !row.deleted_at,
  // Pinned to the top of the chat (#1309).
  pinned: Boolean(row.pinned_at) && !row.deleted_at,
  pinnedBy: row.pinned_at && !row.deleted_at ? (row.pinned_by_name || 'An admin') : null,
})

// Emoji reactions (#1241): a short fixed set, one of each per admin.
export const REACTIONS = ['👍', '❤️', '😂', '🎉', '😮', '🙏', '✅', '👀']
/** [{ emoji, userId, name }] → [{ emoji, count, mine, names }] in REACTIONS order. Pure, for tests. */
export function groupReactions(list, me) {
  const by = new Map()
  for (const r of list || []) {
    if (!REACTIONS.includes(r.emoji)) continue
    const g = by.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false, names: [] }
    g.count += 1
    if (r.userId === me) g.mine = true
    g.names.push(r.name || 'A former admin')
    by.set(r.emoji, g)
  }
  return REACTIONS.filter((e) => by.has(e)).map((e) => by.get(e))
}

const SELECT_MSG = `m.id, m.sender_id, m.body, m.created_at, m.updated_at, m.edited_at, m.deleted_at, m.reply_to,
  m.image_type IS NOT NULL AS has_image, m.pinned_at, (SELECT name FROM users WHERE id = m.pinned_by) AS pinned_by_name,
  (SELECT name FROM users WHERE id = m.sender_id) AS sender_name,
  (SELECT json_build_object('senderName', (SELECT name FROM users WHERE id = q.sender_id), 'body', left(q.body, ${QUOTE_CHARS}), 'deleted', q.deleted_at IS NOT NULL)
     FROM admin_chat_messages q WHERE q.id = m.reply_to) AS reply,
  (SELECT COALESCE(json_agg(json_build_object('emoji', x.emoji, 'userId', x.user_id, 'name', (SELECT name FROM users WHERE id = x.user_id)) ORDER BY x.created_at), '[]'::json)
     FROM admin_chat_reactions x WHERE x.message_id = m.id) AS reactions`

async function markRead(me, key) {
  clearChatNotices(me, key)
  await query(
    `INSERT INTO admin_chat_reads (user_id, room, last_read_at) VALUES ($1, $2, now())
     ON CONFLICT (user_id, room) DO UPDATE SET last_read_at = now()`,
    [me, key],
  )
  // Opening the room also clears my @mentions in it (#1271).
  await query('UPDATE admin_chat_mentions SET seen_at = now() WHERE user_id = $1 AND room_key = $2 AND seen_at IS NULL', [me, key])
}

// Forget deleted text once Undo has run out (called on deletes and sends).
function forgetUndone() {
  query(`UPDATE admin_chat_messages SET deleted_body = NULL, deleted_batch = NULL
          WHERE deleted_body IS NOT NULL AND deleted_at < now() - interval '1 minute'`).catch(() => {})
}

// Notes to self (sender = recipient) are kept until their writer deletes them.
function prune() {
  if (Date.now() - lastPrune < 24 * 60 * 60 * 1000) return
  lastPrune = Date.now()
  query(`DELETE FROM admin_chat_messages
          WHERE (created_at < now() - make_interval(days => $1) AND recipient_id IS DISTINCT FROM sender_id)
             OR deleted_at < now() - interval '2 days'`, [KEEP_DAYS]).catch(() => {})
}

// GET /api/admin/chat/rooms — All admins, each group the admin is in, and a
// private chat per other admin, each with its unread count and last message.
// Also the admins (for making a group) and whether the viewer is the main admin.
router.get('/rooms', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  noteSeen(me)
  try {
    const [{ rows: admins }, { rows: groups }, { rows: unread }, { rows: last }, access, people] = await Promise.all([
      query(`SELECT u.id, u.name, u.email FROM users u WHERE u.role = 'admin' AND u.id <> $1 AND ${sameSideSql('u', '$1')} ORDER BY u.name`, [me]),
      query(
        `SELECT g.id, g.name, g.created_by,
                ARRAY(SELECT u.name FROM admin_chat_group_members x JOIN users u ON u.id = x.user_id
                       WHERE x.group_id = g.id ORDER BY u.name) AS members
           FROM admin_chat_groups g JOIN admin_chat_group_members gm ON gm.group_id = g.id AND gm.user_id = $1
          ORDER BY g.created_at`,
        [me],
      ),
      query(
        `SELECT ${ROOM_SQL} AS room, COUNT(*)::int AS n
           FROM admin_chat_messages m
           LEFT JOIN admin_chat_reads r ON r.user_id = $1 AND r.room = ${ROOM_SQL}
          WHERE ${VISIBLE_SQL} AND m.deleted_at IS NULL
            AND m.sender_id IS DISTINCT FROM $1
            AND m.created_at > COALESCE(r.last_read_at, 'epoch')
          GROUP BY 1`,
        [me],
      ),
      query(
        `SELECT DISTINCT ON (room) room, body, created_at, sender_id, has_image FROM (
           SELECT ${ROOM_SQL} AS room, m.body, m.created_at, m.sender_id, m.image_type IS NOT NULL AS has_image
             FROM admin_chat_messages m
            WHERE ${VISIBLE_SQL} AND m.deleted_at IS NULL
         ) x ORDER BY room, created_at DESC`,
        [me],
      ),
      adminAccess(me),
      presence(me),
    ])
    const presenceBy = Object.fromEntries(people.map((p) => [p.id, p]))
    const unreadBy = Object.fromEntries(unread.map((u) => [u.room, u.n]))
    const lastBy = Object.fromEntries(last.map((l) => [l.room, { body: (l.body || (l.has_image ? '📷 Picture' : '')).slice(0, 120), createdAt: l.created_at, mine: l.sender_id === me }]))
    const withCounts = (r) => ({ ...r, unread: unreadBy[r.id] || 0, last: lastBy[r.id] || null })
    const rooms = [
      withCounts({ id: 'team', kind: 'team', name: 'All admins', canDelete: false }),
      withCounts({ id: me, kind: 'self', name: 'Notes to self', canDelete: false }),
      ...groups.map((g) => withCounts({ id: `g:${g.id}`, kind: 'group', name: g.name, members: g.members.map((n) => n || 'Admin'), mine: g.created_by === me, canDelete: g.created_by === me })),
      ...admins.map((a) => withCounts({ id: a.id, kind: 'dm', name: a.name || a.email, email: a.email, canDelete: false, presence: presenceBy[a.id] || null })),
    ]
    return res.json({
      rooms,
      total: rooms.reduce((n, r) => n + r.unread, 0),
      admins: admins.map((a) => ({ id: a.id, name: a.name || a.email })),
      isMain: access.isMain,
      people,
    })
  } catch (error) {
    console.error('admin chat rooms failed:', error)
    return res.status(500).json({ error: 'Could not load the team chat.' })
  }
})

// GET /api/admin/chat/unread — just the total, for the tab's badge.
router.get('/unread', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  noteSeen(me)
  try {
    const { rows } = await query(
      `SELECT COUNT(*)::int AS n
         FROM admin_chat_messages m
         LEFT JOIN admin_chat_reads r ON r.user_id = $1 AND r.room = ${ROOM_SQL}
        WHERE ${VISIBLE_SQL} AND m.deleted_at IS NULL
          AND m.sender_id IS DISTINCT FROM $1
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
// or, with after (an updated_at), only rows sent, edited or deleted since.
router.get('/messages', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  noteSeen(req.auth.sub)
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.query.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    const params = [me]
    let where = roomWhere(room, params)
    const after = req.query.after ? new Date(String(req.query.after)) : null
    if (!after) clearChatNotices(me, room.key)
    // ?around=<message id> (#1308): the messages either side of that one, so a
    // search result older than the latest page can still be opened.
    let around = null
    if (!after && req.query.around) {
      const ap = [me, String(req.query.around).slice(0, 80)]
      const aw = roomWhere(room, ap)
      const { rows: [hit] } = await query(`SELECT m.created_at FROM admin_chat_messages m WHERE m.id = $2 AND m.deleted_at IS NULL AND ${aw}`, ap)
      around = hit?.created_at || null
    }
    if (around) {
      params.push(around)
      const t = `$${params.length}`
      const base = `${where} AND m.deleted_at IS NULL`
      const { rows } = await query(
        `SELECT * FROM (
           (SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE ${base} AND m.created_at <= ${t} ORDER BY m.created_at DESC LIMIT ${PAGE / 2})
           UNION ALL
           (SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE ${base} AND m.created_at > ${t} ORDER BY m.created_at ASC LIMIT ${PAGE / 2})
         ) x ORDER BY created_at ASC`,
        params,
      )
      const cp = [me]
      const { rows: cursor } = await query(`SELECT MAX(m.updated_at) AS at FROM admin_chat_messages m WHERE ${roomWhere(room, cp)}`, cp)
      return res.json({ room: room.key, messages: rows.map((r) => shape(r, me)), cursor: cursor[0]?.at || null, ...(await roomExtras(room, me)) })
    }
    if (after && !Number.isNaN(after.getTime())) {
      params.push(after.toISOString())
      where += ` AND m.updated_at > $${params.length}`
    } else {
      where += ' AND m.deleted_at IS NULL'
    }
    const { rows } = await query(
      `SELECT * FROM (
         SELECT ${SELECT_MSG} FROM admin_chat_messages m
          WHERE ${where}
          ORDER BY m.created_at DESC LIMIT ${PAGE}
       ) x ORDER BY created_at ASC`,
      params,
    )
    // Where the next poll starts: the newest change in the room.
    const cursorParams = [me]
    const cursorWhere = roomWhere(room, cursorParams)
    const { rows: cursor } = await query(
      `SELECT MAX(m.updated_at) AS at FROM admin_chat_messages m WHERE ${cursorWhere}`,
      cursorParams,
    )
    return res.json({ room: room.key, messages: rows.map((r) => shape(r, me)), cursor: cursor[0]?.at || null, ...(await roomExtras(room, me)) })
  } catch (error) {
    console.error('admin chat messages failed:', error)
    return res.status(500).json({ error: 'Could not load the messages.' })
  }
})

// GET /api/admin/chat/search?q= (#1308) — messages in every chat I can see
// (All admins, my groups, my private chats, Notes to self) whose text has q,
// newest first, with the room as I see it.
export const SEARCH_LIMIT = 30
/** Escape LIKE's wildcards so a search for "50%" means those characters. */
export const likePattern = (q) => `%${String(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`
router.get('/search', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  const q = String(req.query.q || '').trim().slice(0, 100)
  if (q.length < 2) return res.json({ results: [] })
  try {
    const { rows } = await query(
      `SELECT m.id, m.body, m.created_at, m.sender_id, ${ROOM_SQL} AS room,
              (SELECT name FROM users WHERE id = m.sender_id) AS sender_name,
              (SELECT name FROM admin_chat_groups WHERE id = m.group_id) AS group_name,
              (SELECT COALESCE(name, email) FROM users WHERE id = (CASE WHEN m.sender_id = $1 THEN m.recipient_id ELSE m.sender_id END)) AS peer_name
         FROM admin_chat_messages m
        WHERE ${VISIBLE_SQL} AND m.deleted_at IS NULL AND m.body ILIKE $2
        ORDER BY m.created_at DESC LIMIT ${SEARCH_LIMIT}`,
      [me, likePattern(q)],
    )
    return res.json({
      results: rows.map((r) => ({
        id: r.id,
        room: r.room,
        roomName: r.room === 'team' ? 'All admins' : r.room === me ? 'Notes to self' : String(r.room).startsWith('g:') ? (r.group_name || 'Group') : (r.peer_name || 'Private chat'),
        senderName: r.sender_id === me ? 'You' : (r.sender_name || 'A former admin'),
        body: r.body.slice(0, 300),
        createdAt: r.created_at,
      })),
    })
  } catch (error) {
    console.error('admin chat search failed:', error)
    return res.status(500).json({ error: 'Could not search the chat.' })
  }
})

// POST /api/admin/chat/messages { room, body }
router.post('/messages', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.body?.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    const image = req.body?.image ? parseImage(req.body.image) : null
    if (req.body?.image && !image) return res.status(400).json({ error: 'That picture can’t be sent. Use a JPEG, PNG or WebP under 700 KB.' })
    const body = image && !String(req.body?.body ?? '').trim() ? '' : cleanBody(req.body?.body)
    if (body === null) return res.status(400).json({ error: `Write a message of up to ${MAX_BODY} characters.` })
    // A reply (#1241) must answer a message still in this same chat.
    let replyTo = null
    if (req.body?.replyTo) {
      const params = [me, String(req.body.replyTo).slice(0, 80)]
      const where = roomWhere(room, params)
      const { rows: [orig] } = await query(`SELECT m.id FROM admin_chat_messages m WHERE m.id = $2 AND m.deleted_at IS NULL AND ${where}`, params)
      if (!orig) return res.status(400).json({ error: 'That message isn’t in this chat any more, so you can’t reply to it.' })
      replyTo = orig.id
    }
    const id = uid('chat')
    await query(
      'INSERT INTO admin_chat_messages (id, sender_id, recipient_id, group_id, body, reply_to, image_data, image_type) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [id, me, room.kind === 'dm' || room.kind === 'self' ? room.peer : null, room.kind === 'group' ? room.groupId : null, body, replyTo, image?.buf || null, image?.type || null],
    )
    const { rows } = await query(`SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE m.id = $1`, [id])
    // Sending counts as reading everything up to now in that room.
    await markRead(me, room.key)
    if (room.kind !== 'self') notifyMentions(room, me, id, body).then((mentioned) => notifyChat(room, me, body || '📷 Picture', mentioned))
    prune()
    setTyping(room, me, '', false)
    return res.status(201).json({ message: shape(rows[0], me) })
  } catch (error) {
    console.error('admin chat send failed:', error)
    return res.status(500).json({ error: 'Could not send the message.' })
  }
})

// GET /api/admin/chat/messages/:id/image (#1310) — a picture in a chat I can
// see, sent as itself to a signed-in fetch, never a public URL.
router.get('/messages/:id/image', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const { rows } = await query(
      `SELECT m.image_data, m.image_type FROM admin_chat_messages m
        WHERE m.id = $2 AND m.image_type IS NOT NULL AND m.deleted_at IS NULL AND ${VISIBLE_SQL}`,
      [me, String(req.params.id).slice(0, 80)],
    )
    if (!rows[0]) return res.status(404).json({ error: 'Picture not found.' })
    res.set({ 'Content-Type': rows[0].image_type, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' })
    return res.send(rows[0].image_data)
  } catch (error) {
    console.error('admin chat image failed:', error)
    return res.status(500).json({ error: 'Could not load the picture.' })
  }
})

// POST /api/admin/chat/messages/:id/pin { pinned } (#1309) — anyone in the chat
// pins or unpins a message; at most MAX_PINS per chat.
router.post('/messages/:id/pin', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  const pinned = req.body?.pinned !== false
  try {
    const { rows: [msg] } = await query(
      `SELECT m.id, m.pinned_at, ${ROOM_SQL} AS room FROM admin_chat_messages m
        WHERE m.id = $2 AND m.deleted_at IS NULL AND ${VISIBLE_SQL}`,
      [me, String(req.params.id).slice(0, 80)],
    )
    if (!msg) return res.status(404).json({ error: 'That message is gone.' })
    const room = await resolveRoom(msg.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    if (pinned && !msg.pinned_at) {
      const params = [me]
      const where = roomWhere(room, params)
      const { rows: [{ n }] } = await query(`SELECT COUNT(*)::int AS n FROM admin_chat_messages m WHERE ${where} AND m.pinned_at IS NOT NULL AND m.deleted_at IS NULL`, params)
      if (n >= MAX_PINS) return res.status(409).json({ error: `A chat can have up to ${MAX_PINS} pinned messages. Unpin one first.` })
    }
    await query(
      `UPDATE admin_chat_messages SET pinned_at = ${pinned ? 'COALESCE(pinned_at, now())' : 'NULL'}, pinned_by = ${pinned ? 'COALESCE(pinned_by, $2)' : 'NULL'}, updated_at = now() WHERE id = $1${pinned ? '' : ' AND $2::text IS NOT NULL'}`,
      [msg.id, me],
    )
    const { rows } = await query(`SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE m.id = $1`, [msg.id])
    return res.json({ message: shape(rows[0], me), pins: await roomPins(room, me) })
  } catch (error) {
    console.error('admin chat pin failed:', error)
    return res.status(500).json({ error: 'Could not pin the message.' })
  }
})

// PATCH /api/admin/chat/messages/:id { body } — edit your own message, within
// EDIT_HOURS of sending it (checked in the UPDATE itself).
router.patch('/messages/:id', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const body = cleanBody(req.body?.body)
    if (!body) return res.status(400).json({ error: `Write a message of up to ${MAX_BODY} characters.` })
    const { rows: done } = await query(
      `UPDATE admin_chat_messages SET body = $3, edited_at = now(), updated_at = now()
        WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL
          AND created_at > now() - make_interval(hours => $4)
        RETURNING id`,
      [String(req.params.id), me, body, EDIT_HOURS],
    )
    const rows = done[0] ? (await query(`SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE m.id = $1`, [done[0].id])).rows : []
    if (!rows[0]) {
      const { rows: old } = await query('SELECT 1 FROM admin_chat_messages WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL', [String(req.params.id), me])
      if (old[0]) return res.status(403).json({ error: `Messages can only be edited for ${EDIT_HOURS} hours after you send them.` })
      return res.status(404).json({ error: 'That message is gone or isn\'t yours.' })
    }
    // An edit that adds an @mention tells the newly named admin (#1271).
    const { rows: [where] } = await query('SELECT recipient_id, group_id FROM admin_chat_messages WHERE id = $1', [done[0].id])
    const room = where.group_id ? await resolveRoom(`g:${where.group_id}`, me) : where.recipient_id ? { kind: 'dm', peer: where.recipient_id, key: where.recipient_id } : { kind: 'team', key: 'team' }
    if (room) notifyMentions(room, me, done[0].id, body)
    return res.json({ message: shape(rows[0], me) })
  } catch (error) {
    console.error('admin chat edit failed:', error)
    return res.status(500).json({ error: 'Could not edit the message.' })
  }
})

// POST /api/admin/chat/messages/:id/reactions { emoji } — adds this admin's
// reaction, or takes it off if it was there (#1241). Only on a message they
// can see. Bumps updated_at so everyone's open chat picks it up.
router.post('/messages/:id/reactions', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  const emoji = String(req.body?.emoji || '')
  if (!REACTIONS.includes(emoji)) return res.status(400).json({ error: 'Pick one of the reactions.' })
  try {
    const id = String(req.params.id)
    const { rows: [m] } = await query(`SELECT m.id FROM admin_chat_messages m WHERE m.id = $2 AND m.deleted_at IS NULL AND ${VISIBLE_SQL}`, [me, id])
    if (!m) return res.status(404).json({ error: 'That message is gone.' })
    const { rowCount } = await query('DELETE FROM admin_chat_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3', [id, me, emoji])
    if (!rowCount) await query('INSERT INTO admin_chat_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, me, emoji])
    await query('UPDATE admin_chat_messages SET updated_at = now() WHERE id = $1', [id])
    const { rows } = await query(`SELECT ${SELECT_MSG} FROM admin_chat_messages m WHERE m.id = $1`, [id])
    return res.json({ message: shape(rows[0], me) })
  } catch (error) {
    console.error('admin chat reaction failed:', error)
    return res.status(500).json({ error: 'Could not add the reaction.' })
  }
})

// DELETE /api/admin/chat/messages/:id — only your own message.
router.delete('/messages/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    forgetUndone()
    const { rowCount } = await query(
      `UPDATE admin_chat_messages SET deleted_body = body, body = '', deleted_at = now(), updated_at = now()
        WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL`,
      [String(req.params.id), req.auth.sub],
    )
    if (!rowCount) return res.status(404).json({ error: 'That message is gone or isn\'t yours.' })
    return res.json({ undoSeconds: UNDO_SECONDS })
  } catch (error) {
    console.error('admin chat delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the message.' })
  }
})

// POST /api/admin/chat/messages/:id/restore — Undo a delete, within
// UNDO_SECONDS (plus a few for a slow connection), by whoever deleted it.
router.post('/messages/:id/restore', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const { rowCount } = await query(
      `UPDATE admin_chat_messages SET body = deleted_body, deleted_body = NULL, deleted_at = NULL, updated_at = now()
        WHERE id = $1 AND sender_id = $2 AND deleted_at IS NOT NULL AND deleted_body IS NOT NULL
          AND deleted_batch IS NULL AND deleted_at > now() - make_interval(secs => $3)`,
      [String(req.params.id), req.auth.sub, UNDO_SECONDS + 5],
    )
    if (!rowCount) return res.status(409).json({ error: 'It’s too late to undo that.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('admin chat restore failed:', error)
    return res.status(500).json({ error: 'Could not undo it.' })
  }
})

// POST /api/admin/chat/typing { room, typing } — I'm typing (or stopped) in a room.
router.post('/typing', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.body?.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    setTyping(room, me, await adminName(me), req.body?.typing !== false)
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat typing failed:', error)
    return res.status(500).json({ error: 'Could not update the chat.' })
  }
})

// POST /api/admin/chat/read { room } — mark a room read up to now.
router.post('/read', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.body?.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    await markRead(me, room.key)
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat read failed:', error)
    return res.status(500).json({ error: 'Could not update the chat.' })
  }
})

// DELETE /api/admin/chat/rooms/:room — delete a group, by whoever made it
// (its messages go with it). Private chats and All admins can't be deleted
// (#1304): the team keeps its chat history. A sender can still delete one
// message of their own.
router.delete('/rooms/:room', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(req.params.room, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    if (room.kind !== 'group') return res.status(403).json({ error: 'Chats can’t be deleted. You can delete a message you sent.' })
    if (room.createdBy !== me) return res.status(403).json({ error: 'Only the admin who made this group can delete it. You can leave it instead.' })
    await query('DELETE FROM admin_chat_groups WHERE id = $1', [room.groupId])
    await query('DELETE FROM admin_chat_reads WHERE room = $1', [room.key])
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat room delete failed:', error)
    return res.status(500).json({ error: 'Could not delete the group.' })
  }
})

// POST /api/admin/chat/groups { name, members: [userId] } — make a group with
// you and the chosen admins.
router.post('/groups', sendLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const name = cleanGroupName(req.body?.name)
    if (!name) return res.status(400).json({ error: `Give the group a name of up to ${MAX_GROUP_NAME} characters.` })
    const wanted = [...new Set((Array.isArray(req.body?.members) ? req.body.members : []).map(String))].filter((id) => id !== me).slice(0, 20)
    const { rows: found } = wanted.length
      ? await query(`SELECT u.id FROM users u WHERE u.role = 'admin' AND u.id = ANY($1::text[]) AND ${sameSideSql('u', '$2')}`, [wanted, me])
      : { rows: [] }
    if (!found.length) return res.status(400).json({ error: 'Pick at least one other admin for the group.' })
    const { rows: mine } = await query('SELECT COUNT(*)::int AS n FROM admin_chat_groups WHERE created_by = $1', [me])
    if (mine[0].n >= MAX_GROUPS_PER_ADMIN) return res.status(400).json({ error: `You can make up to ${MAX_GROUPS_PER_ADMIN} groups. Delete one first.` })
    const id = uid('grp')
    await query('INSERT INTO admin_chat_groups (id, name, created_by) VALUES ($1, $2, $3)', [id, name, me])
    await query(
      'INSERT INTO admin_chat_group_members (group_id, user_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING',
      [id, [me, ...found.map((f) => f.id)]],
    )
    return res.status(201).json({ room: `g:${id}` })
  } catch (error) {
    console.error('admin chat group create failed:', error)
    return res.status(500).json({ error: 'Could not make the group.' })
  }
})

// POST /api/admin/chat/groups/:id/leave — leave a group someone else made.
router.post('/groups/:id/leave', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    const room = await resolveRoom(`g:${req.params.id}`, me)
    if (!room) return res.status(404).json({ error: 'That chat is gone.', gone: true })
    if (room.createdBy === me) return res.status(400).json({ error: 'You made this group, so delete it instead.' })
    await query('DELETE FROM admin_chat_group_members WHERE group_id = $1 AND user_id = $2', [room.groupId, me])
    await query('DELETE FROM admin_chat_reads WHERE user_id = $1 AND room = $2', [me, room.key])
    return res.status(204).end()
  } catch (error) {
    console.error('admin chat group leave failed:', error)
    return res.status(500).json({ error: 'Could not leave the group.' })
  }
})

export default router
