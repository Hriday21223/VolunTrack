import { useCallback, useEffect, useState } from 'react'
import { Copy, Download, LogOut, Monitor, Smartphone } from 'lucide-react'
import Card from '@/components/Card.jsx'
import UsernameCard from '@/components/UsernameCard.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// "Chrome on macOS" from the server, in the app's language.
const GENERIC = { 'the VolunTrack app': () => tr('the VolunTrack app'), 'a browser': () => tr('a browser'), 'an unknown system': () => tr('an unknown system') }
function deviceName(label) {
  const [browser, system] = String(label || '').split(' on ')
  if (!system) return label
  return tr('{browser} on {system}', { browser: GENERIC[browser]?.() || browser, system: GENERIC[system]?.() || system })
}
const isPhone = (label) => /iOS|Android|VolunTrack app/.test(label || '')

// Devices and data (#886), for every kind of account: sign every other
// device out, and download everything VolunTrack keeps about the account.
export default function AccountDataCard() {
  const { user, refreshUser } = useAuth()
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(null) // 'signout' | 'export'
  const [msg, setMsg] = useState(null) // { text, ok }
  const [devices, setDevices] = useState(null) // "Your devices": where this account signed in

  const loadDevices = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/auth/me/devices`, { headers: auth() })
      const d = await res.json().catch(() => ({}))
      if (res.ok) setDevices(d.devices || [])
    } catch { /* the list is extra; the buttons below still work */ }
  }, [])
  useEffect(() => { loadDevices() }, [loadDevices])

  const signOutOne = async (device) => {
    setBusy(device.id); setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/auth/me/devices/${device.id}/sign-out`, { method: 'POST', headers: auth() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      setDevices((list) => (list || []).filter((x) => x.id !== device.id))
      setMsg({ text: tr('{device} is signed out.', { device: deviceName(device.label) }), ok: true })
    } catch (err) { setMsg({ text: err.message, ok: false }) } finally { setBusy(null) }
  }

  const signOutOthers = async () => {
    setBusy('signout'); setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/auth/me/sign-out-everywhere`, { method: 'POST', headers: auth() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d.token) throw new Error(d.error || tr('Something went wrong. Try again.'))
      // This device keeps going on the fresh token; every other one is out.
      localStorage.setItem('voluntrack:auth_token', d.token)
      await refreshUser?.()
      loadDevices()
      setMsg({ text: tr('Every other device is signed out. You are still signed in here.'), ok: true })
    } catch (err) { setMsg({ text: err.message, ok: false }) } finally { setBusy(null) }
  }

  const download = async () => {
    setBusy('export'); setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/auth/me/export`, { headers: auth() })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || tr('Something went wrong. Try again.')) }
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `voluntrack-data-${todayLocal()}.json`
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      setMsg({ text: tr('Your data is downloading.'), ok: true })
    } catch (err) { setMsg({ text: err.message, ok: false }) } finally { setBusy(null) }
  }

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(user.accountCode); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the code is on screen to copy by hand */ }
  }

  return (
    <Card>
      {user?.accountCode && (
        // Their own short ID (#1158), to quote when asking the help desk.
        <div className="mb-4 pb-4 border-b border-earth-200 dark:border-earth-700">
          <h3 className="font-display font-semibold mb-1">{tr('Your account ID')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-2">{tr('If you ask VolunTrack for help, give them this ID so they can find your account quickly.')}</p>
          <div className="flex items-center gap-2">
            <code className="font-mono text-base font-semibold tracking-wide text-earth-900 dark:text-earth-100 select-all">{user.accountCode}</code>
            <button type="button" onClick={copyCode} className="btn-ghost btn-sm">
              <Copy className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{' '}{copied ? tr('Copied!') : tr('Copy')}
            </button>
          </div>
        </div>
      )}
      <UsernameCard />
      <h3 className="font-display font-semibold mb-1">{tr('Devices and your data')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
        {tr('Left VolunTrack signed in on a shared computer? Sign out every other device from here. We also email you when your account signs in on a new device.')}
      </p>
      {devices && devices.length > 0 && (
        <div className="mb-4">
          <h4 className="text-sm font-semibold mb-2">{tr('Where you’re signed in')}</h4>
          <ul className="divide-y divide-earth-200 dark:divide-earth-700 rounded-lg border border-earth-200 dark:border-earth-700">
            {devices.map((d) => {
              const Icon = isPhone(d.label) ? Smartphone : Monitor
              return (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2">
                  <Icon className="w-4 h-4 text-earth-500 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">
                      {deviceName(d.label)}
                      {d.current && <span className="ml-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{tr('This device')}</span>}
                    </p>
                    <p className="text-xs text-earth-500 dark:text-earth-400">
                      {tr('Last sign-in {date}', { date: new Date(d.lastSeen).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) })}
                    </p>
                  </div>
                  {!d.current && (d.canSignOut
                    ? (
                      <button type="button" onClick={() => signOutOne(d)} disabled={busy !== null} className="btn-ghost btn-sm shrink-0">
                        {busy === d.id ? tr('Signing out…') : tr('Sign out')}
                      </button>
                    )
                    : <span className="text-xs text-earth-500 dark:text-earth-400 max-w-[10rem] text-right">{tr('Use “Sign out of all other devices” for this one.')}</span>)}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={signOutOthers} disabled={busy !== null} className="btn-secondary btn-sm">
          <LogOut className="w-4 h-4 mr-1" aria-hidden="true" />{' '}{busy === 'signout' ? tr('Signing out…') : tr('Sign out of all other devices')}
        </button>
        <button type="button" onClick={download} disabled={busy !== null} className="btn-secondary btn-sm">
          <Download className="w-4 h-4 mr-1" aria-hidden="true" />{' '}{busy === 'export' ? tr('Preparing…') : tr('Download my data')}
        </button>
      </div>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-3">
        {tr('Download my data gives you one file with everything VolunTrack keeps about your account. Passwords, PINs and codes are stored only in scrambled form, so they are not in it.')}
      </p>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`text-sm mt-3 ${msg.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>{msg.text}</p>}
    </Card>
  )
}
