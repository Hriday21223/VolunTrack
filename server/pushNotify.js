// Push for bell notifications (#603). notify() (server/notifications.js)
// calls pushNotification() after storing a bell entry; this sends the same
// title and text to the person's phones (push_devices) and browsers
// (push_subscriptions, the web push the reminders already use), unless they
// turned that kind off (users.push_prefs).
//
// Fire-and-forget like notify(): never throws, and a dead token or
// subscription the push service reports as gone is deleted.
import { query } from './db.js'
import { sendNative, fcmConfigured, apnsConfigured } from './nativePush.js'
import { sendPush, pushConfigured } from './push.js'

// Which switch in Settings → Notifications covers each kind. Kinds not listed
// (admin notices and the like) are bell-only.
export const PUSH_GROUPS = {
  hours: ['hours_approved', 'hours_rejected', 'report_approved', 'report_rejected', 'goal_reached', 'spotlight', 'shoutout', 'reference_received', 'reference_declined',
    // A supervisor's link expired, or they said it isn't them (#1659): about
    // the student's hours, so not muted with the reminders.
    'supervisor_link_expired', 'supervisor_wrong_person'],
  tasks: ['signup_approved', 'signup_rejected', 'event_rescheduled', 'waitlist_spot', 'new_task', 'task_alert', 'saved_task_reminder', 'task_thanks', 'task_answer', 'task_question', 'cohost_added', 'volunteer_late', 'volunteer_cancelled_day_of', 'attendance_nudge', 'sign_reminder', 'log_hours_nudge', 'rate_task', 'friend_joined', 'past_volunteer_invite', 'jobs_unfilled', 'club_assignment'],
  family: ['parent_cheer', 'family_goal', 'parent_ok_request', 'parent_ok_given', 'parent_ok_declined', 'child_checked_in', 'child_checked_out', 'parent_account_help', 'child_hours_approved', 'child_hours_rejected', 'child_deadline'],
  reminders: ['hours_reminder', 'deadline_reminder', 'comeback_nudge', 'your_week'],
  // A school's account handed to you (#1686) is a message about your account.
  messages: ['school_message', 'event_message', 'account_handover'],
  // VolunTrack's own tips and help getting started (#1694, server/appNudges.js).
  tips: ['tip', 'welcome_step', 'come_back'],
  // "Is this you signing in?" (phone sign-in approval): always pushed, it
  // can't be turned off, or the phone would never ask.
  security: ['signin_request'],
  team: ['admin_chat', 'admin_ok_request', 'admin_ok_answer', 'admin_assigned', 'admin_help_waiting', 'admin_time_off', 'admin_meeting', 'admin_pay', 'admin_task', 'admin_mention', 'admin_help_shift', 'admin_inbox', 'admin_report'],
}
export const PUSH_GROUP_NAMES = Object.keys(PUSH_GROUPS)

const GROUP_OF = Object.fromEntries(Object.entries(PUSH_GROUPS).flatMap(([g, kinds]) => kinds.map((k) => [k, g])))

/** Every switch on unless turned off: { hours: true, tasks: true, … }. */
export function cleanPrefs(raw) {
  const out = {}
  for (const g of PUSH_GROUP_NAMES) out[g] = raw?.[g] !== false
  return out
}

export function pushAvailable() {
  return { native: fcmConfigured() || apnsConfigured(), web: pushConfigured() }
}

export async function pushNotification(userId, { kind, title, body, link }) {
  try {
    const group = GROUP_OF[kind]
    if (!group) return
    const { native, web } = pushAvailable()
    if (!native && !web) return
    const { rows: prefRows } = await query('SELECT push_prefs FROM users WHERE id = $1', [userId])
    if (!prefRows[0] || (group !== 'security' && !cleanPrefs(prefRows[0].push_prefs)[group])) return
    const message = { title, body, link: link || '/' }

    if (native) {
      const { rows: devices } = await query('SELECT id, platform, token FROM push_devices WHERE user_id = $1', [userId])
      for (const d of devices) {
        const r = await sendNative(d, message)
        if (r.gone) await query('DELETE FROM push_devices WHERE id = $1', [d.id])
        else if (r.ok) await query('UPDATE push_devices SET last_sent_at = now() WHERE id = $1', [d.id])
        else if (r.error) console.error('native push failed:', r.error)
      }
    }
    if (web) {
      const { rows: subs } = await query('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1', [userId])
      for (const s of subs) {
        const r = await sendPush(s, { title, body, url: link || '/', tag: `vt-${kind}` })
        if (r.gone) await query('DELETE FROM push_subscriptions WHERE id = $1', [s.id])
        else if (r.ok) await query('UPDATE push_subscriptions SET last_sent_at = now() WHERE id = $1', [s.id])
      }
    }
  } catch (error) {
    console.error('push for notification failed:', error.message)
  }
}
