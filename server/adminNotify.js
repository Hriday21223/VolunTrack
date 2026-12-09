// Bell notifications (and push, when on) for the admin team (#1275): someone
// wrote to you in Team chat, asked for your OK, handed you a conversation, is
// waiting in the help desk, asked for time off or added you to a meeting.
// The bell then buzzes on every open device (src/lib/buzz.js).
//
// Fire-and-forget like notify(): never awaited from a request, never throws.
import { query } from './db.js'
import { notify } from './notifications.js'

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

export async function notifyChat(room, senderId, body) {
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
    readers = readers.filter((id) => id && id !== senderId)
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
