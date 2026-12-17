import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recapSlides } from '../src/lib/recapSlides.js'

const base = { year: 2026, totalHours: 12, sessions: 4, activeDays: 4, categories: [{ category: 'Hunger', hours: 12, share: 1 }], topCategory: 'Hunger', busiestMonth: { month: 3, hours: 8 }, months: Array(12).fill(1), longestWeekStreak: 1, places: 1, impact: [], badges: [] }

test('slides with nothing to say are left out', () => {
  assert.deepEqual(recapSlides(base).map((s) => s.kind), ['intro', 'hours', 'cause', 'month', 'summary'])
  assert.deepEqual(recapSlides({ ...base, longestWeekStreak: 3, impact: [{ unit: 'meals', count: 40 }], badges: ['a'] }).map((s) => s.kind),
    ['intro', 'hours', 'cause', 'month', 'streak', 'impact', 'badges', 'summary'])
  assert.deepEqual(recapSlides(null), [])
  assert.deepEqual(recapSlides({ ...base, totalHours: 0 }), [])
})
