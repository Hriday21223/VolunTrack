// First-week checklist (#1457): four first steps for a new student, with a
// badge when they're all done. Pure, so it's tested (tests/firstWeek.test.js).

// Shown for accounts this new (days since sign-up), so long-time users who
// never joined a school aren't handed a beginner's list.
export const FIRST_WEEK_DAYS = 30

export const FIRST_WEEK_BADGE = 'first-week'

/**
 * The steps, in order, each `{ id, done }`.
 * - goal: a goal of their own, or one their school set
 * - log: any entry logged
 * - school: linked to a school or club
 * - invite: a friend joined with their link, or they shared it (left out for
 *   accounts that can't invite, like under-13s)
 */
export function firstWeekSteps({ goals = [], logs = [], schoolId = null, schoolGoalHours = 0, canInvite = true, friendsInvited = 0, shared = false } = {}) {
  const steps = [
    { id: 'goal', done: goals.length > 0 || Number(schoolGoalHours) > 0 },
    { id: 'log', done: logs.length > 0 },
    { id: 'school', done: !!schoolId },
  ]
  if (canInvite) steps.push({ id: 'invite', done: Number(friendsInvited) > 0 || !!shared })
  return steps
}

export function allDone(steps) {
  return steps.length > 0 && steps.every((s) => s.done)
}

/** True while the account is new enough to be shown the checklist. */
export function isNewAccount(createdAt, now = new Date()) {
  if (!createdAt) return false
  const t = new Date(createdAt).getTime()
  if (!Number.isFinite(t)) return false
  return now.getTime() - t < FIRST_WEEK_DAYS * 24 * 60 * 60 * 1000
}
