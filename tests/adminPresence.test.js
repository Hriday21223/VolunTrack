import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lastSeenText, offText, isOffNow } from '../src/lib/adminPresence.js'
import { isOnline, ONLINE_MS } from '../server/routes/adminChat.js'

const today = '2026-12-08'
const now = Date.parse('2026-12-08T18:00:00Z')

test('online means seen in the last two minutes', () => {
  assert.equal(isOnline(new Date(now - 30000).toISOString(), now), true)
  assert.equal(isOnline(new Date(now - ONLINE_MS - 1000).toISOString(), now), false)
  assert.equal(isOnline(null, now), false)
})

test('last seen in plain words', () => {
  assert.equal(lastSeenText({ online: true }, now), 'Online')
  assert.equal(lastSeenText({ me: true }, now), 'You')
  assert.equal(lastSeenText({ online: false, lastSeen: null }, now), 'Not seen yet')
  assert.equal(lastSeenText({ online: false, lastSeen: new Date(now - 10 * 60000).toISOString() }, now), 'Last seen 10 min ago')
  assert.equal(lastSeenText({ online: false, lastSeen: new Date(now - 3 * 3600000).toISOString() }, now), 'Last seen 3 h ago')
})

test('time off and away', () => {
  assert.equal(offText({ timeOff: { startsOn: '2026-12-07', endsOn: '2026-12-09' } }, today), 'Off until Wed, Dec 9')
  assert.equal(offText({ timeOff: { startsOn: today, endsOn: today } }, today), 'Off today')
  assert.equal(offText({ away: { note: 'back Monday' } }, today), 'Away · back Monday')
  assert.equal(offText({ away: { note: '' } }, today), 'Away')
  assert.equal(offText({ timeOff: { startsOn: '2026-12-09', endsOn: '2026-12-09' } }, today), 'Off tomorrow')
  assert.equal(offText({ timeOff: { startsOn: '2026-12-09', endsOn: '2026-12-10' } }, today), 'Off from tomorrow until Thu, Dec 10')
  assert.equal(offText({ timeOff: { startsOn: '2026-12-21', endsOn: '2026-12-23' } }, today), 'Off Mon, Dec 21 – Wed, Dec 23')
  assert.equal(offText({}, today), '')
  assert.equal(isOffNow({ timeOff: { startsOn: '2026-12-21', endsOn: '2026-12-23' } }, today), false)
  assert.equal(isOffNow({ away: {} }, today), true)
})
