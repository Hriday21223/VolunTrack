import { test } from 'node:test'
import assert from 'node:assert/strict'
import jwt from 'jsonwebtoken'

process.env.LIVEKIT_API_KEY = 'key'
process.env.LIVEKIT_API_SECRET = 'stand-in-for-tests'
const { joinToken, readCallName, videoOn } = await import('../server/videoCalls.js')
const open = (t) => jwt.verify(t, 'stand-in-for-tests', { algorithms: ['HS256'], issuer: 'key' })

test('off until all three settings are there', () => {
  assert.equal(videoOn(), false)
})

test('a pass is for one room, short, and gives no control of it', () => {
  const t = open(joinToken({ roomId: 'vid_1', name: 'Ana' }))
  assert.deepEqual(t.video, { room: 'vid_1', roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true })
  assert.equal(t.exp - t.iat, 120)
  assert.equal(open(joinToken({ roomId: 'vid_1', name: 'Casey', adminId: 'u' })).exp - open(joinToken({ roomId: 'vid_1', name: 'Casey', adminId: 'u' })).iat, 600)
  assert.equal(t.name, 'Ana')
})

test('only our admins get a team identity, whatever a guest types', () => {
  assert.equal(open(joinToken({ roomId: 'r', name: 'Casey', adminId: 'usr_1' })).sub, 'team-usr_1')
  assert.match(open(joinToken({ roomId: 'r', name: 'team-usr_1' })).sub, /^guest-/)
})

test('a name is needed, tidied and short', () => {
  assert.equal(readCallName('  Ana\n Ruiz '), 'Ana Ruiz')
  for (const bad of ['', '  ', null, 'x'.repeat(61)]) assert.equal(readCallName(bad), null)
})

test('a booked call uses the page’s link, keeps our room going, or gets its own room', async () => {
  const { linkForCall, callLink, roomCodeIn } = await import('../server/videoCalls.js')
  const ours = callLink('abc')
  assert.equal(roomCodeIn(ours), 'abc')
  assert.equal(roomCodeIn('https://meet.google.com/abc'), null)
  assert.equal(await linkForCall({ link: '', adminId: 'a' }), null) // switched off
  process.env.LIVEKIT_URL = 'wss://x.livekit.cloud'
  const ran = []
  const q = (found) => async (sql) => { ran.push(sql.split(' ')[0]); return { rowCount: found } }
  assert.equal(await linkForCall({ link: 'https://meet.google.com/abc', adminId: 'a', q: q(1) }), 'https://meet.google.com/abc')
  assert.deepEqual(ran, [])
  assert.equal(await linkForCall({ link: ours, adminId: 'a', q: q(1) }), ours)
  assert.deepEqual(ran, ['UPDATE'])
  const fresh = await linkForCall({ link: ours, adminId: 'a', q: q(0) })
  assert.ok(roomCodeIn(fresh) && fresh !== ours)
  assert.ok(roomCodeIn(await linkForCall({ link: '', adminId: 'a', q: q(0) })))
  delete process.env.LIVEKIT_URL
})

test('the countdown to a booked call', async () => {
  const { countdown } = await import('../src/lib/callCountdown.js')
  assert.deepEqual(countdown(90 * 1000), { days: 0, clock: '00:01:30' })
  assert.deepEqual(countdown((2 * 86400 + 3 * 3600 + 5) * 1000), { days: 2, clock: '03:00:05' })
  for (const ms of [0, -5, NaN]) assert.equal(countdown(ms), null)
})

test('in-call messages: only kinds we know, short, and never who it says it is from', async () => {
  const { pack, unpack, MAX_CHAT } = await import('../src/lib/callMessages.js')
  assert.deepEqual(unpack(pack({ t: 'chat', text: '  hi <b>  ', name: 'VolunTrack', identity: 'team-1' })), { t: 'chat', text: 'hi <b>' })
  assert.equal(unpack(pack({ t: 'chat', text: 'x'.repeat(900) })).text.length, MAX_CHAT)
  assert.deepEqual(unpack(pack({ t: 'react', emoji: '🎉' })), { t: 'react', emoji: '🎉' })
  assert.deepEqual(unpack(pack({ t: 'hand', up: 'yes' })), { t: 'hand', up: false })
  for (const bad of [pack({ t: 'chat', text: ' ' }), pack({ t: 'react', emoji: 'rude' }), pack({ t: 'mute' }), pack(null), new Uint8Array([1, 2]), new Uint8Array(5000)]) assert.equal(unpack(bad), null)
})
