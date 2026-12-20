import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Camera, MapPin, Mic, Bell, Check, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tr } from '@/lib/i18n.js'
import { isNativeApp } from '@/lib/platform.js'
import { websiteOnlyRole } from '@/lib/appRoles.js'
import { legalVersionFor } from '@/lib/legal.js'
import { permissionsFor, wasAsked, markAsked, currentStatus, askPermission, OPEN_EVENT } from '@/lib/appPermissions.js'

const ITEMS = {
  camera: { icon: Camera, title: tr('Camera'), why: tr('To scan QR codes for check-in and take photos of your proof or a paper hours log.') },
  location: { icon: MapPin, title: tr('Location'), why: tr('To fill in where you volunteered and find events near you. Used only when you ask for it.') },
  microphone: { icon: Mic, title: tr('Microphone'), why: tr('To say what you did on Log Hours instead of typing it. Used only when you tap the mic.') },
  notifications: { icon: Bell, title: tr('Notifications'), why: tr('For your reminders, and when your hours are approved or someone messages you.') },
}

// Pages where a pop-up would get in the way.
const QUIET = /^\/(welcome|kiosk|kiosk-device|events\/kiosk|events\/checkin|terms|privacy|refunds)/

// Phone apps only: after sign-in, one screen asks for what the app can use
// (#1589). Shown once per device; Settings can open it again.
export default function AppPermissionsPrompt() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState({})
  const [busy, setBusy] = useState('')
  const kinds = websiteOnlyRole(user?.role) ? [] : permissionsFor(user?.role)
  const legalOk = user && user.legalVersion === legalVersionFor(user.role)

  useEffect(() => {
    if (!isNativeApp) return undefined
    const show = () => setOpen(true)
    window.addEventListener(OPEN_EVENT, show)
    return () => window.removeEventListener(OPEN_EVENT, show)
  }, [])

  useEffect(() => {
    if (isNativeApp && legalOk && kinds.length && !wasAsked() && !QUIET.test(pathname)) setOpen(true)
  }, [legalOk, kinds.length, pathname])

  useEffect(() => {
    if (!open) return
    let gone = false
    Promise.all(kinds.map(async (k) => [k, await currentStatus(k)])).then((pairs) => {
      if (!gone) setStatus(Object.fromEntries(pairs))
    })
    return () => { gone = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- read once each time it opens
  }, [open])

  if (!isNativeApp || !open || !user || !legalOk) return null

  const ask = async (kind) => {
    setBusy(kind)
    const result = await askPermission(kind).catch(() => 'denied')
    setStatus((s) => ({ ...s, [kind]: result }))
    setBusy('')
    return result
  }

  const allowAll = async () => {
    for (const k of kinds) {
      if (status[k] !== 'granted') await ask(k)
    }
  }

  const close = () => { markAsked(); setOpen(false) }
  const allDone = kinds.every((k) => status[k] === 'granted' || status[k] === 'denied')

  return (
    <div className="fixed inset-0 z-[190] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="app-permissions-title">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-white/10 bg-white dark:bg-[#0f1813] p-5 shadow-soft text-earth-900 dark:text-earth-100">
        <h2 id="app-permissions-title" className="font-display font-semibold text-lg flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-brand-600" aria-hidden="true" />
          {tr('Allow VolunTrack to use these?')}
        </h2>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
          {tr('Your phone will ask you for each one. You can say no, and change it any time in your phone’s settings.')}
        </p>
        <ul className="mt-4 space-y-3">
          {kinds.map((k) => {
            const { icon: Icon, title, why } = ITEMS[k]
            const st = status[k]
            return (
              <li key={k} className="flex items-start gap-3 rounded-xl border border-earth-200 dark:border-white/10 p-3">
                <Icon className="w-5 h-5 mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-earth-500 dark:text-earth-400">{why}</p>
                  {st === 'denied' && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{tr('Not allowed. You can turn it on in your phone’s settings.')}</p>
                  )}
                </div>
                {st === 'granted' ? (
                  <span className="shrink-0 inline-flex items-center gap-1 text-sm font-medium text-brand-700 dark:text-brand-300">
                    <Check className="w-4 h-4" aria-hidden="true" />{tr('Allowed')}
                  </span>
                ) : st !== 'denied' && (
                  <button type="button" className="btn-ghost shrink-0 text-sm" onClick={() => ask(k)} disabled={Boolean(busy)}>
                    {busy === k ? tr('Asking…') : tr('Allow')}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <div className="sticky -bottom-5 -mx-5 -mb-5 mt-5 flex flex-wrap gap-2 border-t border-earth-200 dark:border-white/10 bg-white dark:bg-[#0f1813] px-5 py-4">
          {allDone ? (
            <button type="button" className="btn-primary" onClick={close}>{tr('Done')}</button>
          ) : (
            <>
              <button type="button" className="btn-primary" onClick={allowAll} disabled={Boolean(busy)}>{tr('Allow all')}</button>
              <button type="button" className="btn-ghost" onClick={close} disabled={Boolean(busy)}>{tr('Not now')}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
