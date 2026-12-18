import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { Search, CheckCircle2, XCircle, ScanLine, Delete, Lock } from 'lucide-react'
import KioskLockBar from '@/components/KioskLockBar.jsx'

// /events/kiosk/:id (#1087): a self check-in tablet at the door of one of our
// in-person events for schools, like the Task Maker kiosk (#668). An admin
// opens it on their signed-in tablet and sets a 4-digit staff code (kept on
// this device only). Attendees find their name and type the 6-digit PIN from
// their ticket email, or show their ticket QR code to the camera. Names show
// as first name + last initial. Leaving the kiosk needs the staff code, so an
// attendee can't get into the admin panel. English only, like /events.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const CODE_KEY = 'voluntrack:event-kiosk-code'

const shortName = (name) => {
  const parts = String(name || '').trim().split(/\s+/)
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0] || ''
}

function useWakeLock() {
  useEffect(() => {
    let lock = null
    const take = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen') } catch { /* fine */ } }
    take()
    document.addEventListener('visibilitychange', take)
    return () => { document.removeEventListener('visibilitychange', take); lock?.release?.().catch(() => {}) }
  }, [])
}

function Keypad({ length, value, onChange, onDone, masked = false }) {
  const press = (d) => {
    const next = (value + d).slice(0, length)
    onChange(next)
    if (next.length === length) onDone(next)
  }
  return (
    <div className="max-w-xs mx-auto">
      <div className="flex justify-center gap-2 mb-5" aria-live="polite">
        {Array.from({ length }).map((_, i) => (
          <span key={i} className="w-10 h-12 rounded-xl bg-white/10 grid place-items-center text-2xl font-bold">{value[i] ? (masked ? '•' : value[i]) : ''}</span>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" onClick={() => press(d)} className="rounded-2xl bg-white/10 hover:bg-white/20 py-4 text-2xl font-semibold">{d}</button>
        ))}
        <span />
        <button type="button" onClick={() => press('0')} className="rounded-2xl bg-white/10 hover:bg-white/20 py-4 text-2xl font-semibold">0</button>
        <button type="button" onClick={() => onChange(value.slice(0, -1))} className="rounded-2xl bg-white/5 hover:bg-white/15 py-4 grid place-items-center" aria-label="Delete"><Delete className="w-6 h-6" /></button>
      </div>
    </div>
  )
}

function FrontCamera({ onCode, onError }) {
  const last = useRef({ text: '', at: 0 })
  useEffect(() => {
    let scanner = null
    let cancelled = false
    ;(async () => {
      try {
        const cams = await Html5Qrcode.getCameras().catch(() => [])
        if (cancelled) return
        if (!cams.length) { onError('This tablet has no camera. Find your name instead.'); return }
        scanner = new Html5Qrcode('kiosk-reader')
        // The screen faces the attendee, so the front camera.
        await scanner.start({ facingMode: 'user' }, { fps: 10, qrbox: { width: 260, height: 260 } }, (text) => {
          const now = Date.now()
          if (text === last.current.text && now - last.current.at < 4000) return
          last.current = { text, at: now }
          onCode(text)
        }, () => {})
        if (cancelled) scanner.stop().catch(() => {})
      } catch {
        onError('The camera didn’t start. Find your name instead.')
      }
    })()
    return () => { cancelled = true; if (scanner) scanner.stop().then(() => scanner.clear()).catch(() => {}) }
  }, [onCode, onError])
  return <div id="kiosk-reader" className="w-full max-w-md mx-auto overflow-hidden rounded-2xl bg-black [&_video]:!w-full [&_video]:!h-auto" />
}

export default function EventKiosk() {
  useWakeLock()
  const { id } = useParams()
  const nav = useNavigate()
  const base = `${apiUrl}/events/admin/${encodeURIComponent(id)}`
  const [staffCode, setStaffCode] = useState(() => { try { return sessionStorage.getItem(`${CODE_KEY}:${id}`) || '' } catch { return '' } })
  const [newCode, setNewCode] = useState('')
  const [ev, setEv] = useState(null)
  const [regs, setRegs] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [who, setWho] = useState(null)
  const [pin, setPin] = useState('')
  const [scan, setScan] = useState(false)
  const [scanError, setScanError] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { ok, title, detail }
  const [exiting, setExiting] = useState(false)
  const [exitCode, setExitCode] = useState('')
  const resetTimer = useRef(null)

  const load = useCallback(async () => {
    try {
      const [er, rr] = await Promise.all([fetch(base, { headers: headers() }), fetch(`${base}/registrations`, { headers: headers() })])
      const ed = await er.json().catch(() => ({}))
      const rd = await rr.json().catch(() => ({}))
      if (!er.ok) throw new Error(ed.error || 'Could not open the kiosk.')
      if (!rr.ok) throw new Error(rd.error || 'Could not load the list.')
      setEv(ed.event)
      setRegs(rd.registrations || [])
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [base])

  useEffect(() => {
    if (!staffCode) return undefined
    load()
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [staffCode, load])

  // Back to the start screen after a result, so the next person starts fresh.
  const finish = useCallback((ok, title, detail = '') => {
    setResult({ ok, title, detail })
    setWho(null)
    setPin('')
    setQ('')
    setScan(false)
    clearTimeout(resetTimer.current)
    resetTimer.current = setTimeout(() => setResult(null), ok ? 4000 : 5000)
    load()
  }, [load])

  const people = useMemo(() => (regs || []).filter((r) => r.status !== 'waitlisted'), [regs])
  const waiting = useMemo(() => {
    const term = q.trim().toLowerCase()
    return people
      .filter((r) => !r.checkedInAt)
      .filter((r) => !term || String(r.name).toLowerCase().split(/\s+/).some((w) => w.startsWith(term)) || String(r.name).toLowerCase().startsWith(term))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
  }, [people, q])
  const inCount = people.filter((r) => r.checkedInAt).length

  const submitPin = async (value) => {
    if (!who) return
    setBusy(true)
    try {
      const r = await fetch(`${base}/checkin/pin`, { method: 'POST', headers: headers(), body: JSON.stringify({ registrationId: who.id, pin: value }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) {
        setPin('')
        if (r.status === 423) return finish(false, 'Please see a staff member', 'Too many wrong PINs for this name.')
        throw new Error(d.error || 'That didn’t work. Try again.')
      }
      finish(true, `Welcome, ${shortName(d.registration.name).split(' ')[0]}!`, d.registration.already ? 'You were already checked in.' : 'You’re checked in. Enjoy the session.')
    } catch (e) {
      setResult({ ok: false, title: 'Not checked in', detail: e.message })
      clearTimeout(resetTimer.current)
      resetTimer.current = setTimeout(() => setResult(null), 4000)
    } finally {
      setBusy(false)
    }
  }

  const onScan = useCallback(async (code) => {
    try {
      const r = await fetch(`${base}/checkin/scan`, { method: 'POST', headers: headers(), body: JSON.stringify({ code }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'That ticket didn’t work.')
      finish(true, `Welcome, ${shortName(d.registration.name).split(' ')[0]}!`, d.registration.already ? 'You were already checked in.' : 'You’re checked in. Enjoy the session.')
    } catch (e) {
      finish(false, 'Not checked in', e.message)
    }
  }, [base, finish])
  const onScanError = useCallback((msg) => { setScanError(msg); setScan(false) }, [])

  const shell = (children) => <div className="min-h-screen bg-[#0B1A12] text-white p-4 sm:p-8 select-none">{children}</div>

  if (!staffCode) {
    return shell(
      <div className="max-w-sm mx-auto text-center pt-10">
        <Lock className="w-10 h-10 mx-auto text-amber-300" aria-hidden="true" />
        <h1 className="text-2xl font-bold mt-3 mb-2">Set a staff code</h1>
        <p className="text-white/70 mb-6">Pick 4 digits only staff know. You’ll need them to leave the kiosk, so attendees can’t get into the admin panel on this tablet.</p>
        <Keypad length={4} value={newCode} onChange={setNewCode} onDone={(v) => { try { sessionStorage.setItem(`${CODE_KEY}:${id}`, v) } catch { /* ignore */ } setStaffCode(v) }} />
        <button type="button" onClick={() => nav(`/events/checkin/${encodeURIComponent(id)}`)} className="mt-8 text-sm text-white/60 underline">Back to check-in</button>
      </div>,
    )
  }

  if (exiting) {
    return shell(
      <div className="max-w-sm mx-auto text-center pt-10">
        <h1 className="text-2xl font-bold mb-2">Staff: leave the kiosk</h1>
        <p className="text-white/70 mb-6">Enter the 4-digit staff code.</p>
        <Keypad length={4} value={exitCode} masked onChange={setExitCode} onDone={(v) => {
          if (v === staffCode) {
            try { sessionStorage.removeItem(`${CODE_KEY}:${id}`) } catch { /* ignore */ }
            nav(`/events/checkin/${encodeURIComponent(id)}`)
          } else { setExitCode('') }
        }} />
        <button type="button" onClick={() => { setExiting(false); setExitCode('') }} className="mt-8 text-white/70 underline">Back to the kiosk</button>
      </div>,
    )
  }

  if (ev && ev.mode === 'online') {
    return shell(<p className="text-center pt-20 text-white/70">The kiosk is for in-person events. Online attendees check in by joining.</p>)
  }

  return shell(
    <div className="max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm uppercase tracking-[0.18em] text-amber-300 font-semibold">Welcome! Check in here</p>
          <h1 className="text-2xl sm:text-4xl font-bold mt-1">{ev?.title || 'Loading…'}</h1>
          <p className="text-white/60 mt-1">{inCount} of {people.length} checked in</p>
        </div>
        <button type="button" onClick={() => setExiting(true)} className="text-xs text-white/40 underline shrink-0 mt-2">Staff</button>
      </div>
      <div className="mt-4"><KioskLockBar /></div>

      {error && <p role="alert" className="mt-4 text-red-300">{error}</p>}

      {result ? (
        <div role="status" className={`mt-10 rounded-3xl px-6 py-12 text-center ${result.ok ? 'bg-emerald-600/30 ring-4 ring-emerald-400' : 'bg-red-600/25 ring-4 ring-red-400'}`}>
          {result.ok ? <CheckCircle2 className="w-20 h-20 mx-auto text-emerald-300" aria-hidden="true" /> : <XCircle className="w-20 h-20 mx-auto text-red-300" aria-hidden="true" />}
          <p className="mt-4 text-3xl sm:text-4xl font-bold">{result.title}</p>
          {result.detail && <p className="mt-2 text-lg text-white/80">{result.detail}</p>}
        </div>
      ) : who ? (
        <div className="mt-8 text-center">
          <p className="text-white/70">Checking in</p>
          <p className="text-3xl font-bold mb-2">{shortName(who.name)}</p>
          <p className="text-white/70 mb-6">Type the 6-digit PIN from your ticket email.</p>
          <Keypad length={6} value={pin} masked onChange={setPin} onDone={(v) => !busy && submitPin(v)} />
          <button type="button" onClick={() => { setWho(null); setPin('') }} className="mt-8 text-white/70 underline">That’s not me</button>
        </div>
      ) : scan ? (
        <div className="mt-8 text-center space-y-4">
          <p className="text-xl">Hold your ticket QR code up to the camera</p>
          <FrontCamera onCode={onScan} onError={onScanError} />
          <button type="button" onClick={() => setScan(false)} className="text-white/70 underline">Find my name instead</button>
        </div>
      ) : (
        <div className="mt-8 space-y-5">
          <button type="button" onClick={() => { setScanError(''); setScan(true) }} className="w-full rounded-3xl bg-emerald-600 hover:bg-emerald-500 py-6 text-2xl font-bold inline-flex items-center justify-center gap-3">
            <ScanLine className="w-8 h-8" aria-hidden="true" /> Scan my ticket
          </button>
          {scanError && <p role="alert" className="text-amber-200 text-center">{scanError}</p>}
          <p className="text-center text-white/60">or find your name and use the PIN from your email</p>
          <div className="relative">
            <Search className="w-6 h-6 absolute left-4 top-1/2 -translate-y-1/2 text-white/50" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Start typing your name" aria-label="Find your name" autoComplete="off" className="w-full rounded-2xl bg-white/10 pl-14 pr-4 py-4 text-2xl placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-emerald-400" />
          </div>
          {regs === null ? (
            <p className="text-center text-white/60">Loading…</p>
          ) : waiting.length === 0 ? (
            <p className="text-center text-white/60 py-6">{q ? 'No one by that name is waiting to check in. Already checked in? You’re all set. Otherwise, see a staff member.' : 'Everyone is checked in.'}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {waiting.slice(0, q ? 30 : 60).map((r) => (
                <button key={r.id} type="button" disabled={r.pinLocked} onClick={() => { setWho(r); setPin('') }} className="rounded-2xl bg-white/10 hover:bg-white/20 p-4 text-left min-h-[76px] disabled:opacity-50">
                  <span className="block text-xl font-semibold">{shortName(r.name)}</span>
                  {r.pinLocked && <span className="text-sm text-amber-200 inline-flex items-center gap-1"><Lock className="w-4 h-4" aria-hidden="true" /> See a staff member</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>,
  )
}
