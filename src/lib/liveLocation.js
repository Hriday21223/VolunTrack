import { tr } from '@/lib/i18n.js'

// Live location at events (#1629). See server/routes/liveLocation.js and
// server/liveLocation.js for the rules. The phone sends its newest position
// every SEND_EVERY_MS while the page is open; nothing is kept on the device.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
export const SEND_EVERY_MS = 30_000
export const REFRESH_MS = 20_000

export async function liveLocationApi(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('voluntrack:auth_token')
  const res = await fetch(`${apiUrl}/live-location${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new Error(d.error || tr('Something went wrong. Please try again.'))
    e.status = res.status
    e.stop = !!d.stop
    e.reason = d.reason || null
    e.closed = !!d.closed
    throw e
  }
  return d
}

// Watches the phone's position and sends it at most every SEND_EVERY_MS.
// Returns a stop function. onStop(reason) runs when the server says sharing
// has ended (checked out, turned off), onError(message) when the phone can't
// get a position. The system's location prompt comes from the tap that
// called this, never on page load.
export function startSharing(taskId, { onSent, onStop, onError } = {}) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.(tr('This device can’t share its location.'))
    return () => {}
  }
  let lastSent = 0
  let latest = null
  let stopped = false
  let sending = false

  const send = async () => {
    if (stopped || sending || !latest) return
    sending = true
    try {
      await liveLocationApi(`/mine/${encodeURIComponent(taskId)}/point`, { method: 'POST', body: latest })
      lastSent = Date.now()
      onSent?.(new Date())
    } catch (e) {
      if (e.stop) { stop(); onStop?.(e.reason) }
    } finally {
      sending = false
    }
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      latest = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }
      if (Date.now() - lastSent >= SEND_EVERY_MS) send()
    },
    (err) => {
      onError?.(err?.code === 1
        ? tr('Location is turned off for VolunTrack. Turn it on in your phone’s settings to share.')
        : tr('Couldn’t find your location. Check that location services are on.'))
    },
    { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
  )
  // A phone standing still may not report a new position; send the last one again.
  const timer = setInterval(send, SEND_EVERY_MS)

  function stop() {
    if (stopped) return
    stopped = true
    navigator.geolocation.clearWatch(watchId)
    clearInterval(timer)
  }
  return () => {
    stop()
    liveLocationApi(`/mine/${encodeURIComponent(taskId)}/point`, { method: 'DELETE' }).catch(() => {})
  }
}

// "Just now" / "2 min ago" for a point's time.
export function seenAgo(at, now = Date.now()) {
  if (!at) return ''
  const s = Math.max(0, Math.round((now - new Date(at).getTime()) / 1000))
  if (s < 60) return tr('Just now')
  return tr('{n} min ago', { n: Math.round(s / 60) })
}

export const mapsLink = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
