import { Capacitor, registerPlugin } from '@capacitor/core'
import { tr } from '@/lib/i18n.js'

// The live shift timer (#1565). After a QR check-in the phone app shows a
// running clock until check-out: a Live Activity on the iPhone Lock Screen and
// Dynamic Island (App/WidgetBridge.swift ShiftTimerPlugin), and an ongoing
// notification on Android (@capacitor/local-notifications). Check-out ends it
// with how many hours went to the organizer to sign. Everything stays on the
// phone. A no-op on the website.

const platform = Capacitor.getPlatform()
const ShiftTimer = registerPlugin('ShiftTimer')
// Fixed so a new check-in replaces the old notification instead of stacking.
const ANDROID_ID = 1565
const KEY = 'voluntrack:shift-timer'
const PATH = '/attendance'

// Resolves to the module, never to the plugin (see nativeReminders.js).
const loadNotifications = () => import('@capacitor/local-notifications')

const clock = (date) => new Date(date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** The words shown while checked in. Pure, for tests. */
export function shiftStartText({ title, checkedInAt }) {
  return {
    title: String(title || tr('Volunteer shift')).slice(0, 80),
    line: tr('Checked in at {time}', { time: clock(checkedInAt) }),
  }
}

/** The words shown after check-out. Pure, for tests. */
export function shiftEndText({ hours, leftEarly }) {
  if (leftEarly) return tr('Checked out. The Task Maker will review your hours.')
  if (hours == null) return tr('Checked out.')
  return tr(hours === 1 ? '1 hour sent to the organizer to sign.' : '{n} hours sent to the organizer to sign.', { n: hours })
}

const remember = (value) => {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value))
    else localStorage.removeItem(KEY)
  } catch { /* private mode */ }
}

const remembered = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}

/**
 * Start (or restart) the timer for a check-in. Safe to call twice for the
 * same check-in: it only redraws.
 * @param {{ taskId: string|number, title: string, checkedInAt: string }} shift
 */
export async function startShiftTimer({ taskId, title, checkedInAt }) {
  if (platform === 'web' || !checkedInAt) return
  const start = new Date(checkedInAt).getTime()
  if (!Number.isFinite(start)) return
  const prev = remembered()
  if (prev && prev.taskId === String(taskId) && prev.start === start) return
  const text = shiftStartText({ title, checkedInAt })
  remember({ taskId: String(taskId), start })
  try {
    if (platform === 'ios') {
      await ShiftTimer.start({ ...text, startedAt: start, path: PATH, checkedInLabel: tr('Checked in') })
    } else if (platform === 'android') {
      const { LocalNotifications } = await loadNotifications()
      let { display } = await LocalNotifications.checkPermissions()
      // Checking in is the tap that needs it, so this is where to ask.
      if (display !== 'granted' && display !== 'denied') ({ display } = await LocalNotifications.requestPermissions())
      if (display !== 'granted') return
      await LocalNotifications.schedule({
        notifications: [{
          id: ANDROID_ID,
          title: text.title,
          body: `${text.line} · ${tr('Scan the QR code again when you leave.')}`,
          ongoing: true,
          autoCancel: false,
          extra: { path: PATH },
        }],
      })
    }
  } catch { /* a missing timer never gets in the way of checking in */ }
}

/**
 * End the timer after check-out, showing how it went.
 * @param {{ title?: string, hours?: number|null, leftEarly?: object|null }} result
 */
export async function endShiftTimer(result = {}) {
  if (platform === 'web') return
  if (!remembered()) return
  remember(null)
  const line = shiftEndText(result)
  try {
    if (platform === 'ios') {
      await ShiftTimer.end({ line })
    } else if (platform === 'android') {
      const { LocalNotifications } = await loadNotifications()
      await LocalNotifications.cancel({ notifications: [{ id: ANDROID_ID }] })
      if ((await LocalNotifications.checkPermissions()).display !== 'granted') return
      await LocalNotifications.schedule({
        notifications: [{ id: ANDROID_ID, title: String(result.title || tr('Volunteer shift')).slice(0, 80), body: line, extra: { path: PATH } }],
      })
    }
  } catch { /* nothing to undo */ }
}
