import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey } from '../rateKey.js'
import { IDLE_MINUTES } from '../adminPay.js'
import { videoOn, makeRoom, findRoom, roomTime, joinToken, knock, atTheDoor, answerDoor, muteSomeone, removeGuest, endRoom, readCallName, pruneRooms } from '../videoCalls.js'

// Video calls at /api/video (#1919, server/videoCalls.js). The page is
// /call/<code> (VideoCall.jsx).
const router = express.Router()
const limit = (windowMs, max) => rateLimit({ keyGenerator: perPersonKey, windowMs, max, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
// Someone waiting for the host asks again every few seconds.
const callLimiter = limit(15 * 60 * 1000, 2000)
const makeLimiter = limit(60 * 60 * 1000, 60)
const ready = (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  return videoOn() ? next() : res.status(503).json({ error: 'Video calls aren’t set up yet.', off: true })
}
const fail = (res, what, error) => {
  console.error(`video call ${what} failed:`, error.message)
  return res.status(500).json({ error: 'Could not do that. Please try again.' })
}
// The signed-in admin, read fresh, or null.
async function adminOf(req) {
  if (req.auth?.role !== 'admin') return null
  const { rows: [u] } = await query(`SELECT id, COALESCE(name, 'VolunTrack') AS name FROM users WHERE id = $1 AND role = 'admin' AND paused_at IS NULL`, [req.auth.sub])
  return u || null
}
async function roomFor(req, res) {
  const room = await findRoom(req.params.code)
  if (!room) res.status(404).json({ error: 'This call link doesn’t work any more.' })
  return room
}

// GET /api/video — is it on? (the admin panel's buttons)
router.get('/', callLimiter, requireAuth('admin'), (_req, res) => res.json({ on: videoOn() }))

// POST /api/video/rooms { kind: 'team' | 'guest' } → { link }
router.post('/rooms', makeLimiter, ready, requireAuth('admin'), async (req, res) => {
  const kind = req.body?.kind
  if (kind !== 'team' && kind !== 'guest') return res.status(400).json({ error: 'Pick who the call is for.' })
  try {
    pruneRooms().catch(() => {})
    return res.status(201).json({ link: await makeRoom({ kind, adminId: req.auth.sub }) })
  } catch (error) { return fail(res, 'make', error) }
})

// GET /api/video/:code → { kind, me: { name, team }, hostHere, startsAt, now }
// (startsAt: when the booked call is, or null; now: our clock, for the countdown)
router.get('/:code', callLimiter, ready, async (req, res) => {
  try {
    const room = await roomFor(req, res)
    if (!room) return undefined
    const admin = await adminOf(req)
    if (room.kind === 'team' && !admin) return res.status(403).json({ error: 'Only our team can join this call. Sign in first.', signIn: true })
    const time = await roomTime(req.params.code)
    return res.json({ kind: room.kind, me: { name: admin?.name || '', team: Boolean(admin) }, hostHere: room.hostHere, startsAt: time?.startsAt || null, now: new Date() })
  } catch (error) { return fail(res, 'open', error) }
})

// POST /api/video/:code/join { name, knock? } → { url, token }, or for a guest
// { waiting: true, hostHere, knock } until one of our admins is in the call and
// lets them in, or { refused: true }. Send `knock` back when asking again.
router.post('/:code/join', callLimiter, ready, async (req, res) => {
  try {
    const room = await roomFor(req, res)
    if (!room) return undefined
    const admin = await adminOf(req)
    if (room.kind === 'team' && !admin) return res.status(403).json({ error: 'Only our team can join this call. Sign in first.', signIn: true })
    const name = admin ? admin.name.slice(0, 60) : readCallName(req.body?.name)
    if (!name) return res.status(400).json({ error: 'Enter your name.' })
    if (!admin) {
      const k = await knock({ roomId: room.id, secret: req.body?.knock, name })
      if (!k) return res.status(429).json({ error: 'Too many people are waiting. Try again in a minute.' })
      if (k.state === 'refused') return res.json({ refused: true })
      if (k.state !== 'in' || !room.hostHere) return res.json({ waiting: true, hostHere: room.hostHere, knock: k.secret })
      return res.json({ url: process.env.LIVEKIT_URL, token: joinToken({ roomId: room.id, name: k.name, guestId: k.guestId }), knock: k.secret })
    }
    await query('UPDATE video_rooms SET host_seen_at = now() WHERE id = $1', [room.id])
    return res.json({ url: process.env.LIVEKIT_URL, token: joinToken({ roomId: room.id, name, adminId: admin.id }) })
  } catch (error) { return fail(res, 'join', error) }
})

// POST /api/video/:code/here — an admin's page, every 20 s while in the call:
// keeps the door open for guests, and their check-in going (#1698), since
// being on a call is work even with nothing to click.
router.post('/:code/here', callLimiter, ready, requireAuth('admin'), async (req, res) => {
  try {
    const room = await roomFor(req, res)
    if (!room) return undefined
    await query('UPDATE video_rooms SET host_seen_at = now() WHERE id = $1', [room.id])
    await query(`UPDATE admin_shifts SET last_seen_at = now() WHERE user_id = $1 AND ended_at IS NULL AND COALESCE(last_seen_at, started_at) > now() - make_interval(mins => $2)`, [req.auth.sub, IDLE_MINUTES])
    return res.json({ ok: true })
  } catch (error) { return fail(res, 'here', error) }
})

// The host's buttons. Any admin in the call is a host.
const host = (path, method, what, run) => router[method](`/:code/${path}`, callLimiter, ready, requireAuth('admin'), async (req, res) => {
  try {
    const room = await roomFor(req, res)
    return room ? await run(room, req, res) : undefined
  } catch (error) { return fail(res, what, error) }
})
const someone = (req, pattern) => { const id = String(req.body?.identity || ''); return pattern.test(id) ? id : null }

// GET /api/video/:code/door → { waiting: [{ id, name }] }
host('door', 'get', 'door', async (room, _req, res) => res.json({ waiting: await atTheDoor(room.id) }))
// POST /api/video/:code/door { id, letIn } → { ok, waiting }
host('door', 'post', 'door answer', async (room, req, res) => {
  const ok = await answerDoor({ roomId: room.id, guestId: req.body?.id, letIn: req.body?.letIn === true })
  return res.json({ ok, waiting: await atTheDoor(room.id) })
})
// POST /api/video/:code/mute { identity, trackSid }
host('mute', 'post', 'mute', async (room, req, res) => {
  const identity = someone(req, /^(team|guest)-[\w-]{1,80}$/)
  const trackSid = String(req.body?.trackSid || '')
  if (!identity || !/^TR_\w{1,60}$/.test(trackSid)) return res.status(400).json({ error: 'Pick who to mute.' })
  await muteSomeone({ roomId: room.id, identity, trackSid })
  return res.json({ ok: true })
})
// POST /api/video/:code/remove { identity } — guests only
host('remove', 'post', 'remove', async (room, req, res) => {
  const identity = someone(req, /^guest-[\w-]{1,80}$/)
  if (!identity) return res.status(400).json({ error: 'Pick a guest to remove.' })
  await removeGuest({ roomId: room.id, identity })
  return res.json({ ok: true })
})

// POST /api/video/:code/end — ends it for everyone.
router.post('/:code/end', callLimiter, ready, requireAuth('admin'), async (req, res) => {
  try {
    const room = await roomFor(req, res)
    if (!room) return undefined
    await endRoom(room.id)
    return res.json({ ok: true })
  } catch (error) { return fail(res, 'end', error) }
})

export default router
