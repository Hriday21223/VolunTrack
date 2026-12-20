import { useEffect } from 'react'

// Tells the server an admin is really at the admin panel (#1698): a tap,
// key, scroll or mouse move in the last minute, while the page is showing.
// Background polling never counts. After IDLE_MINUTES (20) with none, the
// server ends their shift at the last activity, so time away isn't paid; when
// it answers that they're no longer checked in, the panel is told
// (voluntrack:checkin-changed) and shows the check-in card again.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const EVERY_MS = 60 * 1000
const INPUTS = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart', 'mousemove']

export function useAdminActive(enabled) {
  useEffect(() => {
    if (!enabled) return undefined
    let lastInput = Date.now()
    let lastSent = 0
    let checkedIn = null
    const send = () => {
      if (document.hidden || Date.now() - lastInput > EVERY_MS) return
      lastSent = Date.now()
      fetch(`${apiUrl}/admin/pay/active`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => {
          if (!d) return
          if (checkedIn !== null && checkedIn !== d.checkedIn) window.dispatchEvent(new Event('voluntrack:checkin-changed'))
          checkedIn = d.checkedIn
        }).catch(() => {})
    }
    const onInput = () => {
      lastInput = Date.now()
      // Back after a while: tell the server now, not at the next minute.
      if (Date.now() - lastSent > EVERY_MS) send()
    }
    // Checking in or out elsewhere on the page resets what we last heard.
    const onChanged = () => { checkedIn = null }
    INPUTS.forEach((e) => window.addEventListener(e, onInput, { passive: true, capture: true }))
    window.addEventListener('voluntrack:checkin-changed', onChanged)
    const t = setInterval(send, EVERY_MS)
    send()
    return () => {
      clearInterval(t)
      INPUTS.forEach((e) => window.removeEventListener(e, onInput, { capture: true }))
      window.removeEventListener('voluntrack:checkin-changed', onChanged)
    }
  }, [enabled])
}
