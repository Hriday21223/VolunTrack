import { useSyncExternalStore } from 'react'
import {
  Wallet, ListChecks, Banknote,
  Sun, Search, MessageSquare, MessagesSquare, CalendarClock, LifeBuoy, School, Building2, Users, UserPlus,
  Calendar, Star, Bug, Flag, Wrench, AlertTriangle, Terminal, Compass,
  FlaskConical, Rocket, BarChart3, Tag, Gift, CreditCard, Ticket, DoorOpen, Activity, ShieldCheck, BadgeCheck, Construction, Mail, Clock, KeyRound,
} from 'lucide-react'

// The admin tabs in six groups (Dec 8; Billing split from Customers Dec 23). On a computer the groups are side-menu
// entries (Sidebar.jsx) and the page shows the open group's tabs; on a phone
// the page shows both rows. A new admin tab goes in one group here.
export const ADMIN_TAB_GROUPS = [
  { id: 'work', label: 'Work', icon: MessageSquare, tabs: [
    { id: 'today', label: 'Today', icon: Sun },
    { id: 'search', label: 'Search', icon: Search, title: 'Search (press /)' },
    { id: 'inbox', label: 'Inbox', icon: MessageSquare, tour: 'admin-inbox', heading: 'Contact inbox' },
    { id: 'chat', label: 'Team chat', icon: MessagesSquare },
    { id: 'tasks', label: 'Tasks', icon: ListChecks },
    { id: 'calendar', label: 'Calendar', icon: CalendarClock },
    { id: 'pay', label: 'Pay', icon: Wallet },
    { id: 'help-desk', label: 'Help desk', icon: LifeBuoy },
  ] },
  { id: 'customers', label: 'Customers', icon: School, tabs: [
    { id: 'schools', label: 'Schools', icon: School, tour: 'admin-schools', heading: 'Manage schools' },
    { id: 'organizations', label: 'Organizations', icon: Building2 },
    { id: 'people', label: 'People', icon: Users, heading: 'Find a user' },
    { id: 'signup-stats', label: 'Sign-up stats', icon: BarChart3 },
    { id: 'signup-codes', label: 'Invites & codes', icon: UserPlus, tour: 'admin-invites', heading: 'Invites & registration codes' },
  ] },
  // Money and growth, apart from looking after customers (Dec 23 review, #1790).
  { id: 'billing', label: 'Billing', icon: Banknote, tabs: [
    { id: 'money', label: 'Money', icon: Banknote },
    { id: 'join-offer', label: 'Join offer', icon: Tag },
    { id: 'referrals', label: 'Referrals', icon: Gift },
    { id: 'payment-instructions', label: 'Payment instructions', icon: CreditCard },
  ] },
  { id: 'events', label: 'Events', icon: Calendar, tabs: [
    { id: 'events', label: 'Events', icon: Calendar },
    { id: 'org-events', label: 'Org events', icon: Building2 },
    { id: 'event-codes', label: 'Event codes', icon: Ticket },
    { id: 'walk-ins', label: 'Walk-ins', icon: DoorOpen },
  ] },
  { id: 'feedback', label: 'Feedback', icon: Star, tabs: [
    { id: 'feedback', label: 'Bugs & requests', icon: Bug },
    { id: 'reviews', label: 'Reviews', icon: Star },
    { id: 'reports', label: 'Reports', icon: Flag },
  ] },
  { id: 'system', label: 'System', icon: Wrench, tabs: [
    // Every admin (#1788): what they can use, next to the owner.
    { id: 'access', label: 'Your access', icon: KeyRound },
    { id: 'launch', label: 'Launch checklist', icon: Rocket },
    { id: 'incidents', label: 'Incidents', icon: AlertTriangle, tour: 'admin-incidents' },
    { id: 'site-health', label: 'Site health', icon: Activity },
    { id: 'admin-team', label: 'Admin team', icon: ShieldCheck },
    { id: 'owner-ok', label: 'Owner’s OK', icon: BadgeCheck },
    { id: 'maintenance', label: 'Maintenance', icon: Construction, heading: 'Maintenance mode' },
    { id: 'email', label: 'Email', icon: Mail, heading: 'Email provider' },
    { id: 'office-hours', label: 'Office hours', icon: Clock },
    { id: 'test-accounts', label: 'Test accounts', icon: FlaskConical },
    { id: 'api', label: 'API', icon: Terminal },
    { id: 'blueprint', label: 'Blueprint', icon: Compass },
  ] },
]

// The groups this admin can use (`tabs` from /admin/team/me). Until that
// answers (null) only Today shows, so a co-admin never glimpses tabs they
// can't use (#1784).
export function visibleGroups(tabs) {
  return ADMIN_TAB_GROUPS
    .map((g) => ({ ...g, tabs: g.tabs.filter((t) => (tabs ? tabs.includes(t.id) : t.id === 'today')) }))
    .filter((g) => g.tabs.length > 0)
}

export const groupBadge = (g, badges) => g.tabs.reduce((n, t) => n + (badges?.[t.id] || 0), 0)

// What the admin page knows (allowed tabs, red badges), shared with the side
// menu. Kept in memory only.
let state = { tabs: null, badges: {} }
const listeners = new Set()
export function setAdminNav(next) {
  const merged = { ...state, ...next }
  if (JSON.stringify(merged) === JSON.stringify(state)) return
  state = merged
  listeners.forEach((l) => l())
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l) }
export const useAdminNav = () => useSyncExternalStore(subscribe, () => state)

// The side menu can open before the admin page has loaded this admin's tabs
// (e.g. straight to Settings), so it asks once itself.
let asked = false
export function loadAdminTabs() {
  if (asked || state.tabs) return
  asked = true
  const token = localStorage.getItem('voluntrack:auth_token')
  if (!token) return
  fetch(`${import.meta.env.VITE_API_URL || '/api'}/admin/team/me`, { headers: { Authorization: `Bearer ${token}` } })
    .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.tabs) setAdminNav({ tabs: d.tabs }) })
    .catch(() => {}).finally(() => { if (!state.tabs) asked = false })
}
