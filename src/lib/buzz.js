// The buzz for a new bell notification (#1275): a short chime, a vibration on
// phones, a desktop notice when the tab is in the background, and a pop-up in
// the page (NotificationBell shows it). On by default, per device, at
// voluntrack:buzz ('0' = off). The bell remounts with each page, so what has
// been seen is kept here, once per account per page load.
import { chime, unlockSound, alertsOn as helpDeskAlertsOn } from '@/lib/helpDeskAlerts.js'

const KEY = 'voluntrack:buzz'
const seen = new Set()
let primedFor = null

export function buzzOn() {
  try { return localStorage.getItem(KEY) !== '0' } catch { return true }
}

export function setBuzzOn(on) {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode */ }
  if (on) {
    unlockSound()
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {})
    }
  }
}

// Browsers keep sound off until the page has been touched once.
if (typeof window !== 'undefined') {
  const wake = () => { unlockSound(); window.removeEventListener('pointerdown', wake); window.removeEventListener('keydown', wake) }
  window.addEventListener('pointerdown', wake)
  window.addEventListener('keydown', wake)
}

/**
 * The unread notifications in `items` that are new since the last check, for
 * this account. The first check after the page loads only remembers what is
 * there, so opening the app doesn't buzz for old news.
 */
export function freshNotifications(userId, items) {
  if (primedFor !== userId) {
    primedFor = userId
    seen.clear()
    for (const n of items) seen.add(n.id)
    return []
  }
  const fresh = items.filter((n) => !seen.has(n.id) && !n.readAt)
  for (const n of items) seen.add(n.id)
  return fresh
}

/** Chime, vibrate and (in a background tab) a desktop notice. */
export function buzz(n, onOpen) {
  if (!buzzOn()) return
  // The help desk already chimes for a new person waiting (helpDeskAlerts).
  if (!(n.kind === 'admin_help_waiting' && helpDeskAlertsOn())) chime()
  try { navigator.vibrate?.([120, 60, 120]) } catch { /* not a phone */ }
  if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const notice = new Notification(n.title, { body: n.body || '', tag: `voluntrack-${n.id}`, icon: '/icons/icon-192.png' })
      notice.onclick = () => { window.focus(); onOpen?.(); notice.close() }
    } catch { /* some browsers only allow notices from a service worker */ }
  }
}
