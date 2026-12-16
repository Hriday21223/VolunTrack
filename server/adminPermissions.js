import { query, hasDatabase } from './db.js'
import { sendEmail } from './email.js'
import { escapeHtml } from './html.js'

// What each admin may use (#911). The main admin (ADMIN_EMAIL) can use
// everything and is never limited. Other admins have users.admin_permissions:
// NULL = everything (admins made before this existed), else a list of AREAS.
// adminPermissionGuard() runs on every request after authenticate() and
// refuses an admin-only route whose area the admin doesn't have, so a
// hidden tab can't be reached by typing its address.
export const AREAS = {
  inbox: 'Inbox and bugs & requests',
  reviews: 'Reviews',
  schools: 'Schools, organizations & billing',
  invites: 'Invites & codes',
  events: 'Events (event codes, events for schools and for organizations)',
  incidents: 'Incidents & app errors',
  reports: 'Reported tasks',
  announcements: 'Announcements',
  settings: 'Site settings',
  users: 'Users (find a user, sign-up numbers)',
  test_accounts: 'Sign in as a test account',
  api: 'API',
  blueprint: 'Blueprint',
}
export const AREA_IDS = Object.keys(AREAS)

// Ready-made sets of areas for a co-admin (#1235), offered when inviting or
// editing one. Only a shortcut: the ticks saved are what count.
export const PRESETS = [
  { id: 'support', label: 'Support', areas: ['inbox', 'users', 'reviews', 'reports'] },
  { id: 'billing', label: 'Billing', areas: ['schools', 'invites'] },
  { id: 'events', label: 'Events', areas: ['events', 'announcements'] },
  { id: 'tech', label: 'Tech', areas: ['incidents', 'api', 'blueprint'] },
]

/**
 * The role shown next to an admin's name in Team chat: "Owner" for the main
 * admin, "Co-admin · Full access" for one with every area, "Co-admin ·
 * Support" when their areas are exactly a preset, else "Co-admin".
 */
export function adminRoleLabel({ isMain, permissions }) {
  if (isMain) return 'Owner'
  if (permissions == null) return 'Co-admin · Full access'
  const mine = [...new Set(permissions)].sort().join(',')
  const preset = PRESETS.find((p) => [...p.areas].sort().join(',') === mine)
  return preset ? `Co-admin · ${preset.label}` : 'Co-admin'
}

// Access that expires (#1235): 1 to MAX_TEMP_DAYS days.
export const MAX_TEMP_DAYS = 30

// Admin panel tab → the area it needs.
export const TAB_AREA = {
  inbox: 'inbox', feedback: 'inbox', reviews: 'reviews',
  schools: 'schools', organizations: 'schools', 'join-offer': 'schools', referrals: 'schools', 'payment-instructions': 'schools',
  people: 'users', 'signup-stats': 'users', 'signup-codes': 'invites',
  events: 'events', 'org-events': 'events', 'event-codes': 'events', 'walk-ins': 'events',
  incidents: 'incidents', 'site-health': 'incidents', reports: 'reports',
  'owner-ok': 'settings', maintenance: 'settings', email: 'settings', 'office-hours': 'settings',
  api: 'api', blueprint: 'blueprint', 'test-accounts': 'test_accounts',
}
// Tabs every admin gets whatever their areas, and the main admin's own.
export const EVERY_ADMIN_TABS = ['today', 'search', 'chat', 'calendar', 'help-desk', 'pay', 'tasks']
export const MAIN_ADMIN_TABS = ['admin-team', 'money', 'launch']

// Path (after /api) → area. First match wins; more specific rules first.
const RULES = [
  [/^\/contact\/admin/, 'inbox'],
  [/^\/reviews\/admin/, 'reviews'],
  [/^\/(school|organization)\/admin\/invites?(\/|$)/, 'invites'],
  [/^\/registration-codes\/admin\/event(\/|$)/, 'events'],
  [/^\/registration-codes\/admin/, 'invites'],
  [/^\/(school|organization)\/admin/, 'schools'],
  [/^\/invoices\/admin/, 'schools'],
  [/^\/coupons\/admin/, 'schools'],
  [/^\/referral\/admin/, 'schools'],
  [/^\/settings\/(promo|payment-instructions)/, 'schools'],
  [/^\/status\/(incidents|live-checks)/, 'incidents'],
  [/^\/client-errors\/admin/, 'incidents'],
  [/^\/insights\/admin/, 'incidents'],
  [/^\/reports\/admin/, 'reports'],
  [/^\/announcements\/admin/, 'announcements'],
  [/^\/events\/admin/, 'events'],
  [/^\/admin\/walk-ins/, 'events'],
  // Notes, follow-ups and stage for schools and organizations (#1266).
  [/^\/admin\/customers/, 'schools'],
  [/^\/settings\/blueprint-docs/, 'blueprint'],
  [/^\/settings\/(email|office-hours|maintenance)/, 'settings'],
  [/^\/parent\/admin/, 'settings'],
  [/^\/stats\/admin/, 'users'],
  [/^\/admin\/users/, 'users'],
  // The whole audit trail (#1223); schools and orgs read their own, unguarded.
  [/^\/audit(\/|$)/, 'users'],
  [/^\/admin\/test-accounts/, 'test_accounts'],
  [/^\/status\/routes/, 'api'],
]

export function areaForPath(apiPath) {
  for (const [re, area] of RULES) if (re.test(apiPath)) return area
  return null
}

export function cleanPermissions(list) {
  if (!Array.isArray(list)) return null
  return [...new Set(list.map(String).filter((a) => AREA_IDS.includes(a)))]
}

const mainEmail = () => String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()

// { isMain, permissions } for an admin account; permissions is the full list
// for the main admin or an unlimited one. Cached briefly; forget() on change.
const cache = new Map()
const TTL = 30 * 1000
export async function adminAccess(userId) {
  const hit = cache.get(userId)
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value
  const { rows } = await query(
    `SELECT u.email, u.admin_permissions,
            COALESCE((SELECT json_agg(json_build_object('area', t.area, 'expiresAt', t.expires_at) ORDER BY t.expires_at)
                        FROM admin_temp_access t WHERE t.admin_id = u.id AND t.expires_at > now()), '[]'::json) AS temporary
       FROM users u WHERE u.id = $1 AND u.role = $2`,
    [userId, 'admin'],
  )
  const row = rows[0]
  let value
  let ttl = TTL
  if (!row) value = { isMain: false, permissions: [], temporary: [] }
  else {
    const isMain = Boolean(mainEmail()) && String(row.email).toLowerCase() === mainEmail()
    const all = isMain || row.admin_permissions == null
    const own = all ? AREA_IDS : cleanPermissions(row.admin_permissions)
    // Areas lent for a while (#1235) count only while they last, and the
    // cache never outlives the first one to end.
    const temporary = all ? [] : (row.temporary || []).filter((t) => AREA_IDS.includes(t.area) && !own.includes(t.area))
    const soonest = Math.min(...temporary.map((t) => new Date(t.expiresAt).getTime() - Date.now()))
    if (soonest < ttl) ttl = Math.max(soonest, 0)
    value = { isMain, permissions: [...own, ...temporary.map((t) => t.area)], temporary }
  }
  cache.set(userId, { value, at: Date.now(), ttl })
  return value
}
export function forgetAdminAccess(userId) { cache.delete(userId) }

// Tells the main admin about the admin team (#915): someone joined, was
// removed, or keeps trying areas they can't use. English, like other admin
// mail. Never awaited by callers that answer a request.
export async function emailMainAdmin(subject, html) {
  const to = mainEmail()
  if (!to || to.endsWith('@test.com')) return
  await sendEmail({ to, subject, html }).catch((e) => console.error('main admin email failed:', e.message))
}

// More than REFUSED_ALERT refused tries in an hour → one email, then quiet for
// the rest of that hour.
const REFUSED_ALERT = 5
const refused = new Map() // userId -> { n, since, alerted }
function noteRefused(userId, area) {
  const now = Date.now()
  const r = refused.get(userId)
  const cur = r && now - r.since < 60 * 60 * 1000 ? r : { n: 0, since: now, alerted: false }
  cur.n += 1
  refused.set(userId, cur)
  if (cur.n > REFUSED_ALERT && !cur.alerted) {
    cur.alerted = true
    query('SELECT name, email FROM users WHERE id = $1', [userId]).then(({ rows }) => {
      const who = rows[0] ? `${rows[0].name} (${rows[0].email})` : 'An admin'
      return emailMainAdmin(
        'An admin keeps trying parts of VolunTrack they can’t use',
        `<p>${escapeHtml(who)} was refused more than ${REFUSED_ALERT} times in the last hour, most recently for <strong>${escapeHtml(AREAS[area] || area)}</strong>.</p><p>If they need it, tick it for them in Customers → Users → Admin team. If not, check What admins did, or remove them.</p>`,
      )
    }).catch(() => {})
  }
}

export async function adminPermissionGuard(req, res, next) {
  if (!hasDatabase() || req.auth?.role !== 'admin') return next()
  const apiPath = String(req.originalUrl || '').split('?')[0].replace(/^\/api/, '')
  const area = areaForPath(apiPath)
  if (!area) return next()
  try {
    const { permissions } = await adminAccess(req.auth.sub)
    if (permissions.includes(area)) return next()
    noteRefused(req.auth.sub, area)
    return res.status(403).json({ error: 'You don’t have access to this part of the admin panel.', area })
  } catch (error) {
    // Fail closed: an unreadable permission list never opens an area.
    console.error('admin permission check failed:', error.message)
    return res.status(503).json({ error: 'Could not check your access. Try again.' })
  }
}
