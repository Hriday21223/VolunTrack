import { useEffect, useState } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { kioskLockSupported, kioskPlatform, kioskLockStatus, startKioskLock, stopKioskLock, onKioskLockChange } from '@/lib/kioskLock.js'

// On a check-in kiosk in the apps (#1585): offers to lock the device to the
// kiosk and says when it's locked. Leaving the kiosk unpins Android (and ends
// Guided Access the app started on a school-managed iPad); a triple-click
// session ends with a triple-click and its passcode.
export default function KioskLockBar() {
  const [active, setActive] = useState(false)
  const [steps, setSteps] = useState(false)

  useEffect(() => {
    if (!kioskLockSupported) return undefined
    let alive = true
    const read = () => kioskLockStatus().then((s) => { if (alive) setActive(!!s.active) })
    read()
    const off = onKioskLockChange((s) => { setActive(!!s.active); if (s.active) setSteps(false) })
    // Android has no event for pinning: look again every few seconds.
    const timer = kioskPlatform === 'android' ? setInterval(read, 2000) : null
    return () => {
      alive = false
      off()
      if (timer) clearInterval(timer)
      stopKioskLock()
    }
  }, [])

  if (!kioskLockSupported) return null

  const lock = async () => {
    const s = await startKioskLock()
    if (s.active) { setActive(true); setSteps(false); return }
    if (kioskPlatform === 'ios' && s.started === false) { setSteps(true); return }
    // Android: the pin prompt is on screen; if pinning is off, nothing shows.
    setTimeout(async () => {
      const now = await kioskLockStatus()
      setActive(!!now.active)
      if (!now.active) setSteps(true)
    }, 2500)
  }

  if (active) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-500/15 text-emerald-200 text-sm p-3 mb-4">
        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
        {kioskPlatform === 'ios'
          ? tr('Guided Access is on: volunteers can’t leave the kiosk.')
          : tr('This screen is pinned: volunteers can’t leave the kiosk.')}
      </p>
    )
  }

  return (
    <div className="rounded-xl bg-white/10 text-sm p-3 mb-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 min-w-[12rem] text-white/80">{tr('Lock this device to the kiosk so volunteers can’t open other apps.')}</p>
        <button type="button" onClick={lock} className="inline-flex items-center gap-2 rounded-lg bg-white/15 hover:bg-white/25 px-3 py-2 font-semibold">
          <Lock className="w-4 h-4" aria-hidden="true" />{tr('Lock this screen')}
        </button>
      </div>
      {steps && (
        <div className="mt-3 text-white/75 space-y-1">
          {kioskPlatform === 'ios' ? (
            <>
              <p>{tr('1. Turn on Guided Access in Settings → Accessibility → Guided Access, and set a passcode.')}</p>
              <p>{tr('2. Come back here and triple-click the side button (the Home button on older devices), then tap Start.')}</p>
              <p>{tr('To end it, triple-click again and enter the Guided Access passcode.')}</p>
            </>
          ) : (
            <p>{tr('If no “Pin this app?” message appeared, turn on App pinning in Settings → Security → App pinning, then tap Lock this screen again. Exiting the kiosk unpins it.')}</p>
          )}
        </div>
      )}
    </div>
  )
}
