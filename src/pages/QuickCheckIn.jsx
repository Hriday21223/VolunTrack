import { useEffect, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle, LogIn, LogOut, UserCheck } from 'lucide-react'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'
import { tr } from '@/lib/i18n.js'
import { isNativeApp } from '@/lib/platform.js'
import GuestBadge from '@/components/GuestBadge.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// The phone keeps its check-in (token, name) per task, to check out later.
const KEY = 'voluntrack:quick-checkin'
const read = (taskId) => { try { return JSON.parse(localStorage.getItem(`${KEY}:${taskId}`) || 'null') } catch { return null } }
const save = (taskId, v) => { try { if (v) localStorage.setItem(`${KEY}:${taskId}`, JSON.stringify(v)); else localStorage.removeItem(`${KEY}:${taskId}`) } catch { /* ignore */ } }
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin
const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

async function post(path, body) {
  const res = await fetch(`${apiUrl}/school/public-tasks/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(d.error || tr('Something went wrong.')), d)
  return d
}

// Scanning an event's check-in QR code without being signed in (#1199):
// sign in, or check in with just a name and email (13 or older, no account).
// A phone that checked in this way checks out by scanning again.
export default function QuickCheckIn() {
  const { taskId } = useParams()
  const [params] = useSearchParams()
  const loc = useLocation()
  const code = params.get('c') || ''
  // A phone that scanned the code the kiosk showed after checking in brings
  // the check-in’s token in the hash: read once, then dropped.
  const [[handoff, handoffPin]] = useState(() => { const h = new URLSearchParams(window.location.hash.slice(1)); return [h.get('t'), /^\d{6}$/.test(h.get('p') || '') ? h.get('p') : null] })
  const [mine, setMine] = useState(() => read(taskId))
  const [sentAt, setSentAt] = useState(0)
  const [step, setStep] = useState(handoff ? 'loading' : mine ? (code ? 'checkout' : 'badge') : 'choose')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [adult, setAdult] = useState(false)
  // Their email is checked with an emailed code first (#1210).
  const [emailCode, setEmailCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  useEffect(() => {
    if (!handoff) return
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    post(`${encodeURIComponent(taskId)}/quick-me`, { token: handoff })
      .then((d) => {
        const v = { token: handoff, name: d.name, title: d.title, checkedInAt: d.checkedInAt, badgeCode: d.badgeCode, pin: handoffPin }
        if (d.checkedOutAt) { save(taskId, null); setDone({ state: 'done', name: d.name }); return }
        save(taskId, v); setMine(v); setStep('badge')
      })
      .catch((err) => { setError(err.message); setStep('choose') })
  }, [handoff, handoffPin, taskId])

  const badge = mine?.badgeCode && (
    <div className="mt-6">
      <GuestBadge name={mine.name} title={mine.title} pin={mine.pin} url={`${SITE}/badge/${mine.badgeCode}`} note={tr('You’re checked in. Show this if staff ask.')} />
    </div>
  )

  const sendCode = async (e) => {
    e?.preventDefault()
    setBusy(true); setError('')
    try {
      const d = await post(`${encodeURIComponent(taskId)}/quick-checkin`, { code, name, email, over13: adult })
      // A code sent moments ago still works: the wait counts from then (#1221).
      const t = Date.parse(d.sentAt || '')
      setEmailCode(''); setStep('code'); setSentAt(Number.isFinite(t) ? Math.min(t, Date.now()) : Date.now())
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const checkIn = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const d = await post(`${encodeURIComponent(taskId)}/quick-checkin`, { code, name, email, over13: adult, emailCode })
      const v = { token: d.token, name: d.name, title: d.title, checkedInAt: d.checkedInAt, badgeCode: d.badgeCode, pin: d.pin }
      save(taskId, v); setMine(v)
      setDone({ state: 'checked_in', name: d.name, pin: d.pin, at: d.checkedInAt })
    } catch (err) { setError(err.message); if (err.newCode) setEmailCode('') } finally { setBusy(false) }
  }

  const checkOut = async () => {
    setBusy(true); setError('')
    try {
      const d = await post(`${encodeURIComponent(taskId)}/quick-checkout`, { code, token: mine.token })
      if (d.state === 'checked_out' || d.state === 'done') save(taskId, null)
      setDone({ ...d, name: mine.name })
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const shell = (children) => (
    <div className="min-h-screen bg-[#0d1712] text-white px-4 py-10">
      <div className="max-w-sm mx-auto">{children}</div>
    </div>
  )

  if (done) {
    return shell(
      <div className="text-center">
        {done.state === 'checked_out' || done.state === 'done' ? <LogOut className="w-12 h-12 mx-auto text-emerald-400" /> : <CheckCircle className="w-12 h-12 mx-auto text-emerald-400" />}
        <h1 className="text-2xl font-bold mt-3">
          {done.state === 'checked_out' ? tr('Thanks, {name}! {n} hours sent to the Task Maker to sign.', { name: done.name, n: done.hours })
            : done.state === 'done' ? tr('You’re all done for today.')
              : done.tooSoon ? tr('You checked in at {time}. You can check out 10 minutes after checking in, from {later}.', { time: clock(done.checkedInAt), later: clock(new Date(new Date(done.checkedInAt).getTime() + 10 * 60000).toISOString()) })
                : tr('Welcome, {name}! You’re checked in.', { name: done.name })}
        </h1>
        {done.state === 'checked_in' && !done.tooSoon && (
          <>
            <p className="text-white/70 mt-3">{tr('When you leave, scan the code again with this phone to check out.')}</p>
            {done.pin && !mine?.badgeCode && (
              <div className="mt-5 rounded-xl bg-yellow-400/15 p-4 ring-1 ring-yellow-300/40">
                <p className="text-sm font-semibold uppercase tracking-wide text-yellow-200">{tr('Your check-out PIN')}</p>
                <p className="mt-1 font-mono text-4xl font-bold tracking-[0.3em] text-yellow-300">{done.pin}</p>
              </div>
            )}
            {badge}
            {done.pin && <p className="mt-3 text-sm text-white/80">{tr('Or tap your name on the kiosk and type this PIN.')}</p>}
          </>
        )}
        {(done.state === 'checked_out' || done.state === 'done') && (
          <p className="text-white/70 mt-3">{tr('Once the Task Maker approves your hours, we email you a signed certificate.')}</p>
        )}
      </div>,
    )
  }

  if (step === 'loading') return shell(<p className="text-center text-white/70">{tr('Loading…')}</p>)

  // Their badge, between scans (no code in the address).
  if (step === 'badge') {
    return shell(
      <div className="text-center">
        <h1 className="text-2xl font-bold">{tr('Hi, {name}!', { name: mine.name })}</h1>
        <p className="text-white/70 mt-2">{tr('When you leave, scan the code on the kiosk again with this phone to check out, or tap your name on the kiosk and type your PIN.')}</p>
        {badge}
      </div>,
    )
  }

  if (step === 'checkout') {
    return shell(
      <div className="text-center">
        <UserCheck className="w-12 h-12 mx-auto text-emerald-400" />
        <h1 className="text-2xl font-bold mt-3">{tr('Hi, {name}!', { name: mine.name })}</h1>
        <p className="text-white/70 mt-2">{tr('You checked in at {time}. Leaving now?', { time: clock(mine.checkedInAt) })}</p>
        {error && <p role="alert" className="text-red-300 mt-4">{error}</p>}
        <button type="button" className="mt-6 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={busy} onClick={checkOut}>
          {busy ? tr('Checking out…') : tr('Check me out')}
        </button>
        <button type="button" className="mt-4 text-white/60 underline" onClick={() => { save(taskId, null); setMine(null); setStep('choose') }}>{tr('Not you? Check in someone else')}</button>
        {badge}
      </div>,
    )
  }

  if (step === 'code') {
    return shell(
      <form onSubmit={checkIn}>
        <h1 className="text-2xl font-bold text-center">{tr('Check your email')}</h1>
        <p className="text-white/70 mt-2 mb-5 text-center">{tr('We sent a 6-digit code to {email}. Type it here to check in.', { email })}</p>
        <input type="text" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={6} className="w-full rounded-xl bg-white/10 px-4 py-3 text-center font-mono text-3xl tracking-[0.4em] text-white"
          aria-label={tr('Code from the email')} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} />
        {error && <p role="alert" className="text-red-300 mt-3 text-center">{error}</p>}
        <button type="submit" className="mt-5 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={busy || emailCode.length !== 6}>
          {busy ? tr('Checking in…') : tr('Check me in')}
        </button>
        <div className="mt-4 flex justify-center gap-5 text-white/60">
          <ResendCodeButton sentAt={sentAt} hint={false} busy={busy} className="underline disabled:no-underline disabled:opacity-70" onClick={() => sendCode()} />
          <button type="button" className="underline" onClick={() => { setStep('form'); setError('') }}>{tr('Wrong email? Change it')}</button>
        </div>
        <p className="text-xs text-white/50 mt-3 text-center">{tr('Not there? Check your spam folder. No email on you? Ask the Task Maker.')}</p>
      </form>,
    )
  }

  if (step === 'form') {
    return shell(
      <form onSubmit={sendCode}>
        <h1 className="text-2xl font-bold text-center">{tr('Check in without an account')}</h1>
        <p className="text-white/70 mt-2 mb-5 text-center">{tr('After the event, the Task Maker approves your hours and we email you a signed certificate.')}</p>
        <input type="text" required autoFocus maxLength={80} className="w-full rounded-xl bg-white/10 px-4 py-3 text-lg text-white placeholder:text-white/40" placeholder={tr('Your full name')}
          aria-label={tr('Your full name')} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <input type="email" required className="mt-3 w-full rounded-xl bg-white/10 px-4 py-3 text-lg text-white placeholder:text-white/40" placeholder="name@example.com"
          aria-label={tr('Email')} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <label className="mt-3 flex items-center gap-3">
          <input type="checkbox" className="w-5 h-5" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
          {tr('I’m 13 or older')}
        </label>
        <p className="text-xs text-white/50 mt-1">{tr('Under 13? Ask the Task Maker: they’ll put you on the paper sign-in sheet.')}</p>
        {error && <p role="alert" className="text-red-300 mt-3">{error}</p>}
        <button type="submit" className="mt-5 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={busy || name.trim().length < 2 || !email.includes('@') || !adult}>
          {busy ? tr('Sending…') : tr('Email me a code')}
        </button>
        <p className="text-xs text-white/50 mt-2 text-center">{tr('We email you a code to make sure the address is right, so your certificate reaches you.')}</p>
        <button type="button" className="mt-4 block mx-auto text-white/60 underline" onClick={() => setStep('choose')}>{tr('Back')}</button>
      </form>,
    )
  }

  return shell(
    <div className="text-center">
      <h1 className="text-2xl font-bold">{tr('Check in to this event')}</h1>
      <div className="mt-6 space-y-3 text-left">
        <Link to="/login" state={{ from: loc }} className="flex items-center gap-3 rounded-xl bg-white/10 p-4 hover:bg-white/15">
          <LogIn className="w-6 h-6 shrink-0" aria-hidden="true" />
          <span><span className="block font-semibold">{tr('I have a VolunTrack account')}</span><span className="text-sm text-white/70">{tr('Sign in and your hours go to your profile.')}</span></span>
        </Link>
        <button type="button" className="w-full flex items-center gap-3 rounded-xl bg-emerald-700/60 p-4 text-left hover:bg-emerald-700/80" onClick={() => setStep('form')}>
          <UserCheck className="w-6 h-6 shrink-0" aria-hidden="true" />
          <span><span className="block font-semibold">{tr('No account? Check in with your name')}</span><span className="text-sm text-white/80">{tr('Type your name and email. It takes 30 seconds, and your certificate is emailed to you after the event.')}</span></span>
        </button>
      </div>
    </div>,
  )
}
