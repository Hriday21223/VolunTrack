import { query } from './db.js'
import { activityLabel } from './adminActivity.js'

// Account history (#1162): one timeline of what happened to an account, for
// an admin helping its owner. Built from what is already recorded: the
// account row, its sign-in devices, admins' actions on it (admin_activity),
// audit events about it, help chats and reports. Newest first, at most
// MAX_EVENTS. Nothing here is shown to anyone but admins with the Users area.

export const MAX_EVENTS = 150

// Audit events worth showing on a person's timeline, in plain words. Reads
// (rosters, PDFs) are left out: they're about the school, not the account.
const AUDIT_LABELS = {
  'account.email_changed': 'Email address changed',
  'account.deleted': 'Account deleted',
  'account.merged': 'Another account was merged into this one',
  'account.merge_undone': 'An account merge was undone',
  'account.handover_invited': 'Invited to take over a school or organization account',
  'account.handover_accepted': 'Took over a school or organization account',
  'student.added': 'Added to a school by an adviser',
  'student.grade_set': 'Grade changed by an adviser',
  'student.reactivated': 'Made active again by their school',
  'transfer.decided': 'School transfer decided',
  'staff.added': 'Added as school staff',
  'staff.removed': 'Removed from school staff',
  'staff.scope_changed': 'Which students they see was changed',
  'admin.permissions_changed': 'Admin access changed',
  'admin.added': 'Joined the admin team',
  'admin.removed': 'Removed from the admin team',
  'portfolio.changed': 'Portfolio settings changed',
  'emergency_contact.changed': 'Emergency contact changed',
}

const ROLE_WORDS = { admin: 'an admin', school: 'a school admin', school_staff: 'a school co-admin', org: 'an organization', parent: 'a parent', student: 'the student', volunteer: 'a Task Maker' }

// Sorts events newest first and keeps MAX_EVENTS. Pure, for tests.
export function mergeEvents(groups) {
  return groups.flat()
    .filter((e) => e && e.at)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, MAX_EVENTS)
}

export async function historyFor(userId) {
  const id = String(userId)
  const [user, devices, admin, audit, chats, reportsAbout, reportsBy] = await Promise.all([
    query(
      `SELECT created_at, signup_platform, auth_provider, parental_consent_status, parent_consent_requested_at,
              parental_consent_at, legal_accepted_at, paused_at, posting_suspended_at, mfa_required_at, inactive_at
         FROM users WHERE id = $1`,
      [id],
    ),
    query('SELECT label, first_seen, last_seen FROM known_devices WHERE user_id = $1 ORDER BY first_seen DESC LIMIT 30', [id]),
    query(
      `SELECT a.method, a.path, a.created_at, u.name AS admin_name
         FROM admin_activity a LEFT JOIN users u ON u.id = a.admin_id
        WHERE a.method <> 'GET' AND a.status < 400
          AND (a.path LIKE $1 OR a.path LIKE $2)
        ORDER BY a.created_at DESC LIMIT 100`,
      [`/api/admin/users/${id}/%`, `/api/admin/team/unlock-pin/${id}`],
    ),
    query(
      `SELECT action, actor_role, created_at FROM audit_events
        WHERE subject_user_id = $1 AND action = ANY($2::text[])
        ORDER BY created_at DESC LIMIT 100`,
      [id, Object.keys(AUDIT_LABELS)],
    ),
    query('SELECT created_at, status, rating FROM help_chats WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
    query('SELECT created_at, reason, status FROM content_reports WHERE reported_user_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
    query('SELECT created_at, reason FROM content_reports WHERE reporter_id = $1 ORDER BY created_at DESC LIMIT 30', [id]),
  ])
  const u = user.rows[0]
  if (!u) return null
  const platform = { web: 'the website', ios: 'the iPhone app', android: 'the Android app' }[u.signup_platform]
  const ev = (at, kind, text, by = null) => ({ at, kind, text, by })

  const account = [
    ev(u.created_at, 'account', `Account created${platform ? ` on ${platform}` : ''}${u.auth_provider && u.auth_provider !== 'password' ? ` (signs in with ${u.auth_provider === 'sso' ? 'school sign-in' : u.auth_provider})` : ''}`),
    u.parent_consent_requested_at && ev(u.parent_consent_requested_at, 'consent', 'Asked a parent to approve the account (under 13)'),
    u.parental_consent_at && ev(u.parental_consent_at, 'consent', 'A parent approved the account'),
    u.legal_accepted_at && ev(u.legal_accepted_at, 'account', 'Agreed to the Terms and Privacy Policy'),
    u.posting_suspended_at && ev(u.posting_suspended_at, 'admin', 'Posting tasks suspended'),
    u.inactive_at && ev(u.inactive_at, 'account', 'Marked inactive (18 months without signing in)'),
  ]
  const deviceEvents = devices.rows.map((d) => ev(d.first_seen, 'signin', `Signed in on a new device (${d.label || 'unknown device'})`))
  const adminEvents = admin.rows.map((a) => {
    const label = activityLabel(a.method, a.path) || 'An admin changed the account'
    return ev(a.created_at, 'admin', label.replace(/someone’s /, '').replace(/^Emailed someone/, 'Emailed them').replace(/about someone$/, 'about them'), a.admin_name || 'A removed admin')
  })
  const auditEvents = audit.rows.map((a) => ev(a.created_at, 'account', AUDIT_LABELS[a.action], a.actor_role ? `by ${ROLE_WORDS[a.actor_role] || a.actor_role}` : null))
  const chatEvents = chats.rows.map((c) => ev(c.created_at, 'help', `Started a help desk chat${c.status === 'open' ? ' (still open)' : ''}${c.rating === 1 ? ' · rated it helpful' : c.rating === -1 ? ' · rated it not helpful' : ''}`))
  const reportEvents = [
    ...reportsAbout.rows.map((r) => ev(r.created_at, 'report', `One of their tasks was reported (${String(r.reason).replace(/_/g, " ")}) · ${r.status === 'pending' ? 'waiting for a decision' : r.status.replace(/_/g, ' ')}`)),
    ...reportsBy.rows.map((r) => ev(r.created_at, 'report', `Reported a task (${String(r.reason).replace(/_/g, " ")})`)),
  ]
  return {
    lastSeen: devices.rows.reduce((m, d) => (!m || new Date(d.last_seen) > new Date(m) ? d.last_seen : m), null),
    devices: devices.rows.map((d) => ({ label: d.label, firstSeen: d.first_seen, lastSeen: d.last_seen })),
    events: mergeEvents([account, deviceEvents, adminEvents, auditEvents, chatEvents, reportEvents]),
  }
}
