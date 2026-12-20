// Bell notifications (and push, when on) for the admin team (#1275): someone
// wrote to you in Team chat, asked for your OK, handed you a conversation, is
// waiting in the help desk, asked for time off or added you to a meeting.
// The bell then buzzes on every open device (src/lib/buzz.js).
//
// Fire-and-forget like notify(): never awaited from a request, never throws.
import { query } from './db.js'
import { notify } from './notifications.js'
import { findMentions } from './adminRoster.js'

const mainEmail = () => String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()

export async function mainAdminId() {
  const email = mainEmail()
  if (!email) return null
  const { rows: [u] } = await query(`SELECT id FROM users WHERE role = 'admin' AND lower(email) = $1`, [email])
  return u?.id || null
}

/** One notice to each admin in ids (not admins any more are skipped). */
export async function notifyAdmins(ids, n) {
  try {
    const list = [...new Set((ids || []).filter(Boolean).map(String))]
    if (!list.length) return
    const { rows } = await query(`SELECT id FROM users WHERE role = 'admin' AND id = ANY($1::text[])`, [list])
    await Promise.all(rows.map((r) => notify(r.id, n)))
  } catch (error) {
    console.error('admin notification failed:', error.message)
  }
}

/**
 * One notice to every admin who can use `area` (adminPermissions.js AREAS)
 * and isn't away (#1708): a new Inbox message, a new report.
 */
export async function notifyAdminsWithArea(area, n) {
  try {
    const { adminAccess } = await import('./adminPermissions.js')
    const { rows } = await query(`SELECT id FROM users WHERE role = 'admin' AND admin_away_at IS NULL`)
    const ids = []
    for (const r of rows) {
      const a = await adminAccess(r.id)
      if (a.isMain || a.permissions.includes(area)) ids.push(r.id)
    }
    await notifyAdmins(ids, n)
  } catch (error) {
    console.error('admin notification failed:', error.message)
  }
}

export async function notifyMainAdmin(n, exceptId = null) {
  try {
    const id = await mainAdminId()
    if (id && id !== exceptId) await notifyAdmins([id], n)
  } catch (error) {
    console.error('main admin notification failed:', error.message)
  }
}

// Team chat: each person who can read the room except the sender. The link
// opens the room as the reader sees it (a private chat's room is the other
// person's id). A burst of messages in one room makes one notice every
// CHAT_QUIET_MS while the last one is still unread, so a busy chat doesn't
// buzz on every line.
const CHAT_QUIET_MS = 2 * 60 * 1000
export const chatLink = (roomKey) => `/admin/chat?room=${encodeURIComponent(roomKey)}`

export async function notifyChat(room, senderId, body, skip = []) {
  try {
    const { rows: [s] } = await query('SELECT name FROM users WHERE id = $1', [senderId])
    const who = s?.name || 'An admin'
    let readers = []
    let roomFor = () => room.key
    let title = `${who} in All admins`
    if (room.kind === 'dm') {
      readers = [room.peer]
      roomFor = () => senderId
      title = `${who} sent you a message`
    } else if (room.kind === 'group') {
      const { rows } = await query(
        `SELECT gm.user_id, g.name FROM admin_chat_group_members gm JOIN admin_chat_groups g ON g.id = gm.group_id WHERE gm.group_id = $1`,
        [room.groupId],
      )
      readers = rows.map((r) => r.user_id)
      title = `${who} in ${rows[0]?.name || 'your group'}`
    } else {
      const { rows } = await query(`SELECT id FROM users WHERE role = 'admin'`)
      readers = rows.map((r) => r.id)
    }
    readers = readers.filter((id) => id && id !== senderId && !skip.includes(id))
    if (!readers.length) return
    const links = readers.map((id) => chatLink(roomFor(id)))
    const { rows: recent } = await query(
      `SELECT user_id, link FROM notifications
        WHERE kind = 'admin_chat' AND read_at IS NULL AND user_id = ANY($1::text[])
          AND created_at > now() - make_interval(secs => $2)`,
      [readers, CHAT_QUIET_MS / 1000],
    )
    const quiet = new Set(recent.map((r) => `${r.user_id} ${r.link}`))
    await Promise.all(readers.map((id, i) => (
      quiet.has(`${id} ${links[i]}`) ? null : notify(id, { kind: 'admin_chat', title, body: String(body).slice(0, 200), link: links[i] })
    )))
  } catch (error) {
    console.error('chat notification failed:', error.message)
  }
}

/** Opening a room in Team chat clears its chat notices. */
export function clearChatNotices(userId, roomKey) {
  query(
    `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND kind = 'admin_chat' AND link = $2 AND read_at IS NULL`,
    [userId, chatLink(roomKey)],
  ).catch(() => {})
}

/**
 * @mentions (#1271): every admin in the room named in the message gets an
 * `admin_mention` notice (not throttled, unlike chat notices) and a row in
 * admin_chat_mentions for My work. Already-noted ones (an edit) are skipped.
 * Returns the ids newly mentioned, so the chat notice can leave them out.
 */
export async function notifyMentions(room, senderId, messageId, body) {
  try {
    let members
    if (room.kind === 'dm') members = [room.peer]
    else if (room.kind === 'group') members = (await query('SELECT user_id FROM admin_chat_group_members WHERE group_id = $1', [room.groupId])).rows.map((r) => r.user_id)
    else members = null
    const { rows: people } = await query(
      `SELECT id, name FROM users WHERE role = 'admin' AND ($1::text[] IS NULL OR id = ANY($1::text[]) OR id = $2)`,
      [members, senderId],
    )
    const ids = findMentions(body, people, senderId)
    if (!ids.length) return []
    const who = people.find((p) => p.id === senderId)?.name || 'An admin'
    let where = 'All admins'
    if (room.kind === 'dm') where = 'a private chat'
    else if (room.kind === 'group') where = (await query('SELECT name FROM admin_chat_groups WHERE id = $1', [room.groupId])).rows[0]?.name || 'your group'
    const fresh = []
    for (const id of ids) {
      const key = room.kind === 'dm' ? senderId : room.key
      const { rows } = await query(
        `INSERT INTO admin_chat_mentions (message_id, user_id, room_key) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`,
        [messageId, id, key],
      )
      if (!rows[0]) continue
      fresh.push(id)
      await notify(id, { kind: 'admin_mention', title: `${who} mentioned you in ${where}`, body: String(body).slice(0, 200), link: chatLink(key) })
    }
    return fresh
  } catch (error) {
    console.error('mention notification failed:', error.message)
    return []
  }
}
