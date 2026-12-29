import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, LogOut, Mail } from 'lucide-react'
import Card from '@/components/Card.jsx'
import SupervisorInbox from '@/pages/SupervisorInbox.jsx'
import { fmtDate } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const KEY = 'voluntrack:supervisor-session'

// Guest supervisor account (#1801), optional: a supervisor who confirms hours
// often signs in with a code emailed to their address (no password) and sees
// every request sent to that address, waiting and answered, in one list.
// Emailed links keep working for everyone else. English only, like the
// sign-off pages.
function readSession() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s?.token && new Date(s.expiresAt) > new Date() ? s : null } catch { return null }
}

const STATUS_WORDS = { approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', superseded: 'Replaced by a newer request', wrong_person: 'Marked “not me”', expired: 'Expired' }

export default function SupervisorAccount() {
  const [session, setSession] = useState(readSession)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [answered, setAnswered] = useState([])

  const post = async (path, body) => {
    const res = await fetch(`${apiUrl}/supervisor-account/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Something went wrong.')
    return data
  }

  const sendCode = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { const d = await post('send-code', { email }); setNote(d.message); setStep('code') } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const verify = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const d = await post('verify', { email, code })
      const s = { token: d.token, email: d.email, expiresAt: d.expiresAt }
      localStorage.setItem(KEY, JSON.stringify(s))
      setSession(s)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const forget = useCallback(() => { localStorage.removeItem(KEY); setSession(null); setStep('email'); setCode('') }, [])
  const signOut = async () => {
    try { await fetch(`${apiUrl}/supervisor-account/sign-out`, { method: 'POST', headers: { 'X-Supervisor-Token': session.token } }) } catch { /* signed out here anyway */ }
    forget()
  }

  const source = useMemo(() => session && {
    loadUrl: `${apiUrl}/supervisor-account/requests`,
    postUrl: `${apiUrl}/supervisor-account/decide`,
    headers: { 'X-Supervisor-Token': session.token },
    bare: true,
    onLoaded: (data, errBody) => {
      if (errBody?.signedOut) forget()
      setAnswered(data?.answered || [])
    },
  }, [session, forget])

  return (
    <div className="min-h-screen px-4 py-8 page-shell text-earth-900 dark:text-earth-100">
      <div className="w-full max-w-2xl mx-auto space-y-4">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-2">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">VolunTrack</span>
        </Link>
        {!session ? (
          <Card padded={false} className="p-6 space-y-3">
            <h1 className="font-display font-bold text-xl">Supervisor sign-in</h1>
            <p className="text-sm text-earth-500 dark:text-earth-400">For supervisors who confirm students’ hours often. We email a code to your address, and you see every request sent to it in one list. No password, and you don’t need this: the links in our emails still work.</p>
            {step === 'email' ? (
              <form onSubmit={sendCode} className="space-y-3">
                <label className="label" htmlFor="sup-email">Your email (the one students sent their hours to)</label>
                <input id="sup-email" type="email" className="input" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
                {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
                <button type="submit" className="btn-primary w-full" disabled={busy}><Mail className="w-4 h-4" /> {busy ? 'Sending…' : 'Email me a code'}</button>
              </form>
            ) : (
              <form onSubmit={verify} className="space-y-3">
                {note && <p className="text-sm">{note}</p>}
                <label className="label" htmlFor="sup-code">6-digit code</label>
                <input id="sup-code" className="input tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
                <button type="submit" className="btn-primary w-full" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
                <button type="button" className="btn-ghost w-full" onClick={() => { setStep('email'); setError('') }}>Use another email or send a new code</button>
              </form>
            )}
          </Card>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-earth-500 dark:text-earth-400">Signed in as <strong>{session.email}</strong></span>
              <button type="button" className="btn-ghost btn-sm" onClick={signOut}><LogOut className="w-4 h-4" /> Sign out</button>
            </div>
            <SupervisorInbox source={source} />
            {answered.length > 0 && (
              <Card padded={false} className="p-6">
                <h2 className="font-display font-semibold text-lg flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-brand-500" /> Already answered</h2>
                <ul className="divide-y divide-earth-100 dark:divide-white/10 mt-2">
                  {answered.map((r) => (
                    <li key={r.id} className="py-2 text-sm">
                      <span className="font-medium">{r.studentName}</span>
                      <span className="block">{r.activity} · <strong>{r.hours}h</strong> · {STATUS_WORDS[r.status] || r.status}{r.respondedAt ? ` ${fmtDate(String(r.respondedAt).slice(0, 10))}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  )
}
