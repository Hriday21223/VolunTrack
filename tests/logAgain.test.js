import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recentRepeatable, logAgainLink } from '../src/lib/logAgain.js'

test('Log again lists recent regular activities once each (#1802)', () => {
  const logs = [
    { id: 'a', activity: 'Food bank', orgName: 'FB', date: '2026-12-01' },
    { id: 'b', activity: 'food bank ', orgName: 'fb', date: '2026-12-10' },
    { id: 'c', activity: 'Event', taskId: 't1', date: '2026-12-20' },
    { id: 'd', activity: 'Imported', importedTranscriptId: 'x', date: '2026-12-21' },
    { id: 'e', activity: 'Library', date: '2026-11-01' },
    { id: 'f', activity: '', date: '2026-12-22' },
  ]
  assert.deepEqual(recentRepeatable(logs).map((l) => l.id), ['b', 'e'])
  assert.deepEqual(recentRepeatable(logs, 1).map((l) => l.id), ['b'])
  assert.deepEqual(recentRepeatable(null), [])
})

test('Log again link saves by default', () => {
  assert.equal(logAgainLink({ id: 'log 1' }), '/log?again=log+1&save=1')
  assert.equal(logAgainLink({ id: 'x' }, { save: false }), '/log?again=x')
})

test('one-tap times end now when the old entry had none', async () => {
  const { timesEndingNow } = await import('../src/lib/logAgain.js')
  const at = (h, m) => new Date(2026, 11, 23, h, m)
  assert.deepEqual(timesEndingNow(2.5, at(17, 10)), { startTime: '14:30', endTime: '17:00' })
  assert.equal(timesEndingNow(3, at(1, 0)), null)
  assert.equal(timesEndingNow(0, at(12, 0)), null)
})
