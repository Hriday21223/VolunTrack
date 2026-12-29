// Club leaders (#1801): who may post volunteer events from My Tasks.
//
// Task Makers, organizations and school staff always may. A student may when
// their school or club adviser marked them a club leader
// (users.club_leader_at), or when they already posted an event before this
// rule came in, so nobody who runs events today is cut off. Events a student
// already posted keep working either way: only making a new one is checked.
// Shared by MyTasks.jsx and POST /api/school/public-tasks, so both say the same.

export const CLUB_LEADER_ONLY_MESSAGE =
  'Posting events is for club leaders and Task Makers. Ask your school or club adviser to make you a club leader.'

export function studentMayPostTasks({ role, clubLeader = false, postedBefore = false } = {}) {
  if (role !== 'student') return true
  return Boolean(clubLeader || postedBefore)
}

// Reads { leader: true|false } from the adviser's request.
export function readClubLeaderChoice(body) {
  const leader = body?.leader
  if (typeof leader !== 'boolean') return { ok: false, error: 'Leader must be true or false.' }
  return { ok: true, leader }
}
