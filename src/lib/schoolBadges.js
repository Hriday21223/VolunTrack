// Custom school badges (#1500): an adviser gives a group challenge a badge
// (name, icon, colour, approved hours each); joined students who log that
// many approved hours inside the challenge earn it. Shared by the server's
// checks and the adviser's form, so both accept the same values.

export const BADGE_ICONS = ['Trophy', 'Star', 'Heart', 'Leaf', 'Flame', 'Medal', 'Sparkles', 'Award']
export const BADGE_COLORS = ['amber', 'green', 'blue', 'rose', 'purple']
export const BADGE_NAME_MAX = 40
export const BADGE_HOURS_MAX = 500

// Reads the badge part of a new challenge. Returns { badge } (null when the
// adviser left the name empty) or { error }.
export function readBadge(body = {}) {
  const name = String(body.badgeName || '').trim().replace(/\s+/g, ' ')
  if (!name) return { badge: null }
  if (name.length > BADGE_NAME_MAX) return { error: `Keep the badge name under ${BADGE_NAME_MAX} characters.` }
  const icon = BADGE_ICONS.includes(body.badgeIcon) ? body.badgeIcon : BADGE_ICONS[0]
  const color = BADGE_COLORS.includes(body.badgeColor) ? body.badgeColor : BADGE_COLORS[0]
  const hours = Number(body.badgeHours)
  if (!Number.isFinite(hours) || hours <= 0 || hours > BADGE_HOURS_MAX) {
    return { error: `Enter the hours each student needs for the badge (up to ${BADGE_HOURS_MAX}).` }
  }
  return { badge: { name, icon, color, hours: Math.round(hours * 4) / 4 } }
}

// Ties share a rank: [5, 5, 3] → [1, 1, 3].
export function rankRows(rows) {
  const sorted = [...rows].sort((a, b) => b.hours - a.hours)
  let rank = 0
  return sorted.map((r, i) => {
    if (i === 0 || r.hours !== sorted[i - 1].hours) rank = i + 1
    return { ...r, rank }
  })
}
