// Awards you're close to (#1534): the President's Volunteer Service Award,
// the school's award levels and requirement, and the student's own goals,
// nearest first. Pure, so the card and the tests share it.
import { PVSA_GROUPS } from './freeTools.js'

const PVSA_LEVELS = ['Bronze', 'Silver', 'Gold']
const round = (n) => Math.round(n * 100) / 100

/** The day after the same date a year before `today` (YYYY-MM-DD): the start of PVSA's 12 months. */
export function yearBefore(today) {
  const [y, m, d] = String(today).split('-').map(Number)
  const dt = new Date(Date.UTC(y - 1, m - 1, d + 1))
  const pad = (n) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** Hours logged in the 12 months ending `today`. */
export function hoursLastYear(logs, today) {
  const from = yearBefore(today)
  return round((logs || []).filter((l) => l.date >= from && l.date <= today).reduce((s, l) => s + (Number(l.hours) || 0), 0))
}

/** The next PVSA level for an age group, or null once Gold is reached. */
export function nextPvsa(groupId, hours) {
  const group = PVSA_GROUPS.find((g) => g.id === groupId)
  if (!group) return null
  const name = PVSA_LEVELS.find((l) => hours < group.levels[l])
  if (!name) return null
  return { kind: 'pvsa', name, target: group.levels[name], hours: round(hours) }
}

/**
 * Everything not reached yet, nearest first:
 * { kind: 'pvsa' | 'school-award' | 'requirement' | 'goal', name, target, hours, toGo }
 */
export function closeAwards({ pvsa, schoolAward, requirement, goals = [] }) {
  const items = []
  if (pvsa) items.push(pvsa)
  if (schoolAward?.next) items.push({ kind: 'school-award', name: schoolAward.next.name, target: schoolAward.next.hours, hours: round(schoolAward.next.hours - schoolAward.toNext) })
  if (requirement?.target && requirement.remaining > 0) items.push({ kind: 'requirement', name: '', target: requirement.target, hours: round(requirement.target - requirement.remaining) })
  for (const g of goals) {
    const target = Number(g.targetHours) || 0
    if (target > 0 && g.hours < target) items.push({ kind: 'goal', name: g.title || '', target, hours: round(g.hours), id: g.id })
  }
  return items
    .map((i) => ({ ...i, toGo: round(Math.max(0, i.target - i.hours)) }))
    .filter((i) => i.toGo > 0)
    .sort((a, b) => a.toGo - b.toGo || a.target - b.target)
}
