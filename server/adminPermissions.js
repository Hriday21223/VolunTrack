import { query, hasDatabase } from './db.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { et } from './emailStrings.js'
import { languageForEmail } from './adminEmailLang.js'
import { escapeHtml } from './html.js'
import { MAX_SHIFT_HOURS, IDLE_MINUTES } from './adminPay.js'
import { isMainAdminEmail } from './mainAdmin.js'
import { recordAudit, AUDIT } from './audit.js'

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
  // #1833: a student's hours, admin notes, account history and the audit
  // trail. Without it, Find a user still finds and helps a student's account
  // (reset, two-step, pause) but shows none of their data, unless the main
  // admin lends that one student for a while (admin_student_grants).
  student_data: 'Student data (hours, notes, account history, audit trail)',
}
export const AREA_IDS = Object.keys(AREAS)

// Ready-made sets of areas for a co-admin (#1235), offered when inviting or
// editing one. Only a shortcut: the ticks saved are what count.
export const PRESETS = [
  { id: 'support', label: 'Support', areas: ['inbox', 'users', 'reviews', 'reports', 'student_data'] },
  // Help desk and account lookup, no student data by default (#1833).
  { id: 'support_agent', label: 'Support agent', areas: ['inbox', 'users'] },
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
export const EVERY_ADMIN_TABS = ['today', 'search', 'chat', 'calendar', 'help-desk', 'pay', 'tasks', 'access']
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
  [/^\/settings\/(email|office-hours|maintenance|early-access)/, 'settings'],
  // Global kill switch for optional features (#1832).
  [/^\/admin\/features(\/|$)/, 'settings'],
  // Email waitlist for launch news (#1805).
  [/^\/admin\/waitlist(\/|$)/, 'settings'],
  [/^\/parent\/admin/, 'settings'],
  [/^\/stats\/admin/, 'users'],
  [/^\/admin\/users/, 'users'],
  // Verified partner nonprofits (#1801): the admin approves or removes the badge.
  [/^\/partner-verification\/admin/, 'users'],
  // The whole audit trail (#1223); schools and orgs read their own, unguarded.
  [/^\/audit(\/|$)/, 'users'],
  [/^\/admin\/test-accounts/, 'test_accounts'],
  [/^\/status\/routes/, 'api'],
]

// Co-admins must be checked in (Admin → Pay, #1277) to use the admin panel
// (#1696), so the time they work is the time they're paid for. Every area
// above needs it, and so do these every-admin pages. Today (where they check
// in), Pay (their own time), Team chat, the desk and the bell badges don't.
const CHECKIN_PATHS = [
  /^\/admin\/search(\/|$)/,
  /^\/admin\/meetings(\/|$)/,
  /^\/admin\/tasks(\/|$)/,
  /^\/admin\/roster(\/|$)/,
  /^\/help-desk\/admin(?!\/(attention|count)(\/|$))/,
]
// The admin pages a co-admin can open before checking in (sent to the panel
// by /admin/team/me).
export const CHECKIN_FREE_TABS = ['today', 'pay', 'chat', 'access']
export const CHECK_IN_FIRST = `Check in first. Co-admins check in on Today (or Pay) before using this part of the admin panel, so your time counts toward your pay. After ${IDLE_MINUTES} minutes away you're checked out.`

export function needsCheckInPath(apiPath) {
  return areaForPath(apiPath) !== null || CHECKIN_PATHS.some((re) => re.test(apiPath))
}

// Is this admin checked in right now? A shift older than the 12-hour limit,
// or with no activity for IDLE_MINUTES (#1698), counts as ended, as the Pay
// tab ends it. Cached briefly; forgetCheckIn() on check in and out.
const checkInCache = new Map()
export async function isCheckedIn(userId) {
  const hit = checkInCache.get(userId)
  if (hit && Date.now() - hit.at < 15 * 1000) return hit.value
  const { rows } = await query(
    `SELECT 1 FROM admin_shifts WHERE user_id = $1 AND ended_at IS NULL AND started_at > now() - make_interval(hours => $2)
        AND (last_seen_at IS NULL OR last_seen_at > now() - make_interval(mins => $3))`,
    [userId, MAX_SHIFT_HOURS, IDLE_MINUTES],
  )
  const value = rows.length > 0
  checkInCache.set(userId, { value, at: Date.now() })
  return value
}
export function forgetCheckIn(userId) { checkInCache.delete(userId) }

// Admin paths that show one person's own data (#1833). Besides their area,
// they need Student data when the person is a student, or a lent grant for
// that student. `/audit` needs it outright unless it's about one person.
const STUDENT_DATA_PATHS = [
  /^\/admin\/users\/([^/]+)\/(history|notes(\/[^/]+)?|merge(\/preview)?|merges)$/,
]
export const STUDENT_DATA_REFUSED = 'This shows a student’s data, which your access doesn’t include. Ask the main admin to lend you this student for a while.'

/** { id } (id may be null) when the path shows one person's data, else null. */
export function studentDataTarget(apiPath, q = {}) {
  for (const re of STUDENT_DATA_PATHS) {
    const m = re.exec(apiPath)
    if (m && !['lists', 'export', 'merges'].includes(m[1])) return { id: decodeURIComponent(m[1]) }
  }
  if (/^\/audit\/?$/.test(apiPath)) return { id: q?.personId ? String(q.personId) : null }
  return null
}

/**
 * May this admin (who lacks the Student data area) see this person's data?
 * Yes for someone who isn't a student, or while a grant for them lasts.
 * { ok, grant } — grant is the grant id that allowed it, for the audit trail.
 */
export async function studentDataAllowed(adminId, personId) {
  if (!personId) return { ok: false }
  const { rows: [u] } = await query('SELECT role FROM users WHERE id = $1', [personId])
  if (!u) return { ok: true } // the route answers 404
  if (u.role !== 'student') return { ok: true }
  const { rows: [g] } = await query(
    'SELECT id FROM admin_student_grants WHERE admin_id = $1 AND student_id = $2 AND expires_at > now() ORDER BY expires_at DESC LIMIT 1',
    [adminId, personId],
  )
  return g ? { ok: true, grant: g.id } : { ok: false }
}

/** For routes that show an account summary: may this admin see the person's data? */
export async function canSeeStudentData(adminId, personId) {
  const { permissions } = await adminAccess(adminId)
  if (permissions.includes('student_data')) return true
  return (await studentDataAllowed(adminId, personId)).ok
}

/** An account summary without a student's data (hours, entries, grade). */
export function withoutStudentData(summary) {
  if (!summary || summary.role !== 'student') return summary
  return { ...summary, hours: null, entries: null, grade: null, studentDataHidden: true }
}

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
    const isMain = isMainAdminEmail(row.email)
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
// removed, or keeps trying areas they can't use, and other notices for the
// owner. Pass a builder, lang => ({ subject, html }), and it's written in the
// main admin's own language (users.language, English if unset), with the
// footer in that language too. Never awaited by callers that answer a request.
export async function emailMainAdmin(subjectOrBuild, html) {
  const to = mainEmail()
  if (!to || to.endsWith('@test.com')) return
  let message = { subject: subjectOrBuild, html }
  if (typeof subjectOrBuild === 'function') {
    const lang = await languageForEmail(to)
    const built = subjectOrBuild(lang)
    message = { subject: built.subject, html: `${built.html}${emailFooterHtml(lang)}` }
  }
  await sendEmail({ to, ...message }).catch((e) => console.error('main admin email failed:', e.message))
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
      const who = rows[0] ? `${rows[0].name} (${rows[0].email})` : null
      return emailMainAdmin((lang) => ({
        subject: et(lang, 'An admin keeps trying parts of VolunTrack they can’t use'),
        html: `<p>${et(lang, '{who} was refused more than {n} times in the last hour, most recently for {area}.', { who: escapeHtml(who || et(lang, 'An admin')), n: REFUSED_ALERT, area: `<strong>${escapeHtml(AREAS[area] || area)}</strong>` })}</p><p>${et(lang, 'If they need it, tick it for them in Customers → Users → Admin team. If not, check What admins did, or remove them.')}</p>`,
      }))
    }).catch(() => {})
  }
}

export async function adminPermissionGuard(req, res, next) {
  if (!hasDatabase() || req.auth?.role !== 'admin') return next()
  const apiPath = String(req.originalUrl || '').split('?')[0].replace(/^\/api/, '')
  const area = areaForPath(apiPath)
  if (!area && !needsCheckInPath(apiPath)) return next()
  try {
    const { isMain, permissions } = await adminAccess(req.auth.sub)
    if (area && !permissions.includes(area)) {
      noteRefused(req.auth.sub, area)
      return res.status(403).json({ error: 'You don’t have access to this part of the admin panel.', area })
    }
    const target = studentDataTarget(apiPath, req.query)
    if (target && !permissions.includes('student_data')) {
      const seen = await studentDataAllowed(req.auth.sub, target.id)
      if (!seen.ok) {
        noteRefused(req.auth.sub, 'student_data')
        return res.status(403).json({ error: STUDENT_DATA_REFUSED, area: 'student_data', needsStudentGrant: true })
      }
      if (seen.grant) recordAudit(req, { action: AUDIT.STUDENT_DATA_VIEWED, subjectUserId: target.id, meta: { grant: seen.grant, path: apiPath } })
    }
    if (isMain || await isCheckedIn(req.auth.sub)) return next()
    return res.status(403).json({ error: CHECK_IN_FIRST, needsCheckIn: true })
  } catch (error) {
    // Fail closed: an unreadable permission list never opens an area.
    console.error('admin permission check failed:', error.message)
    return res.status(503).json({ error: 'Could not check your access. Try again.' })
  }
}
