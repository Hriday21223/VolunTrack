// The "Allow VolunTrack to use…" screen in the phone apps (#1589).
//
// Every system prompt here still comes from a tap (CLAUDE.md: never ask for a
// permission at load). Nothing is collected: the camera is opened and closed
// at once, and the location fix is thrown away. Asking only gives the app the
// phone's OK, so the features that need it work on the first try later.
import { isNativeApp } from '@/lib/platform.js'
import { nativePushSupported, enableNativePush } from '@/lib/nativePush.js'
import { nativeNotificationPermission, requestNativeNotificationPermission } from '@/lib/nativeReminders.js'

export const ASKED_KEY = 'voluntrack:app-permissions-asked'
export const OPEN_EVENT = 'voluntrack:app-permissions'

/** Which things this kind of account uses. */
export function permissionsFor(role) {
  const list = []
  if (role && !['parent', 'org'].includes(role)) list.push('camera')
  if (role === 'student' || role === 'volunteer') list.push('location')
  // Say it to log it (#1524) is on Log Hours, students only, and only where
  // the web view can turn speech into text (iPhone; not Android's WebView).
  if (role === 'student' && (window.SpeechRecognition || window.webkitSpeechRecognition)) list.push('microphone')
  if (role) list.push('notifications')
  return list
}

export function wasAsked() {
  try { return Boolean(localStorage.getItem(ASKED_KEY)) } catch { return true }
}

export function markAsked() {
  try { localStorage.setItem(ASKED_KEY, new Date().toISOString()) } catch { /* storage blocked */ }
}

/** Opens the screen again (from Settings). */
export function openAppPermissions() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

/** @returns {Promise<'granted'|'denied'|'unknown'>} without asking. */
export async function currentStatus(kind) {
  if (!isNativeApp) return 'unknown'
  if (kind === 'notifications') {
    const p = await nativeNotificationPermission()
    return p === 'granted' || p === 'denied' ? p : 'unknown'
  }
  try {
    const name = kind === 'location' ? 'geolocation' : kind
    const r = await navigator.permissions?.query({ name })
    if (r?.state === 'granted' || r?.state === 'denied') return r.state
  } catch { /* not every web view can say */ }
  return 'unknown'
}

async function askMedia(constraints) {
  if (!navigator.mediaDevices?.getUserMedia) return 'denied'
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints)
    stream.getTracks().forEach((t) => t.stop())
    return 'granted'
  } catch (e) {
    return e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'granted'
  }
}

function askLocation() {
  if (!navigator.geolocation) return Promise.resolve('denied')
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      // Only "permission denied" means no; a timeout still had the OK.
      (err) => resolve(err?.code === 1 ? 'denied' : 'granted'),
      { timeout: 15000, maximumAge: 600000, enableHighAccuracy: false },
    )
  })
}

async function askNotifications() {
  if (nativePushSupported()) {
    try { await enableNativePush(); return 'granted' } catch { /* fall back to reminders only */ }
  }
  const p = await requestNativeNotificationPermission()
  return p === 'granted' ? 'granted' : 'denied'
}

/** From a tap only. */
export function askPermission(kind) {
  if (kind === 'camera') return askMedia({ video: true })
  if (kind === 'microphone') return askMedia({ audio: true })
  if (kind === 'location') return askLocation()
  return askNotifications()
}
