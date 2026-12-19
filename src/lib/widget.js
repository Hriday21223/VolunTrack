import { Capacitor, registerPlugin } from '@capacitor/core'
import { SIGNED_OUT, studentWidget, summaryWidget, watchEvents } from './widgetContent.js'
import { language, tr } from './i18n.js'
import { todayLocal } from '@/utils/date.js'

// Feeds the phone widgets (#519 Android, #1563 iPhone and every account).
// The app hands the native side what to show (widgetContent.js); Android
// keeps it in the app's private SharedPreferences, iOS in the App Group the
// widget extension shares. Nothing leaves the device. A no-op on the website.
const ProgressWidget = registerPlugin('ProgressWidget')
const platform = Capacitor.getPlatform()
const enabled = platform === 'android' || platform === 'ios'
const apiUrl = import.meta.env.VITE_API_URL || '/api'
let last = ''

function send(payload) {
  if (!enabled) return
  const key = JSON.stringify(payload)
  if (key === last) return
  last = key
  ProgressWidget.update(payload).catch(() => {})
}

export function updateStudentWidget({ hours, goal, streak }) {
  send(studentWidget({ hours, goal, streak }, tr))
}

export function updateSignedOutWidget() {
  send(SIGNED_OUT)
}

// Parents, event hosts and admins (#1631): counts from the server,
// asked for when the app opens and when it comes back, at most every few
// minutes.
const MIN_GAP_MS = 5 * 60 * 1000
let lastFetch = 0
let watching = false

export async function refreshAccountWidget({ force = false } = {}) {
  if (!enabled) return
  let token = null
  try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* storage blocked */ }
  if (!token) return
  if (!force && Date.now() - lastFetch < MIN_GAP_MS) return
  lastFetch = Date.now()
  try {
    const res = await fetch(`${apiUrl}/widget?today=${todayLocal()}`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return
    const content = summaryWidget(await res.json(), { today: todayLocal(), locale: language, tr })
    if (content) send(content)
  } catch { /* offline: the widget keeps what it had */ }
}

// The Apple Watch's upcoming events and their sign-up status (#1577),
// iPhone only (Android has no watch app). Same pace as the counts above.
let lastEvents = 0
let lastEventsKey = ''

export async function refreshWatchEvents({ force = false } = {}) {
  if (platform !== 'ios') return
  let token = null
  try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* storage blocked */ }
  if (!token) return
  if (!force && Date.now() - lastEvents < MIN_GAP_MS) return
  lastEvents = Date.now()
  try {
    const res = await fetch(`${apiUrl}/widget/events`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return
    const { events } = await res.json()
    const list = watchEvents(events, { today: todayLocal(), locale: language, tr })
    const key = JSON.stringify(list)
    if (key === lastEventsKey) return
    lastEventsKey = key
    ProgressWidget.events({ events: list }).catch(() => {})
  } catch { /* offline: the watch keeps what it had */ }
}

export function watchAccountWidget({ counts = true } = {}) {
  if (!enabled || watching) return
  watching = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (counts) refreshAccountWidget()
    refreshWatchEvents()
  })
}

export function clearWidget() {
  if (!enabled) return
  last = ''
  lastFetch = 0
  lastEvents = 0
  lastEventsKey = ''
  ProgressWidget.clear().catch(() => {})
}
