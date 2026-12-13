// Starter goals (#1447): common targets a new student can pick with one tap,
// on the Welcome step and on the dashboard while they have no goal. They are
// starting points, not rules: every school and program sets its own number,
// so the goal stays editable in Settings and the copy says "a common target".
// English here; the screens translate label and title with tr().

export const STARTER_GOALS = [
  { id: 'honor', icon: 'award', label: 'NHS or honor society', title: 'Honor society service hours', hours: 40 },
  { id: 'key-club', icon: 'users', label: 'Key Club', title: 'Key Club service hours', hours: 50 },
  { id: 'graduation', icon: 'graduation', label: 'Graduation requirement', title: 'Graduation service hours', hours: 40 },
  // PVSA counts hours within 12 months, so these get a deadline a year out.
  { id: 'pvsa-teen', icon: 'medal', label: 'PVSA Bronze, ages 11–15', title: "President's Volunteer Service Award (Bronze)", hours: 50, months: 12 },
  { id: 'pvsa-young', icon: 'medal', label: 'PVSA Bronze, ages 16–25', title: "President's Volunteer Service Award (Bronze)", hours: 100, months: 12 },
  { id: 'award', icon: 'sparkles', label: 'Scholarship or award', title: 'Scholarship service hours', hours: 100 },
]

// YYYY-MM-DD `months` after `today` (also YYYY-MM-DD), clamped to the
// month's last day (Jan 31 + 1 month = Feb 28/29).
export function addMonths(today, months) {
  const [y, m, d] = String(today).split('-').map(Number)
  if (!y || !m || !d) return null
  const total = (m - 1) + months
  const year = y + Math.floor(total / 12)
  const month = ((total % 12) + 12) % 12
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const day = Math.min(d, last)
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// The goal to save for a starter id, or null for an unknown one. `title` is
// passed in already translated, so the saved goal reads in the student's
// language.
export function starterGoal(id, { today, title } = {}) {
  const s = STARTER_GOALS.find((g) => g.id === id)
  if (!s) return null
  return {
    title: String(title || s.title),
    targetHours: s.hours,
    deadline: s.months && today ? addMonths(today, s.months) : null,
  }
}
