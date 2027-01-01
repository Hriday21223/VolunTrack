import { useCallback, useEffect, useRef, useState } from 'react'
import { whenIntroDone } from '@/lib/appIntro.js'
import { Lock } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { SESSION_KEY } from '@/hooks/useAuth.jsx'
import {
  loadKeptSession, unlockWithDevice, restoreSession, dropUnkeptSession, clearKeptSession, deviceLockAvailable,
  sessionThatSurvivesUpdate, appLockOn,
} from '@/lib/appSession.js'
import { tr } from '@/lib/i18n.js'
import PictureUnlock from '@/components/PictureUnlock.jsx'

// Leaving the app locks it (#1637): coming back asks for Face ID / Touch ID /
// fingerprint or the phone's passcode. The few seconds of grace cover a pulled-
// down notification or Control Centre, which also pause the app.
const RELOCK_AFTER_MS = 10 * 1000
const UNLOCK_FAILED = 'Couldn’t confirm it’s you. Try again, or sign out.'

/**
 * The apps' "Keep me signed in" gate (src/lib/appSession.js). On launch, a
 * kept session is restored only after Face ID / fingerprint / passcode — the
 * app isn't rendered until then, so nothing signed-in loads behind the lock.
 * Leaving the app (any signed-in session, kept or not, on a phone with a
 * lock) and coming back more than a few seconds later locks it again. On the
 * website this renders its children and nothing else.
 */
export default function AppLock({ children }) {
  const [phase, setPhase] = useState(isNativeApp ? 'starting' : 'open') // starting | locked | open
  const [relocked, setRelocked] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [pictures, setPictures] = useState(false)
  const kept = useRef(null)
  const keepIt = useRef(true)
  const backgroundedAt = useRef(0)

  const unlock = useCallback(async () => {
    setErr('')
    setBusy(true)
    try {
      await unlockWithDevice()
      if (kept.current && phase !== 'open') restoreSession(kept.current, SESSION_KEY, { keep: keepIt.current })
      setPictures(false)
      setRelocked(false)
      setPhase('open')
    } catch {
      setErr(UNLOCK_FAILED)
    } finally {
      setBusy(false)
    }
  }, [phase])

  // Launch: restore a kept session behind the device check, or end an unkept one.
  useEffect(() => {
    if (!isNativeApp) return
    let live = true
    ;(async () => {
      const session = await loadKeptSession()
      // Always run it, so this build is recorded for the next launch.
      const carried = await sessionThatSurvivesUpdate(SESSION_KEY)
      if (!live) return
      // App lock turned off on this phone: stay signed in, no Face ID.
      if (!appLockOn()) {
        if (session) restoreSession(session, SESSION_KEY)
        setPhase('open')
        return
      }
      if (session) { kept.current = session; setPhase('locked'); return }
      if (carried) {
        // An update (or a lost secure copy) never signs anyone out. Still ask
        // for Face ID / passcode first when the phone has a lock.
        kept.current = carried.session
        keepIt.current = carried.wasKept
        if (await deviceLockAvailable()) { if (live) setPhase('locked') }
        else if (live) setPhase('open')
        return
      }
      dropUnkeptSession(SESSION_KEY)
      setPhase('open')
    })()
    return () => { live = false }
  }, [])

  // Ask straight away rather than making them tap Unlock first, once the
  // opening logo animation has finished (#1669).
  const asked = useRef(false)
  useEffect(() => {
    if (phase !== 'locked' || asked.current) return undefined
    let live = true
    whenIntroDone().then(() => {
      if (!live || asked.current) return
      asked.current = true
      unlock()
    })
    return () => { live = false }
  }, [phase, unlock])

  // Re-lock after time away.
  useEffect(() => {
    if (!isNativeApp) return
    let handle
    import('@capacitor/app').then(({ App }) =>
      App.addListener('appStateChange', async ({ isActive }) => {
        if (!isActive) { backgroundedAt.current = Date.now(); return }
        if (!backgroundedAt.current || Date.now() - backgroundedAt.current < RELOCK_AFTER_MS) return
        // Consume the timestamp before asking. Capacitor reports "inactive"
        // only on onStop but "active" on every onResume, and the system
        // prompt is translucent — it pauses the app without stopping it. Left
        // set, the return from the prompt (cancelled or passed) read as
        // another long absence and asked again, forever.
        backgroundedAt.current = 0
        if (!appLockOn()) return
        // Any signed-in session, not only a kept one, on a phone that has a lock.
        const signedIn = Boolean(localStorage.getItem('voluntrack:auth_token')) || Boolean(await loadKeptSession())
        if (!signedIn || !(await deviceLockAvailable())) return
        setErr('')
        setPictures(false)
        setRelocked(true)
        unlockWithDevice().then(() => setRelocked(false)).catch(() => setErr(UNLOCK_FAILED))
      })).then((h) => { handle = h })
    return () => { handle?.remove() }
  }, [])

  // The picture key instead of Face ID / passcode, for an account that has one.
  // At launch the session is the kept one, not yet restored.
  const lockedSession = () => {
    if (phase !== 'open') return kept.current
    try { return { token: localStorage.getItem('voluntrack:auth_token'), user: JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } } catch { return null }
  }
  const pictureUnlocked = () => {
    if (kept.current && phase !== 'open') restoreSession(kept.current, SESSION_KEY, { keep: keepIt.current })
    setPictures(false)
    setErr('')
    setRelocked(false)
    setPhase('open')
  }

  const signOut = async () => {
    await clearKeptSession()
    dropUnkeptSession(SESSION_KEY)
    // A full reload so every provider starts signed out.
    window.location.replace('/')
  }

  if (phase === 'starting') return <div className="min-h-screen bg-[#071117]" />

  const session = phase === 'locked' || relocked ? lockedSession() : null
  const lockScreen = (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-y-auto bg-[#071117] px-8 text-center text-earth-100">
      <img src={`${import.meta.env.BASE_URL}app-icon.png`} alt="" className="h-20 w-20 rounded-2xl" />
      <div className="mt-6 flex items-center gap-2 text-lg font-semibold">
        <Lock className="h-5 w-5" />{' '}{tr('VolunTrack is locked')}
      </div>
      <p className="mt-2 text-sm text-earth-400">{tr('Use Face ID, your fingerprint or your passcode to continue.')}</p>
      {err && <p className="mt-4 text-sm text-rose-300">{err}</p>}
      <button type="button" onClick={unlock} disabled={busy} className="btn-primary mt-8 w-full max-w-xs py-3">
        {busy ? tr('Waiting…') : tr('Unlock')}
      </button>
      {session?.token && session.user?.hasPictureKey && (pictures ? (
        <div className="mt-6 w-full max-w-xs">
          <PictureUnlock token={session.token} onUnlocked={pictureUnlocked} onSignOut={signOut} />
        </div>
      ) : (
        <button type="button" onClick={() => { setErr(''); setPictures(true) }} disabled={busy} className="btn-ghost mt-3 w-full max-w-xs">
          {tr('Use my picture key instead')}
        </button>
      ))}
      <button type="button" onClick={signOut} className="mt-4 text-sm text-earth-400 underline">
        {tr('Sign out instead')}
      </button>
    </div>
  )

  if (phase === 'locked') return lockScreen
  return (
    <>
      {children}
      {relocked && lockScreen}
    </>
  )
}
