// The People view of My Tasks (#1796): who signs up for this Task Maker's
// events, built on the device from GET /public-tasks/mine — nothing new is
// fetched. An event's volunteers leave that list once it's signed off
// (#865, closed_out), so this only ever covers events still open on the
// organizer's side; the lasting totals are on Stats, as counts.
// Pure (no imports), tested in tests/taskPeople.test.js.

// Same rule as the server's SHOWED_UP_SQL: approved, and marked present or
// checked in by QR and not marked since.
export function showedUp(s) {
  return s.status === 'approved' && (s.attendance_status === 'present' || (Boolean(s.checked_in_at) && !s.attendance_status))
}
export const noShow = (s) => s.status === 'approved' && s.attendance_status === 'absent'

// { people, repeat, noShows, waitlist }
// - people: everyone with an account who signed up, most events first.
// - repeat: people at 2+ of these events (signed up and not turned away).
// - noShows: people marked absent at least once.
// - waitlist: upcoming events (today or later, not cancelled) with people
//   waiting, earliest event first, each list in sign-up order.
export function buildPeople(tasks, today) {
  const byId = new Map()
  const waitlist = []
  for (const t of tasks || []) {
    if (t.status === 'cancelled') continue
    const signups = Array.isArray(t.signups) ? t.signups : []
    const waiting = []
    for (const s of signups) {
      if (!s?.id) continue
      if (s.status === 'waitlisted') waiting.push({ id: s.id, name: s.name, since: s.signed_up_at || null })
      if (s.status === 'rejected') continue
      const p = byId.get(s.id) || { id: s.id, name: s.name, events: [], signedUp: 0, attended: 0, noShows: 0, waitlisted: 0 }
      p.events.push({ id: t.id, title: t.title, date: t.date, status: s.status, attended: showedUp(s), noShow: noShow(s) })
      p.signedUp++
      if (showedUp(s)) p.attended++
      if (noShow(s)) p.noShows++
      if (s.status === 'waitlisted') p.waitlisted++
      byId.set(s.id, p)
    }
    if (waiting.length && String(t.date || '') >= today) waitlist.push({ id: t.id, title: t.title, date: t.date, people: waiting })
  }
  const people = [...byId.values()]
  for (const p of people) p.events.sort((a, b) => String(b.date).localeCompare(String(a.date)))
  people.sort((a, b) => b.signedUp - a.signedUp || b.attended - a.attended || String(a.name).localeCompare(String(b.name)))
  waitlist.sort((a, b) => String(a.date).localeCompare(String(b.date)))
  return {
    people,
    repeat: people.filter((p) => p.signedUp - p.waitlisted >= 2),
    noShows: people.filter((p) => p.noShows > 0).sort((a, b) => b.noShows - a.noShows),
    waitlist,
  }
}
