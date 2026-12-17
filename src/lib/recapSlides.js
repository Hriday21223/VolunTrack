// Year recap stories (#1536): which story slides a year gets, in order.
// Pure, so the tests can check it; src/components/RecapStories.jsx draws them.

/**
 * The slides for one year's summary (from yearInReview()). Each is
 * { kind, ...what it shows }. Slides with nothing to say are left out.
 */
export function recapSlides(s) {
  if (!s || !(s.totalHours > 0)) return []
  const slides = [
    { kind: 'intro', year: s.year },
    { kind: 'hours', hours: s.totalHours, sessions: s.sessions, days: s.activeDays },
  ]
  if (s.topCategory) {
    slides.push({
      kind: 'cause',
      cause: s.topCategory,
      share: s.categories[0]?.share || 0,
      top: s.categories.slice(0, 3).map((c) => ({ category: c.category, share: c.share })),
    })
  }
  if (s.busiestMonth?.hours > 0) slides.push({ kind: 'month', month: s.busiestMonth.month, hours: s.busiestMonth.hours, months: s.months })
  if (s.longestWeekStreak > 1 || s.places > 1) slides.push({ kind: 'streak', weeks: s.longestWeekStreak, places: s.places })
  if (s.impact?.length) slides.push({ kind: 'impact', impact: s.impact.slice(0, 3) })
  if (s.badges?.length) slides.push({ kind: 'badges', count: s.badges.length })
  slides.push({ kind: 'summary', year: s.year, hours: s.totalHours, sessions: s.sessions, cause: s.topCategory, places: s.places, weeks: s.longestWeekStreak, badges: s.badges?.length || 0 })
  return slides
}
