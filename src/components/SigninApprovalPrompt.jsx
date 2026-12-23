import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'

const API = import.meta.env.VITE_API_URL || '/api'
const POLL_MS = 5000

function token() {
  try { return localStorage.getItem('voluntrack:auth_token') } catch { return null }
}

async function call(path, init = {}) {
  const res = await fetch(`${API}/auth/phone-approval${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Something went wrong. Try again.'))
  return data
}

// Phone sign-in approval (Dec 22, 2026), the phone app's side: while the app
// is open and showing, it checks every 5 seconds (and when a push arrives)
// for a sign-in waiting for this account, and asks "Is this you signing in?"
// with three numbers. The right number lets the computer in; a wrong one or
// "No, it's not me" turns it down and offers to change the password.
export default function SigninApprovalPrompt() {
  const { user } = useAuth()
  const [request, setRequest] = useState(null)
  const [result, setResult] = useState(null) // 'approved' | 'denied'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const signedIn = Boolean(isNativeApp && user && token())

  const check = useCallback(async () => {
    if (!signedIn || document.visibilityState !== 'visible') return
    try {
      const { request: next } = await call('/pending')
      setRequest((cur) => (cur && next && cur.id === next.id ? cur : next))
      if (next) { setResult(null); setErr('') }
    } catch { /* checked again shortly */ }
  }, [signedIn])

  useEffect(() => {
    if (!signedIn) { setRequest(null); return undefined }
    check()
    const timer = setInterval(check, POLL_MS)
    const onShow = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('voluntrack:notification-arrived', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('voluntrack:notification-arrived', check)
    }
  }, [signedIn, check])

  // A request ends after two minutes; drop it from the screen then.
  useEffect(() => {
    if (!request || result) return undefined
    const left = new Date(request.expiresAt).getTime() - Date.now()
    const timer = setTimeout(() => setRequest(null), Math.max(0, left))
    return () => clearTimeout(timer)
  }, [request, result])

  const answer = async (body) => {
    if (!request) return
    setBusy(true)
    setErr('')
    try {
      const { status } = await call(`/${encodeURIComponent(request.id)}/answer`, { method: 'POST', body: JSON.stringify(body) })
      setResult(status)
      if (status === 'approved') setTimeout(() => { setRequest(null); setResult(null) }, 1800)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!signedIn || !request) return null
  const close = () => { setRequest(null); setResult(null) }

  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="signin-approval-title">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl animate-sheet-up" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
        {result === 'denied' ? (
          <div className="text-center space-y-4" data-testid="signin-denied">
            <ShieldAlert className="w-12 h-12 text-red-500 mx-auto" />
            <h2 id="signin-approval-title" className="text-lg font-bold text-slate-900 dark:text-white">{tr('Sign-in blocked')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{tr('Someone may know your password. Change it now so they can’t try again.')}</p>
            <Link to="/settings?section=security" className="btn-primary w-full py-3" onClick={close}>{tr('Change my password')}</Link>
            <button type="button" className="w-full text-sm text-slate-500 dark:text-slate-400" onClick={close}>{tr('Not now')}</button>
          </div>
        ) : result === 'approved' ? (
          <div className="text-center space-y-3">
            <ShieldCheck className="w-12 h-12 text-emerald-500 mx-auto" />
            <h2 id="signin-approval-title" className="text-lg font-bold text-slate-900 dark:text-white">{tr('Signed in')}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{tr('You can go back to your computer.')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="text-center">
              <h2 id="signin-approval-title" className="text-lg font-bold text-slate-900 dark:text-white">{tr('Is this you signing in?')}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {request.device} · {new Date(request.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </p>
              <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">{tr('Tap the number on your computer screen.')}</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {request.choices.map((n) => (
                <button key={n} type="button" className="btn-secondary py-4 text-2xl font-bold" disabled={busy} onClick={() => answer({ number: n })} data-no-success>
                  {n}
                </button>
              ))}
            </div>
            {err && <p role="alert" className="text-sm text-red-600 dark:text-red-300 text-center">{err}</p>}
            <button type="button" className="w-full rounded-2xl border border-red-300 dark:border-red-500/40 py-3 text-sm font-semibold text-red-700 dark:text-red-300" disabled={busy} onClick={() => answer({ deny: true })} data-no-success>
              {tr('No, it’s not me')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
