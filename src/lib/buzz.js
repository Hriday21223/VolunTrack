// The buzz for a new bell notification (#1275): a short chime, a vibration on
// phones, a desktop notice when the tab is in the background, and a pop-up in
// the page (NotificationBell shows it). On by default, per device, at
// voluntrack:buzz ('0' = off). The bell remounts with each page, so what has
// been seen is kept here, once per account per page load, plus when this
// device last checked (so news from while the app was closed still shows).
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

// When this device last checked, per account, so notices that came while the
// app was closed (or the page was shut) still drop in when it opens (#1706).
// Only on this device; nothing about it goes to the server.
const SEEN_AT = (userId) => `voluntrack:buzz-seen-at:${userId}`
const MISSED_MAX_MS = 3 * 24 * 60 * 60 * 1000 // older news stays in the bell only

function readSeenAt(userId) {
  try { return Number(localStorage.getItem(SEEN_AT(userId))) || 0 } catch { return 0 }
}
function writeSeenAt(userId, at) {
  try { localStorage.setItem(SEEN_AT(userId), String(at)) } catch { /* private mode */ }
}

/**
 * The unread notifications in `items` that are new since the last check, for
 * this account. The first check after the page loads gives the unread ones
 * that arrived since this device last checked (at most 3 days back), so a
 * notice that came while the app was closed still shows; the very first check
 * on a device only remembers what is there, so it doesn't buzz for old news.
 */
export function freshNotifications(userId, items, now = Date.now()) {
  if (primedFor !== userId) {
    primedFor = userId
    seen.clear()
    const since = readSeenAt(userId)
    writeSeenAt(userId, now)
    const missed = since
      ? items.filter((n) => {
        const at = Date.parse(n.createdAt || '')
        return !n.readAt && at > since && now - at < MISSED_MAX_MS
      })
      : []
    for (const n of items) seen.add(n.id)
    return missed
  }
  writeSeenAt(userId, now)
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
