// What the phone widgets show (#1563), worked out on the device so it's in
// the person's language. One shape for every account and both platforms:
//
//   { signedIn, value, label, sub, progress, path, actionLabel, actionPath }
//
//   value     the big number or word ("12.5", "3", "Sat")
//   label     what it is ("of 40 hours", "entries to check")
//   sub       one more line (streak, next event, "Goal reached")
//   progress  0–1 for a ring/bar, or -1 for none
//   path      the page a tap opens; actionLabel/actionPath the button's
//
// Students: hours toward the goal their Dashboard ring shows, and their
// weekly streak. Parents, Task Makers and admins: the counts from
// GET /api/widget. School and organization accounts have no widget (#1631).
//
// The translator is passed in (widget.js passes tr) so the tests can run
// without the app's language files.
const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m)) : text)

const fmt = (n) => {
  const r = Math.round((Number(n) || 0) * 10) / 10
  return String(r)
}

export const SIGNED_OUT = { signedIn: false, value: '', label: '', sub: '', progress: -1, path: '/', actionLabel: '', actionPath: '' }

export function studentWidget({ hours, goal, streak }, tr = fill) {
  const hasGoal = goal > 0
  let sub
  if (streak?.current > 0) {
    sub = streak.current === 1 ? tr('🔥 1-week streak') : tr('🔥 {n}-week streak', { n: streak.current })
    if (streak.freezes > 0) sub += ` · 🧊${streak.freezes}`
  } else if (hasGoal) {
    sub = hours >= goal ? tr('Goal reached') : tr('{n} to go', { n: fmt(goal - hours) })
  } else {
    sub = tr('Set a goal')
  }
  return {
    signedIn: true,
    value: fmt(hours),
    label: hasGoal ? tr('of {goal} hours', { goal: fmt(goal) }) : tr('hours'),
    sub,
    progress: hasGoal ? Math.max(0, Math.min(1, hours / goal)) : -1,
    path: '/dashboard',
    actionLabel: tr('Log hours'),
    actionPath: '/log',
  }
}

/** Short day name for a yyyy-MM-dd date, relative to `today` (a yyyy-MM-dd). */
export function dayLabel(date, today, locale, tr = fill) {
  if (!date) return ''
  if (date === today) return tr('Today')
  const [y, m, d] = date.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 864e5)
  if (diff === 1) return tr('Tomorrow')
  const opts = diff < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' })
}

export function summaryWidget(s, { today, locale, tr = fill } = {}) {
  if (!s || typeof s !== 'object') return null
  const base = { signedIn: true, progress: -1, actionLabel: '', actionPath: '' }
  if (s.kind === 'parent') {
    // A child checked in at an event right now (#1631).
    if (s.atEvent) {
      const card = `/parent?child=${encodeURIComponent(s.atEvent.childId)}`
      return {
        ...base,
        value: tr('Checked in'),
        label: s.atEvent.childName || '',
        sub: s.atEvent.title,
        path: card,
        actionLabel: s.atEvent.sharing ? tr('See where') : '',
        actionPath: s.atEvent.sharing ? card : '',
      }
    }
    return {
      ...base,
      value: fmt(s.weekHours),
      label: tr('hours this week'),
      sub: s.children === 0 ? tr('Link your child in Family')
        : s.childName ? s.childName
          : tr('{n} children', { n: s.children }),
      path: '/parent',
    }
  }
  if (s.kind === 'host') {
    // On an event day (#1631): how many approved volunteers are checked in.
    if (s.today) {
      const { approved = 0, checkedIn = 0 } = s.today
      const path = `/my-tasks?task=${encodeURIComponent(s.today.taskId)}`
      return {
        ...base,
        value: String(checkedIn),
        label: tr('of {n} checked in', { n: approved }),
        sub: s.today.title,
        progress: approved > 0 ? Math.max(0, Math.min(1, checkedIn / approved)) : -1,
        path,
        actionLabel: tr('Check-in QR'),
        actionPath: path,
      }
    }
    if (!s.next) {
      return {
        ...base,
        value: String(s.pending || 0),
        label: s.pending === 1 ? tr('sign-up waiting') : tr('sign-ups waiting'),
        sub: tr('No upcoming events'),
        path: '/my-tasks',
        actionLabel: tr('Post an event'),
        actionPath: '/my-tasks',
      }
    }
    const spots = Number(s.next.spots) || 0
    return {
      ...base,
      value: dayLabel(s.next.date, today, locale, tr),
      label: s.next.title,
      sub: s.pending
        ? tr('{taken} of {spots} spots · {n} waiting', { taken: s.next.taken, spots, n: s.pending })
        : tr('{taken} of {spots} spots', { taken: s.next.taken, spots }),
      progress: spots > 0 ? Math.max(0, Math.min(1, s.next.taken / spots)) : -1,
      path: '/my-tasks',
    }
  }
  // Admins (#1631): English, like the admin panel. Only their own areas'
  // counts arrive from the server.
  if (s.kind === 'admin') {
    const parts = [
      [s.inbox, 'in Inbox', '/admin/inbox'],
      [s.helpLine, 'in help line', '/admin/help-desk'],
      [s.feedback, 'bugs & requests', '/admin/feedback'],
      [s.approvals, 'need your OK', '/admin/today'],
    ].filter(([n]) => Number(n) > 0)
    const total = parts.reduce((n, [c]) => n + Number(c), 0)
    // A person waiting in the help line comes first: they're waiting live.
    const first = (s.helpLine > 0 ? parts.find((p) => p[2] === '/admin/help-desk') : parts[0]) || null
    return {
      ...base,
      value: String(total),
      label: total === 1 ? 'thing waiting' : 'things waiting',
      sub: total ? parts.map(([n, what]) => `${n} ${what}`).join(' · ') : 'All caught up',
      path: first ? first[2] : '/admin/today',
      actionLabel: first ? 'Open' : '',
      actionPath: first ? first[2] : '',
    }
  }
  return null
}

const STATUS_TEXT = {
  approved: 'Approved',
  pending: 'Waiting for approval',
  parent_pending: 'Waiting for your parent',
  cancelled: 'Cancelled',
}

/** "18:30" → the locale's short time ("6:30 PM"); anything else as it is. */
export function timeLabel(time, locale) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''))
  if (!m) return time ? String(time) : ''
  return new Date(Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2]))).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
}

/**
 * The Apple Watch's upcoming events (#1577), from GET /api/widget/events:
 * [{ title, when, status, statusText }], status one of approved, pending,
 * parent_pending, waitlisted, cancelled.
 */
export function watchEvents(list, { today, locale, tr = fill } = {}) {
  if (!Array.isArray(list)) return []
  return list.slice(0, 5).map((e) => {
    const status = (e.status in STATUS_TEXT || e.status === 'waitlisted') ? e.status : 'pending'
    const statusText = status === 'waitlisted'
      ? (e.place ? tr('Waitlist #{n}', { n: e.place }) : tr('On the waitlist'))
      : tr(STATUS_TEXT[status])
    const when = [dayLabel(e.date, today, locale, tr), timeLabel(e.time, locale)].filter(Boolean).join(' · ')
    return { title: String(e.title || '').slice(0, 60), when, status, statusText }
  })
}
