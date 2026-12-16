import test from 'node:test'
import assert from 'node:assert/strict'
import { readBadge, rankRows, BADGE_ICONS, BADGE_COLORS } from '../src/lib/schoolBadges.js'

test('no name means no badge', () => {
  assert.deepEqual(readBadge({ badgeName: '  ' }), { badge: null })
})

test('reads a badge and falls back to the first icon and colour', () => {
  const { badge } = readBadge({ badgeName: ' Food  drive hero ', badgeIcon: 'Nope', badgeColor: 'black', badgeHours: '5.1' })
  assert.deepEqual(badge, { name: 'Food drive hero', icon: BADGE_ICONS[0], color: BADGE_COLORS[0], hours: 5 })
})

test('refuses bad hours and long names', () => {
  assert.ok(readBadge({ badgeName: 'X', badgeHours: 0 }).error)
  assert.ok(readBadge({ badgeName: 'X', badgeHours: 501 }).error)
  assert.ok(readBadge({ badgeName: 'X'.repeat(41), badgeHours: 2 }).error)
})

test('ties share a rank', () => {
  const r = rankRows([{ hours: 3 }, { hours: 5 }, { hours: 5 }])
  assert.deepEqual(r.map((x) => x.rank), [1, 1, 3])
})
