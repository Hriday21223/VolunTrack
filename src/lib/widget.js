import { Capacitor, registerPlugin } from '@capacitor/core'
import { SIGNED_OUT, studentWidget, summaryWidget } from './widgetContent.js'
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

// Parents, advisers, event hosts and organizations: counts from the server,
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
    const res = await fetch(`${apiUrl}/widget`, { headers: { Authorization: `Bearer ${token}` } })
    if (!res.ok) return
    const content = summaryWidget(await res.json(), { today: todayLocal(), locale: language, tr })
    if (content) send(content)
  } catch { /* offline: the widget keeps what it had */ }
}

export function watchAccountWidget() {
  if (!enabled || watching) return
  watching = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshAccountWidget()
  })
}

export function clearWidget() {
  if (!enabled) return
  last = ''
  lastFetch = 0
  ProgressWidget.clear().catch(() => {})
}
