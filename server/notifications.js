import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'
import { pushNotification } from './pushNotify.js'
import { parentAlertAllowed } from './parentAlertPrefs.js'

// In-app notifications: the bell in the app header (src/components/
// NotificationBell.jsx, read through server/routes/notifications.js).
//
// notify() is fire-and-forget, like recordAudit(): call it WITHOUT await from
// a request path. It never throws and never rejects, so a failed insert logs
// and is lost rather than turning the action that caused it into a 500.
//
// Entries live NOTIFICATION_RETENTION_DAYS (90). There is no job runner, so
// old rows are pruned opportunistically: the recipient's own on every insert
// (cheap, it's their index), and everyone's on roughly one insert in fifty.

export const NOTIFICATION_RETENTION_DAYS = 90

// Kinds are a closed set so the client can label them (and translate the
// label). Add deliberately, with a label in NotificationBell.jsx.
export const NOTIFICATION_KINDS = new Set([
  // Phone sign-in approval (Dec 22, 2026): "Is this you signing in?"
  'signin_request',
  'signup_approved',
  'signup_rejected',
  'waitlist_spot',
  'new_task',
  'past_volunteer_invite',
  'hours_approved',
  'hours_rejected',
  'hours_reminder',
  // To a student: a supervisor link expired unanswered (#1512).
  'supervisor_link_expired',
  // To a student: the emailed supervisor said it isn't them (#1514).
  'supervisor_wrong_person',
  'friend_joined',
  'parent_cheer',
  // To a student: an adviser or Task Maker praised them (#1838).
  'shoutout',
  'family_goal',
  'child_checked_in',
  'child_checked_out',
  // To a parent: their child's hours were approved or sent back, or the
  // school's deadline is close and they're short (#1803).
  'child_hours_approved', 'child_hours_rejected', 'child_deadline',
  'parent_account_help',
  'parent_ok_request',
  'parent_ok_given',
  'parent_ok_declined',
  'comeback_nudge',
  // VolunTrack's own tips, welcome steps and come-back notices (#1694).
  'tip', 'welcome_step', 'come_back',
  'task_alert',
  // An event you (or your child) signed up for was postponed or moved (#1839).
  'event_rescheduled',
  'deadline_reminder',
  'saved_task_reminder',
  'task_thanks',
  'cohost_added',
  'volunteer_late',
  'volunteer_cancelled_day_of',
  'task_question',
  'task_answer',
  'attendance_nudge', 'sign_reminder', 'club_assignment',
  // The day before an event, jobs still have open spots (#773).
  'jobs_unfilled',
  'log_hours_nudge',
  // To VolunTrack admins: a school or org has a new main admin (#550).
  'account_handover',
  // To a student: someone answered their reference request (#593).
  'reference_received',
  'reference_declined',
  // To a student: the school reviewed a report they sent (#583).
  'report_approved',
  'report_rejected',
  // To a parent: their child met the school's hour requirement (#607).
  'goal_reached',
  'spotlight',
  // To a student who was at an event: rate it (#606).
  'rate_task',
  // Messages with your school (#1174): a new message for the student, or
  // for the school's admins and co-admins.
  'school_message',
  // Event group messages (#1625): a new message in an event you're in.
  'event_message',
  // Monday note for students and event hosts (#1561, server/yourWeek.js).
  'your_week',
  // To admins (#1275): Team chat, the owner's OK, an Inbox conversation
  // handed to you, someone waiting in the help desk, time off, meetings.
  'admin_chat', 'admin_ok_request', 'admin_ok_answer', 'admin_assigned',
  'admin_help_waiting', 'admin_time_off', 'admin_meeting',
  // A new Inbox message and a new report, to admins with that area (#1708).
  'admin_inbox', 'admin_report',
  // Pay for co-admins (#1277): their pay was set, or a payment recorded.
  'admin_pay',
  // The team's to-do list (#1267): a task given to you, or one you made finished.
  'admin_task',
  'admin_mention',
  'admin_help_shift',
])

const LIMITS = { title: 200, body: 500, link: 300 }

const clip = (value, max) => {
  const s = String(value ?? '').trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

// Only in-app paths ("/attendance", "/opportunities?task=…"): never another
// origin, never "//host", so a notification can't send anyone off-site.
export function safeLink(link) {
  const s = String(link ?? '').trim()
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\')) return null
  return clip(s, LIMITS.link)
}

// A student's approved / sent-back hours, copied to each linked parent's bell
// (and push, under Family). The parent's title is in their language; the
// student's own line is the body. Fire-and-forget, never throws.
const PARENT_COPY = {
  hours_approved: ['child_hours_approved', '{name}’s hours were approved'],
  hours_rejected: ['child_hours_rejected', '{name}’s hours were sent back'],
}
export function parentCopyFor(kind, childName, lang, translate) {
  const hit = PARENT_COPY[kind]
  if (!hit) return null
  const first = String(childName || '').trim().split(/\s+/)[0] || translate(lang, 'Your child')
  return { kind: hit[0], title: translate(lang, hit[1], { name: first }) }
}
async function tellParentsOfHours(childId, kind, childTitle) {
  try {
    const { rows } = await query(
      `SELECT p.id, p.language, p.parent_alert_prefs, c.name AS child_name
         FROM parent_child_links k
         JOIN users p ON p.id = k.parent_id AND p.role = 'parent'
         JOIN users c ON c.id = k.child_id AND c.role = 'student'
        WHERE k.child_id = $1`,
      [childId],
    )
    if (rows.length === 0) return
    const { et } = await import('./emailStrings.js')
    for (const p of rows) {
      const copy = parentCopyFor(kind, p.child_name, p.language, et)
      // A parent may have turned this kind off on the family dashboard (#1794).
      if (copy && !parentAlertAllowed(p.parent_alert_prefs, copy.kind)) continue
      if (copy) await notify(p.id, { ...copy, body: childTitle, link: '/parent' })
    }
  } catch (error) {
    console.error('parent hours notice failed:', error.message)
  }
}

/**
 * Adds one notification to a user's bell.
 * @param {string} userId recipient (users.id)
 * @param {{ kind: string, title: string, body?: string, link?: string }} n
 * @returns {Promise<void>} resolves when stored (or skipped); never rejects.
 */
export async function notify(userId, { kind, title, body, link } = {}) {
  try {
    if (!hasDatabase() || !userId || !NOTIFICATION_KINDS.has(kind) || !title) return
    await query(
      `INSERT INTO notifications (id, user_id, kind, title, body, link)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [uid('ntf'), String(userId), kind, clip(title, LIMITS.title), clip(body, LIMITS.body) || null, safeLink(link)],
    )
    // The same notice as a phone or browser push, if they turned one on (#603).
    pushNotification(String(userId), { kind, title: clip(title, LIMITS.title), body: clip(body, LIMITS.body), link: safeLink(link) })
    // Their parents hear about approved and sent-back hours too (#1803).
    if (PARENT_COPY[kind]) tellParentsOfHours(String(userId), kind, clip(title, LIMITS.title))
    await query(
      `DELETE FROM notifications WHERE user_id = $1 AND created_at < now() - interval '${NOTIFICATION_RETENTION_DAYS} days'`,
      [String(userId)],
    )
    if (Math.random() < 0.02) {
      await query(`DELETE FROM notifications WHERE created_at < now() - interval '${NOTIFICATION_RETENTION_DAYS} days'`)
    }
  } catch (error) {
    console.error('notification insert failed:', error.message)
  }
}
