import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeChallenge, challengeStatus, addDays } from '../src/lib/personalChallenge.js'

test('a challenge is random but the same every time for one account and number', () => {
  const a = makeChallenge('u1', 1, '2026-12-15')
  assert.deepEqual(a, makeChallenge('u1', 1, '2026-12-15'))
  assert.ok([7, 10, 14, 21].includes(a.days))
  assert.equal(a.end, addDays('2026-12-15', a.days - 1))
  assert.ok(a.hours >= 2 && a.hours <= Math.round(a.days * 0.6))
  const kinds = new Set(Array.from({ length: 40 }, (_, n) => { const c = makeChallenge('u1', n, '2026-12-15'); return `${c.days}/${c.hours}` }))
  assert.ok(kinds.size > 4, 'challenges vary')
})

test('only hours inside the challenge count, and rejected ones never', () => {
  const c = { n: 1, start: '2026-12-15', end: '2026-12-21', days: 7, hours: 4 }
  const logs = [
    { date: '2026-12-14', hours: 5 },
    { date: '2026-12-16', hours: 2 },
    { date: '2026-12-21', hours: 1.5 },
    { date: '2026-12-18', hours: 3, verificationStatus: 'rejected' },
    { date: '2026-12-22', hours: 9 },
  ]
  const s = challengeStatus(c, logs, '2026-12-19')
  assert.equal(s.hoursDone, 3.5)
  assert.equal(s.complete, false)
  assert.equal(s.expired, false)
  assert.equal(s.daysLeft, 3)
  assert.equal(challengeStatus(c, logs, '2026-12-21').daysLeft, 1)
  assert.equal(challengeStatus(c, logs, '2026-12-22').expired, true)
  assert.equal(challengeStatus(c, [...logs, { date: '2026-12-20', hours: 1 }], '2026-12-22').complete, true)
})

test('every finished challenge gets its own badge id that can be read back', async () => {
  const { challengeBadgeId, parseChallengeBadgeId } = await import('../src/lib/personalChallenge.js')
  const a = makeChallenge('usr_a', 3, '2026-12-07')
  const id = challengeBadgeId(a)
  const back = parseChallengeBadgeId(id)
  assert.equal(back.n, 3)
  assert.equal(back.hours, a.hours)
  assert.equal(back.start, '2026-12-07')
  assert.equal(back.end, a.end)
  assert.ok(back.name && back.icon && back.color)
  assert.notEqual(challengeBadgeId(makeChallenge('usr_a', 4, a.end)), id)
  assert.equal(parseChallengeBadgeId('challenge-complete'), null)
  assert.equal(parseChallengeBadgeId('hours-500'), null)
})

test('a challenge choice from a request is cleaned or refused', async () => {
  const { readChallengeChoice } = await import('../src/lib/personalChallenge.js')
  const j = readChallengeChoice({ joined: true, n: 2, start: '2026-12-10', at: '2026-12-15T10:00:00Z', extra: 'x' })
  assert.deepEqual(j, { joined: true, n: 2, start: '2026-12-10', at: '2026-12-15T10:00:00.000Z' })
  assert.equal(readChallengeChoice({ off: true, n: 3 }).off, true)
  assert.equal(readChallengeChoice({ joined: true, n: 2, start: 'soon' }), null)
  assert.equal(readChallengeChoice({ joined: true, n: -1, start: '2026-12-10' }), null)
  assert.equal(readChallengeChoice({ n: 1 }), null)
  assert.equal(readChallengeChoice(null), null)
})
