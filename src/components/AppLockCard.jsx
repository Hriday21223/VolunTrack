import { useEffect, useState } from 'react'
import { Lock, LockOpen } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { isNativeApp } from '@/lib/platform.js'
import { appLockOn, setAppLockOn, deviceLockAvailable } from '@/lib/appSession.js'
import { tr } from '@/lib/i18n.js'

// Phone apps only: turn the Face ID / fingerprint / passcode lock off (stay
// signed in, open straight in) or back on. Saved on this phone only.
export default function AppLockCard() {
  const { user } = useAuth()
  const [on, setOn] = useState(appLockOn())
  const [hasLock, setHasLock] = useState(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => { deviceLockAvailable().then(setHasLock) }, [])
  if (!isNativeApp) return null

  const change = async (next) => {
    setBusy(true)
    try { await setAppLockOn(next, user); setOn(next) } finally { setBusy(false) }
  }

  return (
    <Card>
      <h3 className="font-semibold flex items-center gap-2">
        {on ? <Lock className="w-4 h-4" aria-hidden="true" /> : <LockOpen className="w-4 h-4" aria-hidden="true" />}
        {tr('App lock')}
      </h3>
      <p className="text-sm text-earth-400 mt-1">{tr('Ask for Face ID, your fingerprint or your passcode when you open VolunTrack or come back to it.')}</p>
      {!hasLock ? (
        <p className="text-sm text-amber-300 mt-3">{tr('This phone has no Face ID, fingerprint or passcode set up, so the app can’t be locked.')}</p>
      ) : (
        <>
          <p className={`text-sm mt-3 ${on ? 'text-brand-300' : 'text-amber-300'}`} role="status">
            {on ? tr('App lock is on.') : tr('App lock is off: you stay signed in and VolunTrack opens without Face ID. Anyone who picks up your phone can open it as you.')}
          </p>
          <button type="button" className={on ? 'btn-secondary mt-3' : 'btn-primary mt-3'} disabled={busy} onClick={() => change(!on)}>
            {on ? tr('Turn off app lock') : tr('Turn on app lock')}
          </button>
        </>
      )}
    </Card>
  )
}
