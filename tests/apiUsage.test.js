import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statusClass, pathPattern, usageDay, summarizeCodes, fillDays, limitStatus } from '../server/apiUsage.js'

test('statusClass groups codes', () => {
  assert.equal(statusClass(200), '2xx')
  assert.equal(statusClass(304), '3xx')
  assert.equal(statusClass('429'), '4xx')
  assert.equal(statusClass(503), '5xx')
  assert.equal(statusClass(undefined), '5xx')
})

test('pathPattern takes out ids, query strings and anything personal', () => {
  assert.equal(pathPattern('/api/v1/students/stu_lx9k2_ab12cd34/hours?from=2026-01-01'), '/api/v1/students/:id/hours')
  assert.equal(pathPattern('/api/v1/hours/123/approve'), '/api/v1/hours/:id/approve')
  assert.equal(pathPattern('/api/v1/events/evt_1/signups#x'), '/api/v1/events/:id/signups')
  assert.equal(pathPattern('/api/v1/students/kid@example.com'), '/api/v1/students/:id')
  assert.equal(pathPattern('/api/v1/students/JaneDoe'), '/api/v1/students/:id')
  assert.equal(pathPattern('/api/v1/openapi.json'), '/api/v1/openapi.json')
  assert.equal(pathPattern('/api/v1/progress/summary'), '/api/v1/progress/summary')
  assert.equal(pathPattern(''), '/')
  assert.ok(pathPattern('/a'.repeat(200)).length <= 120)
})

test('usageDay is the Chicago date', () => {
  // 03:00 UTC on Jan 2 is still Jan 1 in Chicago.
  assert.equal(usageDay(new Date('2027-01-02T03:00:00Z')), '2027-01-01')
  assert.equal(usageDay(new Date('2027-01-02T12:00:00Z')), '2027-01-02')
})

test('summarizeCodes adds up classes and 429s', () => {
  assert.deepEqual(summarizeCodes({ 200: 5, 201: 1, 404: 2, 429: 3, 500: 1 }), { ok: 6, redirects: 0, clientErrors: 5, serverErrors: 1, rateLimited: 3 })
  assert.deepEqual(summarizeCodes(null), { ok: 0, redirects: 0, clientErrors: 0, serverErrors: 0, rateLimited: 0 })
})

test('fillDays gives 30 days oldest first with gaps as zero', () => {
  const days = fillDays([{ day: '2026-12-31', total: 7, codes: { 200: 5, 404: 2 } }, { day: '2026-12-01', total: 1, codes: { 200: 1 } }], '2026-12-31')
  assert.equal(days.length, 30)
  assert.equal(days[0].date, '2026-12-02')
  assert.equal(days[29].date, '2026-12-31')
  assert.deepEqual(days[29], { date: '2026-12-31', total: 7, errors: 2, rateLimited: 0 })
  assert.equal(days.reduce((n, d) => n + d.total, 0), 7) // Dec 1 is outside the 30 days
  assert.equal(fillDays([], '2027-03-01', 2)[0].date, '2027-02-28')
})

test('limitStatus warns at 80% or after a 429', () => {
  assert.equal(limitStatus({ peak: 479, limit: 600, windowMinutes: 15 }).nearLimit, false)
  const near = limitStatus({ peak: 480, limit: 600, windowMinutes: 15 })
  assert.equal(near.nearLimit, true)
  assert.equal(near.percent, 80)
  assert.equal(limitStatus({ peak: 10, rateLimited: 1, limit: 600, windowMinutes: 15 }).nearLimit, true)
  assert.equal(limitStatus({ peak: 900, limit: 600, windowMinutes: 15 }).percent, 100)
})
