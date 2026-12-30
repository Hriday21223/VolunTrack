// Auto-earning badges. A badge becomes "earned" the first time its
// `isEarned(state)` returns true. `inviteOnly` badges come from friends who
// joined through the student's invite link (#493); under-13 accounts can't
// invite, so those badges are hidden for them (visibleBadges). New badges can be added freely; existing
// IDs must not change once shipped.

import { differenceInCalendarDays, parseISO, isAfter, startOfDay } from 'date-fns'
import { tr } from '@/lib/i18n.js'
import { hoursForGoal } from '@/lib/goalProgress.js'
import { LADDERS, ladderTiers, parseLadderId } from '@/lib/badgeLadders.js'
import { parseChallengeBadgeId } from '@/lib/personalChallenge.js'

export const BADGES = [
  {
    id: 'first-hour',
    title: tr('First Volunteer Hour'),
    description: tr('Logged your very first hour of service.'),
    icon: 'Sprout',
    color: 'brand',
    isEarned: ({ totalHours }) => totalHours >= 1,
    target: { metric: 'totalHours', value: 1, unit: 'h' },
  },
  {
    id: 'streak-3',
    title: tr('3-Day Streak'),
    description: tr('Logged hours on three different days.'),
    icon: 'Flame',
    color: 'amber',
    isEarned: ({ distinctDays }) => distinctDays >= 3,
    target: { metric: 'distinctDays', value: 3, unit: ' days' },
  },
  {
    id: 'streak-7',
    title: tr('Week-Long Dedication'),
    description: tr('Logged hours on seven different days.'),
    icon: 'Flame',
    color: 'orange',
    isEarned: ({ distinctDays }) => distinctDays >= 7,
    target: { metric: 'distinctDays', value: 7, unit: ' days' },
  },
  {
    id: 'ten-hours',
    title: tr('10 Hours Completed'),
    description: tr('You crossed the ten-hour mark.'),
    icon: 'Award',
    color: 'sky',
    isEarned: ({ totalHours }) => totalHours >= 10,
    target: { metric: 'totalHours', value: 10, unit: 'h' },
  },
  {
    id: 'fifty-hours',
    title: tr('50 Hours Completed'),
    description: tr('Halfway to community hero status.'),
    icon: 'Medal',
    color: 'violet',
    isEarned: ({ totalHours }) => totalHours >= 50,
    target: { metric: 'totalHours', value: 50, unit: 'h' },
  },
  {
    id: 'hundred-hours',
    title: tr('100 Hours Completed'),
    description: tr('A full hundred hours of service.'),
    icon: 'Trophy',
    color: 'amber',
    isEarned: ({ totalHours }) => totalHours >= 100,
    target: { metric: 'totalHours', value: 100, unit: 'h' },
  },
  {
    id: 'community-hero',
    title: tr('Community Hero'),
    description: tr('Reached your primary goal.'),
    icon: 'Crown',
    color: 'amber',
    isEarned: ({ goalReached }) => goalReached,
  },
  {
    id: 'category-explorer',
    title: tr('Category Explorer'),
    description: tr('Logged hours in three different categories.'),
    icon: 'Compass',
    color: 'emerald',
    isEarned: ({ distinctCategories }) => distinctCategories >= 3,
    target: { metric: 'distinctCategories', value: 3, unit: ' categories' },
  },
  {
    id: 'category-master',
    title: tr('Category Master'),
    description: tr('Logged hours in five or more categories.'),
    icon: 'Sparkles',
    color: 'fuchsia',
    isEarned: ({ distinctCategories }) => distinctCategories >= 5,
    target: { metric: 'distinctCategories', value: 5, unit: ' categories' },
  },
  {
    id: 'monthly-five',
    title: tr('Monthly Momentum'),
    description: tr('Logged five or more hours in a single month.'),
    icon: 'CalendarCheck',
    color: 'indigo',
    isEarned: ({ bestMonthHours }) => bestMonthHours >= 5,
    target: { metric: 'bestMonthHours', value: 5, unit: 'h in a month' },
  },
  {
    id: 'weekend-warrior',
    title: tr('Weekend Warrior'),
    description: tr('Logged hours on a Saturday or Sunday.'),
    icon: 'Sun',
    color: 'rose',
    isEarned: ({ hasWeekend }) => hasWeekend,
  },
  {
    id: 'consistent',
    title: tr('Consistent Contributor'),
    description: tr('Logged hours across two different months.'),
    icon: 'TrendingUp',
    color: 'teal',
    isEarned: ({ distinctMonths }) => distinctMonths >= 2,
    target: { metric: 'distinctMonths', value: 2, unit: ' months' },
  },
  {
    id: 'invite-1',
    title: tr('Bring a Friend'),
    description: tr('A friend joined VolunTrack with your invite link.'),
    icon: 'UserPlus',
    color: 'sky',
    inviteOnly: true,
    isEarned: ({ friendsInvited }) => friendsInvited >= 1,
    target: { metric: 'friendsInvited', value: 1, unit: ' friend' },
  },
  {
    id: 'invite-5',
    title: tr('Team Builder'),
    description: tr('Five friends joined VolunTrack with your invite link.'),
    icon: 'Users',
    color: 'emerald',
    inviteOnly: true,
    isEarned: ({ friendsInvited }) => friendsInvited >= 5,
    target: { metric: 'friendsInvited', value: 5, unit: ' friends' },
  },
  {
    // Ambassadors (#1805): recognition only, never money or prizes.
    id: 'invite-10',
    title: tr('VolunTrack Ambassador'),
    description: tr('Ten friends joined VolunTrack with your invite link.'),
    icon: 'Award',
    color: 'amber',
    inviteOnly: true,
    isEarned: ({ friendsInvited }) => friendsInvited >= 10,
    target: { metric: 'friendsInvited', value: 10, unit: ' friends' },
  },
  {
    // Earned from the dashboard's first-week checklist (#1457), not from
    // logs: FirstWeekCard calls earnBadge() when every step is done.
    id: 'first-week',
    title: tr('Off to a Great Start'),
    description: tr('Finished your first-week checklist.'),
    icon: 'Rocket',
    color: 'brand',
    isEarned: () => false,
  },
  {
    // Earned from the dashboard's personal challenge (#1490):
    // PersonalChallengeCard calls earnBadge() when one is finished.
    id: 'challenge-complete',
    title: tr('Challenge Complete'),
    description: tr('Finished a personal volunteer challenge.'),
    icon: 'Trophy',
    color: 'amber',
    isEarned: () => false,
  },
]

// Words for each badge ladder (#1516); the numbers are in badgeLadders.js.
const LADDER_WORDS = {
  hours: (n) => [tr('{n} Hours Completed', { n }), tr('You reached {n} hours of service.', { n })],
  days: (n) => [tr('{n} Days of Service', { n }), tr('Logged hours on {n} different days.', { n })],
  months: (n) => [tr('{n} Months Active', { n }), tr('Logged hours in {n} different months.', { n })],
  'month-hours': (n) => [tr('{n} Hours in a Month', { n }), tr('Logged {n} or more hours in a single month.', { n })],
  invite: (n) => [tr('{n} Friends Joined', { n }), tr('{n} friends joined VolunTrack with your invite link.', { n })],
}
const LADDER_ICONS = ['Medal', 'Trophy', 'Star', 'Gem', 'Crown']
const LADDER_COLORS = ['sky', 'violet', 'emerald', 'amber', 'fuchsia', 'indigo', 'rose', 'teal', 'orange']
const ladderIcon = { days: 'Flame', months: 'TrendingUp', 'month-hours': 'CalendarCheck', invite: 'Users' }

function ladderBadge(ladder, value, index) {
  const [title, description] = LADDER_WORDS[ladder.prefix](value.toLocaleString())
  return {
    id: `${ladder.prefix}-${value}`,
    title,
    description,
    icon: ladderIcon[ladder.prefix] || LADDER_ICONS[index % LADDER_ICONS.length],
    color: LADDER_COLORS[index % LADDER_COLORS.length],
    inviteOnly: !!ladder.inviteOnly,
    ladder: ladder.prefix,
    isEarned: (state) => (Number(state[ladder.metric]) || 0) >= value,
    target: { metric: ladder.metric, value, unit: ladder.unit },
  }
}

// The words for each challenge badge's name (#1518); keep in step with
// CHALLENGE_NAMES in personalChallenge.js.
const CHALLENGE_NAME_WORDS = {
  Trailblazer: () => tr('Trailblazer'), 'Go-Getter': () => tr('Go-Getter'), Sprinter: () => tr('Sprinter'),
  Marathoner: () => tr('Marathoner'), 'Helping Hand': () => tr('Helping Hand'), Spark: () => tr('Spark'),
  'Rising Star': () => tr('Rising Star'), Unstoppable: () => tr('Unstoppable'), Champion: () => tr('Champion'),
  'Game Changer': () => tr('Game Changer'), 'Momentum Maker': () => tr('Momentum Maker'), 'Kind Heart': () => tr('Kind Heart'),
}
const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

/** A finished personal challenge's own badge, or null. */
function challengeBadge(id) {
  const c = parseChallengeBadgeId(id)
  if (!c) return null
  const name = (CHALLENGE_NAME_WORDS[c.name] || (() => c.name))()
  return {
    id,
    title: tr('Challenge #{n}: {name}', { n: c.n, name }),
    description: tr('Logged {hours} hours from {start} to {end}.', { hours: c.hours, start: shortDate(c.start), end: shortDate(c.end) }),
    icon: c.icon,
    color: c.color,
    challenge: true,
    name,
    isEarned: () => false,
  }
}

/** Any badge by id: a fixed one, a ladder tier like `hours-500`, or a challenge's own. */
export function findBadge(id) {
  const fixed = BADGES.find((b) => b.id === id)
  if (fixed) return fixed
  const own = challengeBadge(id)
  if (own) return own
  const tier = parseLadderId(id)
  return tier ? ladderBadge(tier.ladder, tier.value, tier.index) : null
}

/** Every badge `state` has reached: the fixed ones and each ladder's tiers. */
export function reachedBadges(state) {
  const out = BADGES.filter((b) => b.isEarned(state))
  for (const ladder of LADDERS) {
    ladderTiers(ladder, state[ladder.metric]).reached.forEach((v, i) => out.push(ladderBadge(ladder, v, i)))
  }
  return out
}

// The fixed badge each ladder carries on from: its next tier shows only once
// that one is earned, so nobody with 0 friends is shown "10 friends".
const LADDER_AFTER = { hours: 'hundred-hours', days: 'streak-7', months: 'consistent', 'month-hours': 'monthly-five', invite: 'invite-5' }

/** The next tier still to earn on each ladder. */
function nextTiers(state, { invites = true } = {}) {
  return LADDERS.filter((l) => invites || !l.inviteOnly).filter((l) => {
    const after = BADGES.find((b) => b.id === LADDER_AFTER[l.prefix])
    return !after || after.isEarned(state)
  }).map((ladder) => {
    const t = ladderTiers(ladder, state[ladder.metric])
    return t.next == null ? null : ladderBadge(ladder, t.next, t.index)
  }).filter(Boolean)
}

/**
 * The badges to show this account: the fixed ones, every ladder tier it has
 * earned, and the next one on each ladder, so there is always one more to
 * aim for (#1516). No invite badges for under-13s.
 */
export function visibleBadges(user, state = null, earned = []) {
  const noInvites = !!user?.under13
  const base = noInvites ? BADGES.filter((b) => !b.inviteOnly) : [...BADGES]
  if (!state) return base
  const seen = new Set(base.map((b) => b.id))
  const add = (b) => { if (b && !seen.has(b.id) && !(noInvites && b.inviteOnly)) { seen.add(b.id); base.push(b) } }
  // Tiers already earned (also ones the hours have since dropped below).
  const extra = (earned || []).filter((id) => !seen.has(id)).map(findBadge).filter(Boolean)
  // Challenge badges in the order they were won, then ladder tiers by size.
  extra.filter((b) => b.challenge).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).forEach(add)
  extra.filter((b) => !b.challenge).sort((a, b) => (a.target?.value || 0) - (b.target?.value || 0)).forEach(add)
  reachedBadges(state).forEach(add)
  nextTiers(state, { invites: !noInvites }).forEach(add)
  return base
}

/** Build the derived state we evaluate against. */
// Hours a supervisor or school rejected don't count: not toward a badge, a
// goal, the school's requirement, or a certificate of service. The school's
// own totals already leave them out (server/routes/school.js), and the
// student's must agree with them.
export function countedLogs(logs) {
  return (logs || []).filter((l) => (l.verificationStatus || l.verification_status) !== 'rejected')
}

// `extra.friendsInvited` comes from the server (GET /api/invites/mine).
export function deriveAchievementState(allLogs, goals, extra = {}) {
  const logs = countedLogs(allLogs)
  const dates = logs.map((l) => l.date).filter(Boolean)
  const totalHours = logs.reduce((s, l) => s + (Number(l.hours) || 0), 0)
  const distinctDays = new Set(dates).size
  const distinctMonths = new Set(dates.map((d) => d.slice(0, 7))).size
  const distinctCategories = new Set(logs.map((l) => l.category).filter(Boolean)).size
  const hasWeekend = dates.some((d) => {
    const day = parseISO(d).getDay()
    return day === 0 || day === 6
  })

  // best month
  const monthMap = new Map()
  for (const l of logs) {
    const key = l.date?.slice(0, 7)
    if (!key) continue
    monthMap.set(key, (monthMap.get(key) || 0) + (Number(l.hours) || 0))
  }
  const bestMonthHours = monthMap.size ? Math.max(...monthMap.values()) : 0

  const primaryGoal = goals.find((g) => g.primary) || goals[0]
  // A goal for one cause is reached on that cause's hours alone.
  const goalReached = !!primaryGoal && hoursForGoal(primaryGoal, logs) >= Number(primaryGoal.targetHours || 0)

  return {
    totalHours,
    distinctDays,
    distinctMonths,
    distinctCategories,
    hasWeekend,
    bestMonthHours,
    goalReached,
    friendsInvited: Number(extra.friendsInvited) || 0,
  }
}

/** Returns a list of badge IDs newly earned in this evaluation. */
export function evaluateAchievements(logs, goals, alreadyEarned = [], extra = {}) {
  const state = deriveAchievementState(logs, goals, extra)
  const newly = []
  for (const b of reachedBadges(state)) {
    if (!alreadyEarned.includes(b.id)) newly.push(b.id)
  }
  return { state, newly }
}


/**
 * The unearned badge closest to being earned, with how far off it is.
 *
 * Only badges with a measurable target take part — "Weekend Warrior" is a yes
 * or no, and telling someone they are 0% of the way to a weekend is not
 * encouragement. Returns null once every measurable badge is earned.
 */
export function nextBadgeProgress(logs, goals, earned = []) {
  const state = deriveAchievementState(logs, goals)
  const candidates = [...BADGES, ...nextTiers(state, { invites: false })]
    // Hours badges only: "1 friend away" isn't something more volunteering fixes.
    .filter((b) => b.target && !b.inviteOnly && !earned.includes(b.id) && !b.isEarned(state))
    .map((b) => {
      const current = Number(state[b.target.metric]) || 0
      return {
        id: b.id,
        title: b.title,
        current,
        target: b.target.value,
        unit: b.target.unit,
        remaining: Math.max(0, b.target.value - current),
        percent: Math.min(1, current / b.target.value),
      }
    })
  if (candidates.length === 0) return null
  // Closest by what is left, not by percentage: "2 hours away" beats "80% of
  // the way to a hundred".
  return candidates.sort((a, b) => a.remaining - b.remaining || a.target - b.target)[0]
}
