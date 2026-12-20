import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Html5Qrcode } from 'html5-qrcode'
import { ArrowLeft, ScanLine, Search, CheckCircle2, XCircle, KeyRound, RotateCcw, Mail, CameraOff, Clock, Video, MapPin, Users, Tablet } from 'lucide-react'
import { eventWhen } from '@/lib/schoolEvents.js'
import { useAdminActive } from '@/lib/adminActive.js'

// /events/checkin/:id (#1076): the door screen for one of our events for
// schools, a full page of its own (not inside the admin panel), made for a
// phone. Scan a ticket with the camera, or search a name and type the PIN the
// person reads out from their email (a name alone checks nobody in). Admins
// only (AdminProtected in App.jsx; the API refuses everyone else). Several
// admins can work the door at once: the list refreshes every 10 seconds.
// The screen is kept awake while the page is open. English only, like the
// rest of the admin side.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const howLabel = (how) => (how === 'pin' ? 'PIN' : how === 'join' ? 'join page' : 'QR')

// Keeps the phone's screen on while the door is open (where supported).
function useWakeLock() {
  useEffect(() => {
    let lock = null
    const take = async () => {
      try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen') } catch { /* not allowed: fine */ }
    }
    take()
    document.addEventListener('visibilitychange', take)
    return () => {
      document.removeEventListener('visibilitychange', take)
      lock?.release?.().catch(() => {})
    }
  }, [])
}

function Camera({ onCode, onError }) {
  const last = useRef({ text: '', at: 0 })
  useEffect(() => {
    let scanner = null
    let cancelled = false
    ;(async () => {
      try {
        const cameras = await Html5Qrcode.getCameras().catch(() => [])
        if (cancelled) return
        if (!cameras.length) { onError('No camera found. Search the name and use their PIN instead.'); return }
        scanner = new Html5Qrcode('door-reader')
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 260 } }, (text) => {
          // The same ticket stays in front of the camera for a moment; once is enough.
          const now = Date.now()
          if (text === last.current.text && now - last.current.at < 4000) return
          last.current = { text, at: now }
          onCode(text)
        }, () => {})
        if (cancelled) scanner.stop().catch(() => {})
      } catch {
        onError('The camera didn’t start. Allow camera access in your browser, or search the name and use their PIN.')
      }
    })()
    return () => {
      cancelled = true
      if (scanner) scanner.stop().then(() => scanner.clear()).catch(() => {})
    }
  }, [onCode, onError])
  return <div id="door-reader" className="w-full overflow-hidden rounded-2xl bg-black [&_video]:!w-full [&_video]:!h-auto" />
}

function Stat({ value, label, tone = '' }) {
  return (
    <div className="rounded-2xl bg-white/5 border border-white/10 px-3 py-3 text-center">
      <p className={`text-3xl sm:text-4xl font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="text-xs uppercase tracking-wider text-[#A9C2B4] mt-1">{label}</p>
    </div>
  )
}

export default function EventCheckinDesk() {
  // Working the door counts as time at the panel (#1698).
  useAdminActive(true)
  useWakeLock()
  const { id } = useParams()
  const base = `${apiUrl}/events/admin/${encodeURIComponent(id)}`
  const [ev, setEv] = useState(null)
  const [regs, setRegs] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [mode, setMode] = useState('scan') // 'scan' | 'search'
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('waiting') // waiting | in | all
  const [pinFor, setPinFor] = useState(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null) // { ok, title, detail }
  const resultTimer = useRef(null)

  const load = useCallback(async () => {
    try {
      const [er, rr] = await Promise.all([
        fetch(base, { headers: headers() }),
        fetch(`${base}/registrations`, { headers: headers() }),
      ])
      const ed = await er.json().catch(() => ({}))
      const rd = await rr.json().catch(() => ({}))
      if (!er.ok) throw new Error(ed.error || 'Could not load the event.')
      if (!rr.ok) throw new Error(rd.error || 'Could not load sign-ups.')
      setEv(ed.event)
      setRegs(rd.registrations || [])
      setLoadError('')
    } catch (e) {
      setLoadError(e.message)
    }
  }, [base])

  useEffect(() => {
    load()
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [load])

  const show = useCallback((ok, title, detail = '') => {
    setResult({ ok, title, detail })
    clearTimeout(resultTimer.current)
    resultTimer.current = setTimeout(() => setResult(null), ok ? 4000 : 6000)
  }, [])

  const showCheckedIn = useCallback((reg) => {
    const detail = [reg.organization, reg.already ? `Already checked in at ${time(reg.already)}` : `Checked in at ${time(reg.checked_in_at)}`].filter(Boolean).join(' · ')
    show(true, reg.name, detail)
    load()
  }, [show, load])

  const onScan = useCallback(async (code) => {
    try {
      const r = await fetch(`${base}/checkin/scan`, { method: 'POST', headers: headers(), body: JSON.stringify({ code }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not check them in.')
      showCheckedIn(d.registration)
    } catch (e) {
      show(false, 'Not checked in', e.message)
    }
  }, [base, show, showCheckedIn])

  const onCameraError = useCallback((msg) => { setCameraError(msg); setCameraOn(false) }, [])

  const submitPin = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await fetch(`${base}/checkin/pin`, { method: 'POST', headers: headers(), body: JSON.stringify({ registrationId: pinFor, pin }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not check them in.')
      setPinFor(null)
      setPin('')
      setQ('')
      showCheckedIn(d.registration)
    } catch (err) {
      show(false, 'Not checked in', err.message)
      load()
    } finally {
      setBusy(false)
    }
  }

  // Undo needs the admin's own unlock PIN (Settings), so a mis-tap can't undo anyone (#1078).
  const [undoFor, setUndoFor] = useState(null)
  const [undoPin, setUndoPin] = useState('')
  const [needsPinSetup, setNeedsPinSetup] = useState(false)
  const submitUndo = async (e, reg) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await fetch(`${base}/checkin/undo`, { method: 'POST', headers: headers(), body: JSON.stringify({ registrationId: reg.id, pin: undoPin }) })
      const d = await r.json().catch(() => ({}))
      if (d.needsPinSetup) { setNeedsPinSetup(true); throw new Error(d.error) }
      if (!r.ok) throw new Error(d.error || 'Could not undo that.')
      setUndoFor(null)
      setUndoPin('')
      show(true, `Undone: ${reg.name}`, online ? 'They’re back on the not-joined list.' : 'They’re back on the not-here-yet list.')
      load()
    } catch (err) {
      show(false, 'Not undone', err.message)
      setUndoPin('')
    } finally {
      setBusy(false)
    }
  }

  const resend = async (reg) => {
    setBusy(true)
    try {
      const r = await fetch(`${base}/registrations/${encodeURIComponent(reg.id)}/resend`, { method: 'POST', headers: headers() })
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not send it.')
      show(true, 'New ticket sent', `${reg.email} has a new QR code and PIN. The old ones no longer work.`)
    } catch (e) {
      show(false, 'Couldn’t send it', e.message)
    } finally {
      setBusy(false)
    }
  }

  // People on the waitlist (#1081) have no spot, so they aren't on the door list.
  const all = useMemo(() => (regs || []).filter((r) => r.status !== 'waitlisted'), [regs])
  const waitlistCount = (regs || []).length - all.length
  const inCount = all.filter((r) => r.checkedInAt).length
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return all
      .filter((r) => (filter === 'all' ? true : filter === 'in' ? r.checkedInAt : !r.checkedInAt))
      .filter((r) => !term || [r.name, r.organization, r.email].some((f) => String(f || '').toLowerCase().includes(term)))
  }, [all, q, filter])
  const recent = useMemo(() => all.filter((r) => r.checkedInAt).sort((a, b) => new Date(b.checkedInAt) - new Date(a.checkedInAt)).slice(0, 5), [all])

  const when = ev ? eventWhen(ev) : null
  const online = ev?.mode === 'online'
  // Online (#1078): nobody is scanned. People check themselves in by joining
  // from their join page, which opens 10 minutes before the start.
  const [, setTick] = useState(0)
  useEffect(() => { if (!online) return undefined; const t = setInterval(() => setTick((n) => n + 1), 30000); return () => clearInterval(t) }, [online])
  const joinState = (() => {
    if (!online || !ev) return null
    const start = new Date(ev.startsAt).getTime()
    const opens = start - 10 * 60000
    const closes = start + (ev.durationMinutes + 30) * 60000
    const now = Date.now()
    if (now < opens) return { tone: 'bg-white/5', text: `Joining opens at ${time(new Date(opens).toISOString())}. People who join show up here on their own.` }
    if (now > closes) return { tone: 'bg-white/5', text: 'The session is over. This is the final list of who joined.' }
    return { tone: 'bg-emerald-500/15 ring-1 ring-emerald-400/60', text: 'Live now: people are checked in automatically when they press Join on their join page.' }
  })()
  // Online lists start on Everyone: nobody needs finding by name.
  const onlineSeen = useRef(false)
  useEffect(() => { if (online && !onlineSeen.current) { onlineSeen.current = true; setFilter('all') } }, [online])
  const L = online
    ? { here: 'Joined', waiting: 'Not joined yet', inVerb: 'joined' }
    : { here: 'Here', waiting: 'Not here yet', inVerb: 'in' }
  const pct = all.length ? Math.round((inCount / all.length) * 100) : 0

  return (
    <div className="min-h-screen bg-[#0B1A12] text-[#EEF3EC]">
      <header className="sticky top-0 z-10 bg-[#0B1A12]/95 backdrop-blur border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link to="/admin/events" className="p-2 -ml-2 rounded-lg hover:bg-white/10" aria-label="Back to the admin panel"><ArrowLeft className="w-5 h-5" /></Link>
          <div className="min-w-0 flex-1">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-amber-300">{online ? 'Online check-in' : 'Check-in'}</p>
            <h1 className="font-bold leading-tight truncate">{ev?.title || 'Loading…'}</h1>
          </div>
          {ev && ev.mode !== 'online' && (
            <Link to={`/events/kiosk/${encodeURIComponent(id)}`} className="shrink-0 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-sm inline-flex items-center gap-1" title="Turn this tablet into a self check-in kiosk">
              <Tablet className="w-4 h-4" aria-hidden="true" /> Kiosk
            </Link>
          )}
        </div>
        <div className="h-1 bg-white/10"><div className="h-1 bg-emerald-400 transition-all" style={{ width: `${pct}%` }} /></div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-5">
        {loadError && <p role="alert" className="rounded-xl bg-red-500/15 text-red-200 px-4 py-3">{loadError}</p>}

        {ev && (
          <p className="text-sm text-[#A9C2B4] flex flex-wrap gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1"><Clock className="w-4 h-4" aria-hidden="true" /> {when.day}, {when.time}</span>
            <span className="inline-flex items-center gap-1">{online ? <Video className="w-4 h-4" aria-hidden="true" /> : <MapPin className="w-4 h-4" aria-hidden="true" />} {online ? 'Online' : ev.place}</span>
          </p>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Stat value={inCount} label={L.here} tone="text-emerald-300" />
          <Stat value={all.length - inCount} label={L.waiting} />
          <Stat value={all.length} label="Signed up" />
        </div>
        {waitlistCount > 0 && <p className="text-sm text-amber-200">{waitlistCount} more on the waitlist. They get a ticket by email if a spot opens.</p>}

        {/* The result of the last scan or PIN: big, so it can be read at arm's length. */}
        <div aria-live="assertive" className="min-h-[5.5rem]">
          {result && (
            <div className={`rounded-2xl px-5 py-4 flex items-center gap-4 ${result.ok ? 'bg-emerald-500/20 ring-2 ring-emerald-400' : 'bg-red-500/20 ring-2 ring-red-400'}`}>
              {result.ok ? <CheckCircle2 className="w-10 h-10 text-emerald-300 shrink-0" aria-hidden="true" /> : <XCircle className="w-10 h-10 text-red-300 shrink-0" aria-hidden="true" />}
              <div className="min-w-0">
                <p className="text-xl font-bold break-words">{result.title}</p>
                {result.detail && <p className="text-sm text-[#cfe0d6] break-words">{result.detail}</p>}
              </div>
            </div>
          )}
        </div>

        {joinState && <p className={`rounded-2xl px-4 py-3 text-sm ${joinState.tone}`}>{joinState.text}</p>}

        {!online && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-1" role="tablist" aria-label="How to check in">
          <button role="tab" aria-selected={mode === 'scan'} onClick={() => setMode('scan')} className={`rounded-xl py-3 font-semibold inline-flex items-center justify-center gap-2 ${mode === 'scan' ? 'bg-emerald-600 text-white' : 'text-[#A9C2B4]'}`}><ScanLine className="w-5 h-5" aria-hidden="true" /> Scan</button>
          <button role="tab" aria-selected={mode === 'search'} onClick={() => { setMode('search'); setCameraOn(false) }} className={`rounded-xl py-3 font-semibold inline-flex items-center justify-center gap-2 ${mode === 'search' ? 'bg-emerald-600 text-white' : 'text-[#A9C2B4]'}`}><Search className="w-5 h-5" aria-hidden="true" /> Name + PIN</button>
        </div>
        )}

        {mode === 'scan' && !online ? (
          <section className="space-y-3">
            {cameraOn ? (
              <>
                <Camera onCode={onScan} onError={onCameraError} />
                <button type="button" onClick={() => setCameraOn(false)} className="w-full rounded-xl py-3 bg-white/10 inline-flex items-center justify-center gap-2"><CameraOff className="w-5 h-5" aria-hidden="true" /> Stop the camera</button>
              </>
            ) : (
              <button type="button" onClick={() => { setCameraError(''); setCameraOn(true) }} className="w-full rounded-2xl py-10 bg-emerald-600 hover:bg-emerald-500 text-white text-xl font-bold inline-flex flex-col items-center justify-center gap-2">
                <ScanLine className="w-12 h-12" aria-hidden="true" /> Start scanning
                <span className="text-sm font-normal text-emerald-100">Point the camera at their ticket QR code</span>
              </button>
            )}
            {cameraError && <p role="alert" className="text-sm text-amber-200">{cameraError}</p>}

            {recent.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wider text-[#A9C2B4] mb-2">Just checked in</p>
                <ul className="space-y-1">
                  {recent.map((r) => (
                    <li key={r.id} className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                      <span className="font-medium">{r.name}</span>
                      <span className="text-[#A9C2B4]">{time(r.checkedInAt)} · {howLabel(r.checkedInHow)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-3">
            <div className="relative">
              <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A9C2B4]" aria-hidden="true" />
              <input className="w-full rounded-xl bg-white/10 pl-10 pr-3 py-3 text-lg placeholder:text-[#7f9488] focus:outline-none focus:ring-2 focus:ring-emerald-400" placeholder="Search a name, school or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sign-ups" autoFocus={!online} />
            </div>
            <div className="flex gap-2 text-sm" role="tablist" aria-label="Show">
              {[['waiting', `${L.waiting} (${all.length - inCount})`], ['in', `${L.here} (${inCount})`], ['all', `Everyone (${all.length})`]].map(([k, label]) => (
                <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={`rounded-full px-3 py-1.5 ${filter === k ? 'bg-white text-[#0B1A12] font-semibold' : 'bg-white/10 text-[#cfe0d6]'}`}>{label}</button>
              ))}
            </div>

            {regs === null ? (
              <p className="text-center text-[#A9C2B4] py-8">Loading…</p>
            ) : shown.length === 0 ? (
              <p className="text-center text-[#A9C2B4] py-8">{all.length === 0 ? 'Nobody has signed up yet.' : 'No one here matches.'}</p>
            ) : (
              <ul className="space-y-2">
                {shown.map((r) => (
                  <li key={r.id} className={`rounded-2xl px-4 py-3 ${r.checkedInAt ? 'bg-emerald-500/10' : 'bg-white/5'}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-lg break-words flex items-center gap-2">
                          {r.checkedInAt && <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" aria-label="Here" />}{r.name}
                        </p>
                        <p className="text-sm text-[#A9C2B4] break-words">
                          {[r.organization, r.role].filter(Boolean).join(' · ') || r.email}
                          {r.checkedInAt && <> · <span className="text-emerald-300">{r.checkedInHow === 'join' ? 'joined' : L.inVerb} at {time(r.checkedInAt)}{online ? '' : ` (${howLabel(r.checkedInHow)})`}</span></>}
                        </p>
                      </div>
                      {r.checkedInAt ? (
                        <button type="button" disabled={busy} onClick={() => { setUndoFor(r.id); setUndoPin(''); setPinFor(null) }} className="shrink-0 rounded-xl px-3 py-2 bg-white/10 text-sm inline-flex items-center gap-1"><RotateCcw className="w-4 h-4" aria-hidden="true" /> Undo</button>
                      ) : online ? (
                        <span className="shrink-0 text-sm text-[#7f9488]">Not joined</span>
                      ) : (
                        <button type="button" disabled={busy || r.pinLocked} onClick={() => { setPinFor(r.id); setPin('') }} className="shrink-0 rounded-xl px-4 py-2.5 bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"><KeyRound className="w-4 h-4" aria-hidden="true" /> {r.pinLocked ? 'Locked' : 'PIN'}</button>
                      )}
                    </div>
                    {undoFor === r.id && (
                      <form onSubmit={(e) => submitUndo(e, r)} className="mt-3 space-y-2">
                        <label className="block text-sm text-[#cfe0d6]" htmlFor={`undo-${r.id}`}>Type <b>your</b> unlock PIN to undo {r.name.split(' ')[0]}’s check-in</label>
                        <div className="flex gap-2">
                          <input id={`undo-${r.id}`} type="password" className="flex-1 min-w-0 rounded-xl bg-white text-[#0B1A12] px-4 py-3 text-2xl font-mono tracking-[0.4em] text-center" inputMode="numeric" autoComplete="off" maxLength={8} autoFocus value={undoPin} onChange={(e) => setUndoPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" />
                          <button type="submit" disabled={busy || undoPin.length < 4} className="rounded-xl px-5 bg-red-600 text-white font-bold disabled:opacity-50">Undo</button>
                        </div>
                        {needsPinSetup && <p className="text-sm text-amber-200">You don’t have an unlock PIN yet. <Link to="/settings" className="underline">Set one in Settings</Link> (it also unlocks the app after you’ve been away), then come back.</p>}
                        <button type="button" onClick={() => setUndoFor(null)} className="text-sm text-[#A9C2B4] underline">Cancel</button>
                      </form>
                    )}
                    {pinFor === r.id && (
                      <form onSubmit={submitPin} className="mt-3 space-y-2">
                        <label className="block text-sm text-[#cfe0d6]" htmlFor={`pin-${r.id}`}>Ask {r.name.split(' ')[0]} for the 6-digit PIN in their email</label>
                        <div className="flex gap-2">
                          <input id={`pin-${r.id}`} className="flex-1 min-w-0 rounded-xl bg-white text-[#0B1A12] px-4 py-3 text-2xl font-mono tracking-[0.4em] text-center" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
                          <button type="submit" disabled={busy || pin.length !== 6} className="rounded-xl px-5 bg-emerald-600 text-white font-bold disabled:opacity-50">Check in</button>
                        </div>
                        <div className="flex gap-3 text-sm">
                          <button type="button" onClick={() => setPinFor(null)} className="text-[#A9C2B4] underline">Cancel</button>
                          <button type="button" disabled={busy} onClick={() => resend(r)} className="text-[#A9C2B4] underline inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" aria-hidden="true" /> Lost the email? Send a new ticket</button>
                        </div>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <p className="text-xs text-[#7f9488] flex items-center gap-1 pt-4"><Users className="w-3.5 h-3.5" aria-hidden="true" /> Other admins can check people in at the same time; this list updates every 10 seconds.</p>
      </main>
    </div>
  )
}
