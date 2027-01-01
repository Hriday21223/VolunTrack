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
  assert.deepEqual(t.video, { room: 'vid_1', roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false })
  assert.equal(t.exp - t.iat, 600)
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
