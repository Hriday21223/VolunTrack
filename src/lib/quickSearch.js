// Quick search (Ctrl/⌘ K, the magnifier in the header): every page and
// setting an account can open, found by typing. Pure, so it's tested in
// tests/quickSearch.test.js. Labels are English keys for tr(); `keys` are
// extra English words people might type ("password", "logout").
import { canOpen } from './roleAccess.js'

const ALL = null
const SCHOOL = ['school', 'school_staff']
const SB = '/school/dashboard'
const OB = '/organization/dashboard'

// `roles` ALL = every signed-in account; otherwise the account types that see
// it. `route` is checked with canOpen() too, so a page an account can't open
// never shows. `in` names the page it's part of.
export const DESTINATIONS = [
  { to: '/', label: 'Dashboard', roles: ['student', 'volunteer'], keys: 'home hours goal progress' },
  { to: '/parent', label: 'Dashboard', roles: ['parent'], keys: 'home children child kids hours' },
  { to: OB, label: 'Dashboard', roles: ['org'], keys: 'home organization' },
  { to: '/admin', label: 'Admin', roles: ['admin'], keys: 'admin panel' },
  { to: '/opportunities', label: 'Opportunities', roles: ['student'], keys: 'events volunteer find near me map sign up' },
  { to: '/log', label: 'Log Hours', roles: ['student'], keys: 'add hours new entry record time log' },
  { to: '/attendance', label: 'Attendance', roles: ['student', 'volunteer', 'org'], keys: 'check in qr present' },
  { to: '/calendar', label: 'Calendar', roles: ['student'], keys: 'dates schedule month' },
  { to: '/achievements', label: 'Achievements', roles: ['student'], keys: 'badges awards streak' },
  { to: '/reports', label: 'Reports', roles: ['student'], keys: 'pdf csv export certificate download transcript' },
  { to: '/year-in-review', label: 'Year in review', roles: ['student'], keys: 'summary year recap' },
  { to: '/reminders', label: 'Reminders', roles: ['student'], keys: 'reminder notify deadline' },
  { to: '/my-tasks', label: 'My Tasks', roles: ['student', 'volunteer'], keys: 'events tasks post organize volunteers' },
  { to: '/my-tasks', label: 'Events', roles: ['org'], keys: 'events tasks post organize volunteers' },
  { to: `${SB}/reports`, label: 'Reports', roles: SCHOOL, keys: 'school reports hours export documents' },
  { to: `${SB}/students`, label: 'Students', roles: SCHOOL, keys: 'roster students list add' },
  { to: `${SB}/students/review`, label: 'Hours to check', roles: SCHOOL, keys: 'approve review verify pending hours' },
  { to: `${SB}/volunteer`, label: 'Volunteer', roles: SCHOOL, keys: 'events volunteer tasks' },
  { to: `${SB}/setup`, label: 'School setup', roles: ['school'], keys: 'staff requirements sso billing branding domain invoices' },
  { to: `${SB}/messages`, label: 'Messages', roles: SCHOOL, keys: 'chat messages students announcements' },
  { to: `${OB}/hours`, label: 'Hours', roles: ['org'], keys: 'hours export reports' },
  { to: `${OB}/requirements`, label: 'Requirements', roles: ['org'], keys: 'rules requirements policy' },
  { to: `${OB}/partners`, label: 'Partners', roles: ['org'], keys: 'partners' },
  { to: `${OB}/announcements`, label: 'Announcements', roles: ['org'], keys: 'announce message schools' },
  { to: `${OB}/invites`, label: 'Invites', roles: ['org'], keys: 'invite add school link' },
  { to: '/profile', label: 'Profile', roles: ALL, route: '/profile', keys: 'profile name photo portfolio' },
  { to: '/settings?section=profile', label: 'Goals & Data', in: 'Settings', roles: ['student'], keys: 'goal target deadline interests' },
  { to: '/settings?section=profile', label: 'Your profile', in: 'Settings', roles: ['volunteer', 'school', 'school_staff', 'org'], keys: 'organizer profile' },
  { to: '/settings?section=security', label: 'Account & Security', in: 'Settings', roles: ALL, keys: 'email security account' },
  { to: '/settings?section=security', label: 'Change password', in: 'Settings', roles: ALL, keys: 'password reset' },
  { to: '/settings?section=security', label: 'Passkeys', in: 'Settings', roles: ALL, keys: 'passkey two-step 2fa authenticator face id fingerprint' },
  { to: '/settings?section=security', label: 'Where you’re signed in', in: 'Settings', roles: ALL, keys: 'devices sign out logout sessions' },
  { to: '/settings?section=security', label: 'Download my data', in: 'Settings', roles: ALL, keys: 'export data privacy' },
  { to: '/settings?section=security', label: 'Your account ID', in: 'Settings', roles: ALL, keys: 'account id code' },
  { to: '/settings?section=school', label: 'School', in: 'Settings', roles: ['student', 'school', 'school_staff'], keys: 'join school code' },
  { to: '/settings?section=organization', label: 'Organization', in: 'Settings', roles: ['org'], keys: 'organization details' },
  { to: '/settings?section=family', label: 'Family', in: 'Settings', roles: ['student', 'parent'], keys: 'parent child link family' },
  { to: '/settings?section=notifications', label: 'Reminders & Notifications', in: 'Settings', roles: ALL, keys: 'notifications push email reminders buzz' },
  { to: '/settings?section=about', label: 'About & Account', in: 'Settings', roles: ALL, keys: 'delete account version language theme' },
  { to: '/settings', label: 'Settings', roles: ALL, keys: 'preferences options language dark theme text size' },
  { to: '/event-chat', label: 'Event messages', roles: ['student', 'volunteer', 'org', 'parent'], route: '/event-chat', keys: 'chat group message organizer volunteers text' },
  { to: '/help', label: 'Help', roles: ALL, keys: 'faq how to question support guide' },
  { to: '/contact', label: 'Contact', roles: ALL, keys: 'email support message bug feedback' },
  { to: '/whats-new', label: "What's new", roles: ALL, keys: 'updates changes new features' },
  { to: '/review', label: 'Review us', roles: ['student', 'volunteer', 'school', 'school_staff', 'org', 'parent'], keys: 'review rate testimonial' },
  { to: '/status', label: 'System Status', roles: ALL, keys: 'status outage down incidents' },
]

// Lowercase, no accents, so "configuración" and "configuracion" match.
export function fold(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

// What this account may open. `translate` turns an English label into the
// app's language (tr), so people can type in their own language. An admin
// also gets each admin tab it can open: `adminGroups` is visibleGroups() of
// its tabs from /admin/team/me (src/lib/adminNav.js); English only, like the
// admin panel.
export function destinationsFor(role, translate = (s) => s, { adminGroups = [] } = {}) {
  const pages = DESTINATIONS
    .filter((d) => (d.roles === ALL || d.roles.includes(role)) && canOpen(role, d.route || d.to.split('?')[0].replace(/^(\/school\/dashboard|\/organization\/dashboard).*$/, '$1')))
    .map((d) => ({ ...d, title: translate(d.label), where: d.in ? translate(d.in) : null }))
  if (role !== 'admin') return pages
  const tabs = adminGroups.flatMap((g) => g.tabs.map((t) => ({
    to: `/admin/${t.id}`, label: t.label, title: t.label, in: 'Admin', where: `Admin · ${g.label}`,
    keys: `admin ${t.heading || ''} ${t.id.replace(/-/g, ' ')}`,
  })))
  return [...pages, ...tabs]
}

// Best matches first: the title starting with what was typed, then a word in
// it, then anywhere in it, then the English label or extra words. Every word
// typed has to match somewhere.
export function searchDestinations(items, query, limit = 8) {
  const q = fold(query)
  if (!q) return items.filter((d) => !d.in).slice(0, limit)
  const words = q.split(/\s+/)
  const scored = []
  for (const d of items) {
    const title = fold(d.title)
    const extra = `${fold(d.label)} ${fold(d.keys)} ${fold(d.where)}`
    let score = 0
    for (const w of words) {
      if (title.startsWith(w)) score += 4
      else if (title.split(/[\s&/-]+/).some((t) => t.startsWith(w))) score += 3
      else if (title.includes(w)) score += 2
      else if (extra.split(/\s+/).some((t) => t.startsWith(w))) score += 1
      else { score = 0; break }
    }
    if (score > 0) scored.push({ d, score: score + (d.in ? 0 : 0.5) })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.d)
}
