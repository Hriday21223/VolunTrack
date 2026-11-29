import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { X, ScanLine, Search, CheckCircle2, KeyRound, RotateCcw, Mail, Users } from 'lucide-react'

// Admin → Invites → Events for schools → Check-in (#1071). The door screen for
// one of our events: scan a ticket QR code with the camera, or search a name
// and type the PIN the person reads out from their email (a name alone
// checks nobody in). Several admins can use it at once; the list refreshes.
// Admin-only, so English.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

function Scanner({ onCode, onClose }) {
  const [err, setErr] = useState('')
  const last = useRef({ text: '', at: 0 })
  useEffect(() => {
    let scanner = null
    let cancelled = false
    ;(async () => {
      try {
        const cameras = await Html5Qrcode.getCameras().catch(() => [])
        if (cancelled) return
        if (!cameras.length) { setErr('No camera found. Search the name and use their PIN instead.'); return }
        scanner = new Html5Qrcode('event-checkin-reader')
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 240, height: 240 } }, (text) => {
          // The same ticket stays in view for a moment; check it in once.
          const now = Date.now()
          if (text === last.current.text && now - last.current.at < 4000) return
          last.current = { text, at: now }
          onCode(text)
        }, () => {})
        if (cancelled) scanner.stop().catch(() => {})
      } catch {
        setErr('The camera didn’t start. Allow camera access, or search the name and use their PIN.')
      }
    })()
    return () => {
      cancelled = true
      if (scanner) scanner.stop().then(() => scanner.clear()).catch(() => {})
    }
  }, [onCode])
  return (
    <div className="rounded-xl border border-earth-200 dark:border-earth-700 p-3">
      <div id="event-checkin-reader" className="mx-auto max-w-sm overflow-hidden rounded-lg" />
      {err && <p role="alert" className="text-sm text-amber-600 mt-2">{err}</p>}
      <button type="button" onClick={onClose} className="btn-ghost btn-sm mt-2">Stop the camera</button>
    </div>
  )
}

export default function EventCheckinPanel({ event, onClose }) {
  const base = `${apiUrl}/events/admin/${encodeURIComponent(event.id)}`
  const [regs, setRegs] = useState(null)
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [q, setQ] = useState('')
  const [pinFor, setPinFor] = useState(null) // registration id
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState(null) // { ok, text }

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${base}/registrations`, { headers: headers() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not load sign-ups.')
      setRegs(d.registrations || [])
    } catch (e) {
      setError(e.message)
    }
  }, [base])

  useEffect(() => {
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !pinFor) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, pinFor])

  const show = (ok, text) => {
    setFlash({ ok, text })
    setTimeout(() => setFlash((f) => (f?.text === text ? null : f)), 5000)
  }

  const result = (reg) => {
    const who = reg.organization ? `${reg.name} (${reg.organization})` : reg.name
    if (reg.already) show(true, `${who} was already checked in at ${time(reg.already)}.`)
    else show(true, `Checked in: ${who}`)
    load()
  }

  const onScan = useCallback(async (code) => {
    try {
      const r = await fetch(`${base}/checkin/scan`, { method: 'POST', headers: headers(), body: JSON.stringify({ code }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not check them in.')
      result(d.registration)
    } catch (e) {
      show(false, e.message)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- result/show only set state
  }, [base])

  const submitPin = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const r = await fetch(`${base}/checkin/pin`, { method: 'POST', headers: headers(), body: JSON.stringify({ registrationId: pinFor, pin }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not check them in.')
      setPinFor(null)
      setPin('')
      result(d.registration)
    } catch (err) {
      show(false, err.message)
    } finally {
      setBusy(false)
    }
  }

  const act = async (path, registrationId, okText) => {
    setBusy(true)
    try {
      const r = await fetch(`${base}${path}`, { method: 'POST', headers: headers(), body: JSON.stringify({ registrationId }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Something went wrong.')
      show(true, okText)
      load()
    } catch (e) {
      show(false, e.message)
    } finally {
      setBusy(false)
    }
  }

  const resend = (reg) => {
    setBusy(true)
    fetch(`${base}/registrations/${encodeURIComponent(reg.id)}/resend`, { method: 'POST', headers: headers() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not send it.') })
      .then(() => show(true, `New ticket and PIN sent to ${reg.email}. The old ones no longer work.`))
      .catch((e) => show(false, e.message))
      .finally(() => setBusy(false))
  }

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    const list = regs || []
    return term ? list.filter((r) => [r.name, r.organization, r.email].some((f) => String(f || '').toLowerCase().includes(term))) : list
  }, [regs, q])
  const inCount = (regs || []).filter((r) => r.checkedInAt).length

  return (
    <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-4" role="dialog" aria-modal="true" aria-label={`Check-in for ${event.title}`}>
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#132018] rounded-xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-lg flex items-center gap-2"><ScanLine className="w-5 h-5 text-brand-600" aria-hidden="true" /> Check-in: {event.title}</h2>
            <p className="text-sm text-earth-500 mt-0.5 flex items-center gap-1"><Users className="w-4 h-4" aria-hidden="true" /> <b className="text-earth-800 dark:text-earth-100">{inCount}</b> of {regs?.length ?? '…'} checked in</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost btn-sm" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>

        {flash && (
          <p role={flash.ok ? 'status' : 'alert'} className={`mt-3 rounded-lg px-3 py-2 text-sm font-medium ${flash.ok ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200' : 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200'}`}>{flash.text}</p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-4">
          {scanning ? (
            <Scanner onCode={onScan} onClose={() => setScanning(false)} />
          ) : (
            <button type="button" onClick={() => setScanning(true)} className="btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2"><ScanLine className="w-4 h-4" aria-hidden="true" /> Scan a ticket</button>
          )}
        </div>

        <div className="mt-4 relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-earth-400" aria-hidden="true" />
          <input className="input pl-9" placeholder="Search a name, school or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search sign-ups" />
        </div>

        {regs === null ? (
          <p className="text-center text-earth-400 py-8">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="text-center text-earth-500 py-8 text-sm">{regs.length === 0 ? 'Nobody has signed up yet.' : 'No one matches that search.'}</p>
        ) : (
          <ul className="mt-3 divide-y divide-earth-200 dark:divide-white/10">
            {shown.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium break-words flex items-center gap-2">
                      {r.checkedInAt && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-label="Checked in" />}
                      {r.name}
                    </p>
                    <p className="text-xs text-earth-500 break-words">
                      {[r.organization, r.role, r.email].filter(Boolean).join(' · ')}
                      {r.checkedInAt && <> · <span className="text-emerald-600 dark:text-emerald-400">{r.checkedInHow === 'join' ? 'joined' : 'in'} at {time(r.checkedInAt)} ({r.checkedInHow === 'pin' ? 'PIN' : r.checkedInHow === 'join' ? 'join page' : 'QR'})</span></>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {r.checkedInAt ? (
                      <button type="button" disabled={busy} onClick={() => act('/checkin/undo', r.id, `Check-in undone for ${r.name}.`)} className="btn-ghost btn-sm inline-flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> Undo</button>
                    ) : (
                      <>
                        <button type="button" disabled={busy || r.pinLocked} onClick={() => { setPinFor(r.id); setPin('') }} className="btn-primary btn-sm inline-flex items-center gap-1"><KeyRound className="w-3.5 h-3.5" aria-hidden="true" /> {r.pinLocked ? 'Locked (wrong PINs)' : 'Check in with PIN'}</button>
                        <button type="button" disabled={busy} onClick={() => resend(r)} className="btn-ghost btn-sm inline-flex items-center gap-1" title="Email them a new ticket and PIN"><Mail className="w-3.5 h-3.5" aria-hidden="true" /> Resend</button>
                      </>
                    )}
                  </div>
                </div>
                {pinFor === r.id && (
                  <form onSubmit={submitPin} className="mt-2 flex flex-wrap items-end gap-2">
                    <div>
                      <label className="label" htmlFor={`pin-${r.id}`}>Ask {r.name.split(' ')[0]} for the PIN in their email</label>
                      <input id={`pin-${r.id}`} className="input font-mono tracking-[0.3em] w-40" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••••" />
                    </div>
                    <button type="submit" disabled={busy || pin.length !== 6} className="btn-primary btn-sm">Check in</button>
                    <button type="button" onClick={() => setPinFor(null)} className="btn-ghost btn-sm">Cancel</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
