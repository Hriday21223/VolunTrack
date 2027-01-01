// Our own video calls (#1919), on LiveKit: the video goes from each browser
// through LiveKit's servers, never ours, and isn't recorded. A room is a link
// with a random code. 'team' rooms are for signed-in admins only; 'guest'
// rooms (booked calls) are for anyone with the link, but only while one of our
// admins is in the call, and only once that admin lets them in. Off until LIVEKIT_URL, LIVEKIT_API_KEY and
// LIVEKIT_API_SECRET are set. Pure parts are tested in tests/videoCalls.test.js.
import { createHash, randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { query } from './db.js'
import { uid } from './ids.js'

export const ROOM_DAYS = 180 // calls can be booked well ahead
export const HOST_FRESH_SECONDS = 60 // the host's page says "still here" every 20
const MAX_NAME = 60

export const videoOn = () => Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET)
const site = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
export const callLink = (code) => `${site()}/call/${code}`

const sign = (claims, minutes, subject) => jwt.sign(claims, process.env.LIVEKIT_API_SECRET, {
  algorithm: 'HS256', issuer: process.env.LIVEKIT_API_KEY, expiresIn: `${minutes}m`, ...(subject ? { subject } : {}),
})

/** What someone typed as their name, or null. Pure. */
export function readCallName(v) {
  const name = String(v ?? '').replace(/[\p{C}\s]+/gu, ' ').trim()
  return name && name.length <= MAX_NAME ? name : null
}

/**
 * The pass LiveKit asks for, good for joining one room in the next 10 minutes
 * (2 for a guest, so one who was removed can't come back on it for long).
 * Our admins' identities start with "team-", which is how the page marks them,
 * so a guest can't pass as one by typing a name.
 */
export function joinToken({ roomId, name, adminId = null, guestId = null }) {
  const identity = adminId ? `team-${adminId}` : `guest-${guestId || randomBytes(9).toString('base64url')}`
  return sign({ name, video: { room: roomId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true } }, adminId ? 10 : 2, identity)
}

/** Makes a room. Pass the transaction's `q` inside one. → its link */
export async function makeRoom({ kind, adminId, q = query }) {
  const code = randomBytes(16).toString('base64url')
  await q(`INSERT INTO video_rooms (id, code, kind, created_by, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(days => $5))`,
    [uid('vid'), code, kind, adminId, ROOM_DAYS])
  return callLink(code)
}
/** The code in one of our own call links, or null for any other link. Pure. */
export const roomCodeIn = (link) => {
  const start = callLink('')
  return String(link || '').startsWith(start) ? String(link).slice(start.length) || null : null
}
/**
 * The link for a newly booked call. The admin's own link, if they set one: when
 * it's one of our rooms, that room is kept going for the call. With no link, or
 * a room that's gone or for the team only, the call gets a room of its own.
 */
export async function linkForCall({ link, adminId, q = query }) {
  if (!videoOn()) return link || null
  const code = roomCodeIn(link)
  if (link && !code) return link
  if (code) {
    const { rowCount } = await q(`UPDATE video_rooms SET expires_at = now() + make_interval(days => $2) WHERE code = $1 AND kind = 'guest' AND expires_at > now()`, [code, ROOM_DAYS])
    if (rowCount) return link
  }
  return makeRoom({ kind: 'guest', adminId, q })
}
export const pruneRooms = () => Promise.all([
  query('DELETE FROM video_rooms WHERE expires_at < now()'),
  query(`DELETE FROM video_knocks WHERE seen_at < now() - interval '1 day'`),
])

export async function findRoom(code) {
  const { rows: [r] } = await query(
    `SELECT id, kind, host_seen_at > now() - make_interval(secs => $2) AS host_here FROM video_rooms WHERE code = $1 AND expires_at > now()`,
    [String(code), HOST_FRESH_SECONDS])
  return r ? { id: r.id, kind: r.kind, hostHere: Boolean(r.host_here) } : null
}

/**
 * When the call in this room is, for the countdown: { startsAt } or null. Only
 * when one meeting uses the link; in a room shared by several bookings we can't
 * tell which one the person opening it is here for.
 */
export async function roomTime(code) {
  const { rows } = await query('SELECT starts_at FROM admin_meetings WHERE link = $1 AND ends_at > now() ORDER BY starts_at LIMIT 2', [callLink(code)])
  return rows.length === 1 ? { startsAt: rows[0].starts_at } : null
}

// ── The door: guests ask, the host answers ───────────────────────────────
export const MAX_WAITING = 30
const WAITING_SECONDS = 75 // a guest's page asks every 4 s, once a minute in a hidden tab
const hash = (secret) => createHash('sha256').update(String(secret)).digest('hex')

/**
 * A guest asking to come in. `secret` is what their page got the first time.
 * → { guestId, name, state: 'waiting' | 'in' | 'refused', secret } or null
 * when too many are waiting. Their name is fixed once they've been let in.
 */
export async function knock({ roomId, secret, name }) {
  if (secret) {
    const { rows: [k] } = await query(
      `UPDATE video_knocks SET seen_at = now(), name = CASE WHEN state = 'waiting' THEN $3 ELSE name END
        WHERE room_id = $1 AND secret_hash = $2 AND created_at > now() - interval '12 hours' RETURNING guest_id, name, state`,
      [roomId, hash(secret), name])
    if (k) return { guestId: k.guest_id, name: k.name, state: k.state, secret }
  }
  const fresh = randomBytes(18).toString('base64url')
  const { rows: [k] } = await query(
    `INSERT INTO video_knocks (guest_id, room_id, secret_hash, name)
     SELECT $1, $2, $3, $4 WHERE (SELECT count(*) FROM video_knocks WHERE room_id = $2 AND state = 'waiting' AND seen_at > now() - make_interval(secs => $5)) < $6
     RETURNING guest_id`,
    [randomBytes(9).toString('base64url'), roomId, hash(fresh), name, WAITING_SECONDS, MAX_WAITING])
  return k ? { guestId: k.guest_id, name, state: 'waiting', secret: fresh } : null
}

/** Who's waiting now, first come first. */
export async function atTheDoor(roomId) {
  const { rows } = await query(
    `SELECT guest_id AS id, name FROM video_knocks WHERE room_id = $1 AND state = 'waiting' AND seen_at > now() - make_interval(secs => $2) ORDER BY created_at`,
    [roomId, WAITING_SECONDS])
  return rows
}
export async function answerDoor({ roomId, guestId, letIn }) {
  const { rowCount } = await query(`UPDATE video_knocks SET state = $3 WHERE room_id = $1 AND guest_id = $2 AND state = 'waiting'`, [roomId, String(guestId), letIn ? 'in' : 'refused'])
  return rowCount > 0
}

// Asks LiveKit to do something in a room. Someone or something already gone is fine.
async function roomService(method, body, grant) {
  const base = process.env.LIVEKIT_URL.replace(/^ws/, 'http').replace(/\/$/, '')
  const r = await fetch(`${base}/twirp/livekit.RoomService/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sign({ video: grant }, 2)}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok && r.status !== 404) throw new Error(`LiveKit answered ${r.status}`)
}

/** Turns someone's microphone off. They can turn it on again themselves. */
export const muteSomeone = ({ roomId, identity, trackSid }) =>
  roomService('MutePublishedTrack', { room: roomId, identity, track_sid: trackSid, muted: true }, { roomAdmin: true, room: roomId })

/** Takes a guest out of the call. Their page can't come back in by itself. */
export async function removeGuest({ roomId, identity }) {
  await query(`UPDATE video_knocks SET state = 'refused' WHERE room_id = $1 AND guest_id = $2`, [roomId, identity.replace(/^guest-/, '')])
  await roomService('RemoveParticipant', { room: roomId, identity }, { roomAdmin: true, room: roomId })
}

/** Ends the call for everyone. Whoever was let in has to ask again next time. */
export async function endRoom(roomId) {
  await query('UPDATE video_rooms SET host_seen_at = NULL WHERE id = $1', [roomId])
  await query('DELETE FROM video_knocks WHERE room_id = $1', [roomId])
  await roomService('DeleteRoom', { room: roomId }, { roomCreate: true })
}
