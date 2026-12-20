import { useCallback, useEffect, useState } from 'react'
import { Clock, LogIn, LogOut } from 'lucide-react'
import { sinceText } from '@/lib/adminPayText.js'

// Check in / check out for co-admins (#1277), on the desk row at the top of
// the admin panel and on the Pay tab. Checking in needs a 6-digit code emailed
// to the co-admin; checking out is one tap, no code (always shown, greyed
// until they're checked in). The owner checks in the same way (#1623).
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/pay`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
// The desk row and the Pay tab both show this; a change in one tells the other.
const CHANGED = 'voluntrack:checkin-changed'
const tellOthers = () => window.dispatchEvent(new Event(CHANGED))

export default function AdminCheckIn({ onChange, big = false }) {
  const [me, setMe] = useState(null) // { isMain, checkedInAt, codeSentAt }
  const [code, setCode] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [, setTick] = useState(0)

  const load = useCallback(() => {
    if (document.hidden) return
    fetch(`${base}/me`, { headers: headers() }).then((r) => (r.ok ? r.json() : null)).then((x) => {
      if (!x) return
      const last = x.shifts?.[0]
      setMe({
        isMain: x.isMain, checkedInAt: x.summary.checkedInAt, codeSentAt: x.codeSentAt,
        // Checked out for being away (#1698), in the last 12 hours.
        idleEndedAt: !x.summary.checkedInAt && last?.idleEnded && Date.now() - new Date(last.endedAt).getTime() < 12 * 3600e3 ? last.endedAt : null,
        idleMinutes: x.idleMinutes || 20,
      })
      if (x.codeSentAt && !x.summary.checkedInAt) setAsking(true)
    }).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(() => { setTick((n) => n + 1); load() }, 60000)
    document.addEventListener('visibilitychange', load)
    window.addEventListener(CHANGED, load)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', load); window.removeEventListener(CHANGED, load) }
  }, [load])

  if (!me) return null

  const post = async (path, body) => {
    setBusy(true); setMsg(null)
    try {
      const res = await fetch(`${base}${path}`, { method: 'POST', headers: headers(), body: JSON.stringify(body || {}) })
      const x = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg(x.error || 'Something went wrong.'); if (x.expired) setCode(''); return null }
      return x
    } finally { setBusy(false) }
  }
  const sendCode = async () => {
    const x = await post('/checkin/send')
    if (x) { setAsking(true); setMsg(`We emailed you a code. It works for ${x.minutes} minutes.`) }
  }
  const checkIn = async (e) => {
    e.preventDefault()
    const x = await post('/checkin', { code })
    if (x) { setAsking(false); setCode(''); setMsg('You’re checked in. Press Check out when you finish.'); tellOthers(); onChange?.() }
  }
  const checkOut = async () => {
    const x = await post('/checkout')
    if (x) { setMsg(`Checked out after ${sinceText(x.shift.startedAt, new Date(x.shift.endedAt).getTime())}.`); tellOthers(); onChange?.() }
  }

  const btn = big ? 'btn-primary' : 'btn-primary btn-sm py-0.5'
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-testid="check-in">
      {me.checkedInAt ? (
        <>
          <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium" data-testid="checked-in">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Checked in · {sinceText(me.checkedInAt)}
          </span>
          <button type="button" className={`${btn} !bg-red-600 hover:!bg-red-700`} onClick={checkOut} disabled={busy} data-testid="check-out-button">
            <LogOut className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Check out
          </button>
        </>
      ) : asking ? (
        <form onSubmit={checkIn} className="inline-flex flex-wrap items-center gap-2">
          <input className="input py-1 text-sm w-32 tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Code"
            aria-label="Code from your email" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} data-testid="check-in-code" autoFocus />
          <button type="submit" className={btn} disabled={busy || code.length !== 6} data-testid="check-in-submit">Check in</button>
          <button type="button" className="text-xs text-earth-500 hover:underline" onClick={sendCode} disabled={busy}>Send a new code</button>
          <button type="button" className="text-xs text-earth-500 hover:underline" onClick={() => { setAsking(false); setMsg(null) }}>Cancel</button>
        </form>
      ) : (
        <>
          <button type="button" className={btn} onClick={sendCode} disabled={busy} data-testid="check-in-button">
            {big ? <LogIn className="w-4 h-4 inline mr-1" aria-hidden="true" /> : <Clock className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />}Check in
          </button>
          <button type="button" className={`${btn} opacity-50 cursor-not-allowed`} disabled title="Check in first" data-testid="check-out-button">
            <LogOut className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Check out
          </button>
        </>
      )}
      {!me.checkedInAt && me.idleEndedAt && !msg && (
        <span className="basis-full text-xs text-amber-600" data-testid="idle-ended">
          You were checked out at {new Date(me.idleEndedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} after {me.idleMinutes} minutes away. Check in again to keep working.
        </span>
      )}
      {msg && <span role="status" className="basis-full text-xs text-earth-500">{msg}</span>}
    </span>
  )
}
