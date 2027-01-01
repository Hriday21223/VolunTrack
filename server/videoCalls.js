// Our own video calls (#1919), on LiveKit: the video goes from each browser
// through LiveKit's servers, never ours, and isn't recorded. A room is a link
// with a random code. 'team' rooms are for signed-in admins only; 'guest'
// rooms (booked calls) let in anyone with the link, but only while one of our
// admins is in the call. Off until LIVEKIT_URL, LIVEKIT_API_KEY and
// LIVEKIT_API_SECRET are set. Pure parts are tested in tests/videoCalls.test.js.
import { randomBytes } from 'node:crypto'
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
 * The pass LiveKit asks for, good for joining one room in the next 10 minutes.
 * Our admins' identities start with "team-", which is how the page marks them,
 * so a guest can't pass as one by typing a name.
 */
export function joinToken({ roomId, name, adminId = null }) {
  const identity = adminId ? `team-${adminId}` : `guest-${randomBytes(9).toString('base64url')}`
  return sign({ name, video: { room: roomId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false } }, 10, identity)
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
export const pruneRooms = () => query('DELETE FROM video_rooms WHERE expires_at < now()')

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

/** Ends the call for everyone. A room LiveKit already closed is fine. */
export async function endRoom(roomId) {
  await query('UPDATE video_rooms SET host_seen_at = NULL WHERE id = $1', [roomId])
  const base = process.env.LIVEKIT_URL.replace(/^ws/, 'http').replace(/\/$/, '')
  const r = await fetch(`${base}/twirp/livekit.RoomService/DeleteRoom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sign({ video: { roomCreate: true } }, 2)}` },
    body: JSON.stringify({ room: roomId }),
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok && r.status !== 404) throw new Error(`LiveKit answered ${r.status}`)
}
