// Which child alerts a parent gets (#1794). The notices themselves come from
// #1803 (server/notifications.js, server/deadlineReminders.js); a parent can
// turn each kind off on the family dashboard. Stored in
// users.parent_alert_prefs ({ approved: false, … }); anything missing is on.
// Turning one off stops it in the bell and on the phone (push follows the bell).
// Pure, so tests/parentAlertPrefs.test.js can check it.

export const PARENT_ALERT_KINDS = {
  approved: 'child_hours_approved',
  rejected: 'child_hours_rejected',
  deadline: 'child_deadline',
}
export const PARENT_ALERT_KEYS = Object.keys(PARENT_ALERT_KINDS)

/** Every choice on unless turned off: { approved: true, rejected: true, deadline: true }. */
export function cleanParentAlerts(raw) {
  const out = {}
  for (const k of PARENT_ALERT_KEYS) out[k] = raw?.[k] !== false
  return out
}

/** A request's { alerts: { approved: false } } as a patch to store, or null when it isn't valid. */
export function readParentAlertsPatch(alerts) {
  if (!alerts || typeof alerts !== 'object' || Array.isArray(alerts)) return null
  const patch = {}
  for (const [k, v] of Object.entries(alerts)) {
    if (!PARENT_ALERT_KEYS.includes(k) || typeof v !== 'boolean') return null
    patch[k] = v
  }
  return Object.keys(patch).length ? patch : null
}

/** Whether a notice of this kind may go to a parent with these stored choices. */
export function parentAlertAllowed(raw, kind) {
  const key = PARENT_ALERT_KEYS.find((k) => PARENT_ALERT_KINDS[k] === kind)
  if (!key) return true
  return cleanParentAlerts(raw)[key]
}
