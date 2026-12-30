// Read-only and limited logins (#1801, #1833). Shared by the server's
// limitedAccessGuard (server/limitedAccess.js), which enforces it on every
// request, and the dashboards, which only hide what the server refuses.
//
// No new roles: each is a limit on a role that already exists.
//   counselor        school_staff with users.access_level = 'read_only'
//   school_billing   school_staff with users.access_level = 'billing'
//   district_viewer  org with users.access_level = 'district_viewer'
//   org_billing      org with users.access_level = 'billing'
//   alumni           student with users.graduated_at set
// Anything not listed for a kind is refused (fail closed).

export const SCHOOL_HELPER_LEVELS = ['full', 'read_only', 'billing']
export const ORG_HELPER_LEVELS = ['district_viewer', 'billing']

/** Which limited kind an account is, or null for full access. */
export function limitedKind({ role, accessLevel, graduated } = {}) {
  if (role === 'school_staff') {
    if (accessLevel === 'read_only') return 'counselor'
    if (accessLevel === 'billing') return 'school_billing'
    return null
  }
  if (role === 'org') {
    if (accessLevel === 'district_viewer') return 'district_viewer'
    if (accessLevel === 'billing') return 'org_billing'
    return null
  }
  if (role === 'student' && graduated) return 'alumni'
  return null
}

/** A school helper level from a request: 'full' | 'read_only' | 'billing', or null. */
export function readSchoolHelperLevel(value) {
  if (value === undefined || value === null || value === '') return 'full'
  return SCHOOL_HELPER_LEVELS.includes(value) ? value : null
}

/** An organization helper level from a request, or null. */
export function readOrgHelperLevel(value) {
  return ORG_HELPER_LEVELS.includes(value) ? value : null
}

const ANY = '*'
const GET = ['GET', 'HEAD']

// Every limited login: its own account, sign-in steps, bell, help and the
// public settings the app reads on start.
const COMMON = [
  [ANY, /^\/auth(\/|$)/],
  [ANY, /^\/notifications(\/|$)/],
  [ANY, /^\/push(\/|$)/],
  [GET, /^\/settings\/(maintenance|promo|early-access|payment-instructions)(\/|$)/],
  [GET, /^\/status(\/|$)/],
  [GET, /^\/announcements\/mine$/],
  [GET, /^\/invoices\/card-payments$/],
  [ANY, /^\/help-desk\/(chats|status|answers)(\/|$)/],
  [['POST'], /^\/contact$/],
  [['POST'], /^\/client-errors$/],
  [['POST'], /^\/help-feedback(\/|$)/],
]

// Counselor / read-only teacher: sees hours, reports and transcripts for the
// students they're limited to (club scope and caseload still apply in each
// route), never approves, edits, deletes, messages or changes settings.
const COUNSELOR = [
  [GET, /^\/school\/(info|students|students\/progress|hours-review|approval-history|graduation-report|calendar|impact|impact-places|reports\/hours|pdfs|pdf\/[^/]+|student-notes\/counts|students\/[^/]+\/(notes|avatar)|staff\/me\/caseload|spotlight|challenge|org-challenge|leaderboard\/settings|partners|admin\/notifications|transfers)$/],
  [GET, /^\/storage\/download-url\/[^/]+$/],
  [GET, /^\/requirements(\/|$)/],
  [GET, /^\/clubs(\/|$)/],
  [GET, /^\/transcript(\/|$)/],
  // Their own caseload only narrows what they see.
  [['PUT'], /^\/school\/staff\/me\/caseload$/],
]

// Auditor / district viewer: district totals, per-school numbers and the
// hours export (emails taken out in the route), no student contact details
// and no changes.
const DISTRICT_VIEWER = [
  [GET, /^\/organization\/(schools|schools\/compare|impact|partners\/report|challenge|profile|calendar)$/],
  [GET, /^\/school\/(reports\/hours|impact-places)$/],
  [GET, /^\/requirements\/organization$/],
]

// Billing admin: invoices and the plan, nothing about students.
const BILLING = [
  [GET, /^\/invoices\/(mine|plan|renewal)$/],
  [['POST'], /^\/invoices\/claim$/],
  [['POST'], /^\/invoices\/[^/]+\/checkout$/],
  [GET, /^\/coupons\/mine$/],
]
const SCHOOL_BILLING = [...BILLING, [GET, /^\/school\/(billing\/plan|info|admin\/notifications)$/]]

// Alumni: their own approved record to read and share; no logging, no
// sign-ups, no messages.
const ALUMNI = [
  [GET, /^\/logs(\/|$)/],
  [GET, /^\/transcript(\/|$)/],
  [['POST'], /^\/transcript(\/verify)?$/],
  [GET, /^\/portfolio(\/|$)/],
  [GET, /^\/goals(\/|$)/],
  [GET, /^\/references\/mine$/],
  [GET, /^\/year-share(\/|$)/],
  [GET, /^\/school\/my-badges$/],
]

export const LIMITED_RULES = {
  counselor: COUNSELOR,
  school_billing: SCHOOL_BILLING,
  district_viewer: DISTRICT_VIEWER,
  org_billing: BILLING,
  alumni: ALUMNI,
}

function matches(rules, method, apiPath) {
  return rules.some(([methods, re]) => (methods === ANY || methods.includes(method)) && re.test(apiPath))
}

/**
 * May a limited login of this kind make this request? apiPath is the path
 * after /api with no query string. Unknown kinds are refused.
 */
export function limitedRouteAllowed(kind, method, apiPath) {
  const rules = LIMITED_RULES[kind]
  if (!rules) return false
  const m = String(method || '').toUpperCase()
  const path = String(apiPath || '')
  return matches(COMMON, m, path) || matches(rules, m, path)
}

/** What the guard answers when it refuses. */
export const LIMITED_MESSAGE = {
  counselor: 'Your login is read-only. Ask your school’s main account to make this change.',
  school_billing: 'Your login is for billing only.',
  district_viewer: 'Your login can only view district reports.',
  org_billing: 'Your login is for billing only.',
  alumni: 'You’ve graduated, so your account is read-only. You can still view and share your approved record.',
}

// ---- Support agents (admin preset, adminPermissions.js) ----

// Hours to lend a co-admin one student's data for (explicit, time-limited).
export const MAX_GRANT_HOURS = 72

/** A grant length in hours from a request: 1..MAX_GRANT_HOURS whole hours, or null. */
export function readGrantHours(value) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > MAX_GRANT_HOURS) return null
  return n
}

// ---- What the menus show (hiding only; the server decides) ----

/** Dashboard menu sections (Sidebar labels) a limited login keeps. */
export const LIMITED_SECTIONS = {
  counselor: ['Reports', 'Students'],
  school_billing: [],
  district_viewer: ['Schools', 'Hours', 'Calendar', 'Profile'],
  org_billing: ['Billing'],
}

/** Student pages an alumni account doesn't need (it can't log or sign up). */
export const ALUMNI_HIDDEN_PAGES = ['/log', '/opportunities', '/attendance']

/** The limited kind for a signed-in user object from publicUser. */
export function userLimitedKind(user) {
  return limitedKind({ role: user?.role, accessLevel: user?.accessLevel, graduated: user?.graduated })
}
