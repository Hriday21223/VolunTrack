import { useEffect, useState } from 'react'
import { Wrench, X } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { useAuth } from '@/hooks/useAuth.jsx'

// Shown when the backend says it's down for maintenance (#1061): a 503 with
// `maintenance: true`, which src/lib/apiFetch.js turns into a
// 'voluntrack:maintenance' event. While shown, it asks /status/health once a
// minute and goes away by itself as soon as the database answers again.
//
// Also shown when an admin turns on the maintenance switch (#1164,
// GET /settings/maintenance, checked when the app opens): with the admin's
// message, until the switch is off. Admins can still save while it's on, so
// they see a reminder that it's on instead.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const CHECK_EVERY_MS = 60_000

async function switchState() {
  const r = await fetch(`${apiUrl}/settings/maintenance`, { signal: AbortSignal.timeout(20_000) })
  return r.ok ? r.json() : { on: false }
}

export default function MaintenanceNotice() {
  const { user } = useAuth()
  const [down, setDown] = useState(false)
  const [planned, setPlanned] = useState(null) // the switch's message while it's on
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const on = () => setDown(true)
    window.addEventListener('voluntrack:maintenance', on)
    return () => window.removeEventListener('voluntrack:maintenance', on)
  }, [])

  // Once when the app opens: is the switch on?
  useEffect(() => {
    switchState().then((d) => { if (d?.on) setPlanned(d.message || '') }, () => {})
  }, [])

  useEffect(() => {
    if (!down && planned === null) return undefined
    let stopped = false
    const check = async () => {
      try {
        const [health, sw] = await Promise.all([
          fetch(`${apiUrl}/status/health`, { signal: AbortSignal.timeout(20_000) }).then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => null) })),
          switchState().catch(() => null),
        ])
        if (stopped) return
        if (sw) setPlanned(sw.on ? (sw.message || '') : null)
        const dbUp = health.ok && health.d?.checks?.database?.ok !== false
        if (dbUp && sw && !sw.on) { setDown(false); setHidden(false) }
      } catch { /* still down, or offline: keep the notice */ }
    }
    const id = setInterval(check, CHECK_EVERY_MS)
    return () => { stopped = true; clearInterval(id) }
  }, [down, planned])

  if ((!down && planned === null) || hidden) return null
  const isAdmin = user?.role === 'admin'
  const text = planned !== null
    ? (isAdmin ? 'Maintenance mode is on: only admins can save changes. Turn it off in System → Site settings.' : planned || tr('VolunTrack is down for maintenance right now. Some things may not load or save until it is back. Hours you log stay on this device and are sent once it is back.'))
    : tr('VolunTrack is down for maintenance right now. Some things may not load or save until it is back. Hours you log stay on this device and are sent once it is back.')
  return (
    <div role="status" aria-live="polite" className="fixed top-3 left-1/2 -translate-x-1/2 z-[95] w-[30rem] max-w-[calc(100%-2rem)] rounded-2xl border border-amber-300/40 bg-amber-50 dark:bg-[#2a2213] px-4 py-3 text-sm text-amber-900 dark:text-amber-100 shadow-soft flex items-start gap-3">
      <Wrench className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="flex-1">{text}</p>
      <button type="button" onClick={() => setHidden(true)} className="shrink-0 rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10" aria-label={tr('Close')}>
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  )
}
