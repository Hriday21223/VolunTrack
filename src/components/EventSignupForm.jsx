import { useState } from 'react'
import { CheckCircle2, Ticket } from 'lucide-react'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'

// Sign-up for one of our events for schools, in VolunTrack (#1071), on
// /events. We email a ticket (QR code) and a separate check-in PIN. English
// only, like the rest of /events.

const apiUrl = import.meta.env.VITE_API_URL || '/api'

export default function EventSignupForm({ event }) {
  const [form, setForm] = useState({ name: '', email: '', organization: '', role: '' })
  const [captcha, setCaptcha] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [waitlisted, setWaitlisted] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (turnstileEnabled && !captcha) { setError('Please complete the CAPTCHA below.'); return }
    setBusy(true)
    try {
      const res = await fetch(`${apiUrl}/events/one/${encodeURIComponent(event.id)}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, turnstileToken: captcha }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not sign you up. Please try again.')
      setWaitlisted(Boolean(data.waitlisted))
      setDone(data.message || 'You’re signed up. Check your email for your ticket.')
    } catch (err) {
      setError(err.message)
      setCaptcha('')
      setCaptchaKey((k) => k + 1)
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div role="status" className="rounded-2xl bg-white/10 p-5 text-[#EEF3EC] max-w-xl">
        <p className="font-semibold flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-emerald-300" aria-hidden="true" /> {waitlisted ? done : event.mode === 'online' ? 'You’re signed up. Check your email for your own join page.' : done}</p>
        <p className="text-sm text-[#A9C2B4] mt-2">{waitlisted ? 'The email has a link to see your place on the waitlist.' : event.mode === 'online' ? 'It counts down to the start and shows the Join button 10 minutes before.' : 'The email has a QR code to show at check-in and a PIN, in case you can’t show the code.'} Don’t see it? Check your spam folder.</p>
      </div>
    )
  }

  const inputCls = 'w-full rounded-lg bg-white/95 text-[#10241A] px-3 py-2.5 placeholder:text-[#6b7c71] focus:outline-none focus:ring-2 focus:ring-amber-300'
  return (
    <form onSubmit={submit} className="w-full max-w-xl rounded-2xl bg-white/10 p-5 space-y-3" aria-label="Sign up for this event">
      <p className="font-semibold flex items-center gap-2 text-[#EEF3EC]"><Ticket className="w-5 h-5 text-amber-300" aria-hidden="true" /> Save my spot</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="ev-name" className="block text-sm text-[#A9C2B4] mb-1">Your name</label>
          <input id="ev-name" className={inputCls} required maxLength={100} autoComplete="name" value={form.name} onChange={set('name')} />
        </div>
        <div>
          <label htmlFor="ev-email" className="block text-sm text-[#A9C2B4] mb-1">Email</label>
          <input id="ev-email" type="email" className={inputCls} required maxLength={254} autoComplete="email" value={form.email} onChange={set('email')} />
        </div>
        <div>
          <label htmlFor="ev-org" className="block text-sm text-[#A9C2B4] mb-1">School or organization <span className="opacity-70">(optional)</span></label>
          <input id="ev-org" className={inputCls} maxLength={150} autoComplete="organization" value={form.organization} onChange={set('organization')} />
        </div>
        <div>
          <label htmlFor="ev-role" className="block text-sm text-[#A9C2B4] mb-1">Your role <span className="opacity-70">(optional)</span></label>
          <select id="ev-role" className={inputCls} value={form.role} onChange={set('role')}>
            <option value="">Choose…</option>
            {(event.roles || []).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
      </div>
      {turnstileEnabled && <Turnstile key={captchaKey} onVerify={setCaptcha} action="event_signup" />}
      {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
      {event.full && <p className="text-sm text-amber-200">This event is full. Sign up to join the waitlist: if a spot opens, we’ll email you your ticket.</p>}
      <button type="submit" disabled={busy} className="btn-primary px-6 py-3 text-base">{busy ? 'Signing you up…' : event.full ? 'Join the waitlist' : 'Sign me up'}</button>
      {event.spotsLeft != null && !event.full && <p className="text-sm text-amber-200">{event.spotsLeft === 1 ? 'Only 1 spot left.' : `${event.spotsLeft} spots left.`}</p>}
      <p className="text-xs text-[#A9C2B4]">Free. We email your {event.mode === 'online' ? 'join page' : 'ticket and check-in PIN'}, and use your details only for this event. We delete them 90 days after it.</p>
    </form>
  )
}
