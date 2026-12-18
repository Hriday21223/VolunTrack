import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { X, QrCode, CheckCircle, LogIn, Phone } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import useGrowIn from '@/hooks/useGrowIn.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Where the QR code points. The phone app's own origin is a localhost the
// volunteer's camera can't open, so the app uses the public site instead.
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin

// "9:05 AM" in the viewer's own clock.
function clock(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

// "2.25 hours", "1 hour".
function hoursText(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100
  return v === 1 ? '1 hour' : `${v} hours`
}

// 6-digit codes for phones whose camera can't scan the QR code. The organizer
// makes one, says it aloud or shows it, and volunteers type it under
// Attendance: the check-in code (#1597, lasts 15 minutes) to arrive, the
// check-out PIN (#681, 30 minutes) to leave. The server keeps only a hash, so
// a code shows just once here, and a new one replaces it.
const PIN_TEXT = {
  checkin: {
    path: 'checkin-pin',
    title: () => tr('Check-in code'),
    live: (time) => tr('Approved volunteers see this code under Attendance in the app. When they tap Check in, a 4-digit code shows under their name here for them to type, so only people who are here can check in. It works until {time}.', { time }),
    on: (time) => tr('A check-in code is on until {time}. It’s shown only when it’s made, so make a new one if you need to see it.', { time }),
    off: () => tr('Let volunteers check in on their phone without scanning. They also type a code that shows under their name here, so they must be here. It lasts 15 minutes.'),
    make: () => tr('Make a check-in code'),
    remake: () => tr('Make a new code'),
    label: () => tr('Check-in code'),
    failed: () => tr('Could not change the check-in code.'),
  },
  checkout: {
    path: 'checkout-pin',
    title: () => tr('Check-out code'),
    live: (time) => tr('Volunteers who checked in open Attendance on their phone and type this to check out. It works until {time}.', { time }),
    on: (time) => tr('A check-out code is on until {time}. It’s shown only when it’s made, so make a new one if you need to see it.', { time }),
    off: () => tr('Instead of scanning again, volunteers can check out on their phone with a code you make. It lasts 30 minutes.'),
    make: () => tr('Make a check-out code'),
    remake: () => tr('Make a new code'),
    label: () => tr('Check-out code'),
    failed: () => tr('Could not change the check-out code.'),
  },
}

function PinSection({ kind, taskId, until, onChange }) {
  const text = PIN_TEXT[kind]
  const [pin, setPin] = useState(null) // { pin, until }
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const call = async (method) => {
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/${text.path}`, {
        method,
        headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || text.failed())
      setPin(method === 'POST' ? body : null)
      onChange?.()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }
  const live = pin && new Date(pin.until) > new Date() ? pin : null
  return (
    <div className="mt-3 border-t border-white/10 pt-3" data-pin-kind={kind}>
      <p className="text-sm font-medium">{text.title()}</p>
      {live ? (
        <>
          <p className="text-4xl font-bold tracking-[0.3em] text-yellow-300 my-2" aria-label={`${text.label()} ${live.pin.split('').join(' ')}`}>{live.pin}</p>
          <p className="text-xs text-earth-400">{text.live(clock(live.until))}</p>
        </>
      ) : until ? (
        <p className="text-xs text-earth-400 mt-1">{text.on(clock(until))}</p>
      ) : (
        <p className="text-xs text-earth-400 mt-1">{text.off()}</p>
      )}
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" onClick={() => call('POST')} disabled={busy} className="btn-secondary btn-sm">{live || until ? text.remake() : text.make()}</button>
        {(live || until) && <button type="button" onClick={() => call('DELETE')} disabled={busy} className="btn-ghost btn-sm">{tr('Turn off')}</button>}
      </div>
      {msg && <p className="text-sm text-red-400 mt-1" role="alert">{msg}</p>}
    </div>
  )
}

// The organizer's check-in screen: a QR code volunteers scan on arrival and
// again when they leave (server/routes/school.js, "QR check-in"). The code in
// it changes every minute, so this refreshes on the server's schedule, and
// polls who has scanned.
// Walk-ins (#765): whether people who didn't sign up can join by scanning.
function WalkInToggle({ taskId, allow, onChange }) {
  const [busy, setBusy] = useState(false)
  const flip = async () => {
    setBusy(true)
    try {
      await fetch(`${apiUrl}/school/public-tasks/${taskId}/walkins`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ allow: !allow }),
      })
      await onChange?.()
    } finally { setBusy(false) }
  }
  return (
    <label className="mt-3 flex items-start gap-2 text-sm cursor-pointer">
      <input type="checkbox" className="mt-0.5 w-4 h-4 rounded" checked={allow} onChange={flip} disabled={busy} />
      <span>
        <span className="font-medium">{tr('Allow walk-ins')}</span>
        <span className="block text-xs text-earth-400">{tr('People who didn’t sign up can scan this code to join and check in, while there are spots left.')}</span>
      </span>
    </label>
  )
}

export default function CheckinQrModal({ task, onClose }) {
  const grow = useGrowIn()
  const canvasRef = useRef(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [closeMsg, setCloseMsg] = useState(null) // { text, ok }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${task.id}/checkin`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Could not load the check-in code.')
      setData(body)
      setError('')
      return body
    } catch (e) {
      setError(e.message)
      return null
    }
  }, [task.id])

  // Refresh when the code changes, and every 10 s for the scan list.
  useEffect(() => {
    let timer
    let stopped = false
    const tick = async () => {
      const body = await load()
      if (stopped) return
      timer = setTimeout(tick, Math.min(3, body?.refreshIn ?? 3) * 1000 + 300)
    }
    tick()
    return () => { stopped = true; clearTimeout(timer) }
  }, [load])

  const url = data ? `${SITE}/checkin/${task.id}?c=${encodeURIComponent(data.code)}` : ''
  useEffect(() => {
    if (url && canvasRef.current) QRCode.toCanvas(canvasRef.current, url, { width: 300, margin: 2 }, () => {})
  }, [url])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const people = data?.people || []
  const inCount = people.filter((p) => p.checkedInAt).length
  const outCount = people.filter((p) => p.checkedOutAt).length
  const stillHere = inCount - outCount
  const totalHours = data?.totalHours || 0

  // Everyone still checked in leaves now: for volunteers who forget the
  // second scan. Their hours are logged as approved by you.
  const checkEveryoneOut = async () => {
    setClosing(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${task.id}/checkin/close`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Could not check volunteers out.')
      setCloseMsg({ ok: true, text: body.checkedOut === 1 ? '1 volunteer checked out and their hours logged.' : `${body.checkedOut} volunteers checked out and their hours logged.` })
      await load()
    } catch (e) {
      setCloseMsg({ ok: false, text: e.message })
    } finally {
      setClosing(false)
      setConfirmClose(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="checkin-title">
      <div ref={grow} className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0f1813] p-5 text-white shadow-soft max-h-[95vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="checkin-title" className="font-display font-semibold text-lg flex items-center gap-2"><QrCode className="w-5 h-5 text-brand-400" /> {tr('Check-in')}</h2>
            <p className="text-sm text-earth-400">{task.title}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>

        <div className="mt-4 grid place-items-center">
          {error ? (
            <p className="text-sm text-red-400 py-10 text-center">{error}</p>
          ) : (
            <div className="rounded-2xl bg-white p-3"><canvas ref={canvasRef} aria-label={tr('Check-in QR code')} /></div>
          )}
          <p className="text-sm text-earth-300 mt-3 text-center">
            {tr("Volunteers scan this with their phone's camera when they")} <strong>arrive</strong>, and again when they <strong>leave</strong> — their hours are worked out from the two scans and sent to you to sign.
          </p>
          <p className="text-xs text-earth-500 mt-1 text-center">{tr('The code changes every minute, so a photo of it stops working.')}</p>
        </div>

        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-sm font-medium">{inCount} of {people.length} checked in · {outCount} checked out</p>
          {outCount > 0 && (
            <p className="text-sm text-emerald-300">Total: {hoursText(totalHours)} from {outCount === 1 ? '1 volunteer' : `${outCount} volunteers`}</p>
          )}
          <WalkInToggle taskId={task.id} allow={data?.allowWalkins !== false} onChange={load} />
          <div className="mb-2" />
          {people.length === 0 ? (
            <p className="text-sm text-earth-500">{tr('No approved volunteers yet.')}</p>
          ) : (
            <ul className="space-y-1">
              {people.map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0">
                    {p.name}
                    {p.walkIn && <span className="ml-1.5 text-[0.6875rem] px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-200">{tr('Walk-in')}</span>}
                    {p.parentComing && <span className="block text-xs text-amber-300">Parent coming: {p.parentComing}</span>}
                    {p.screenCode && <span className="block text-2xl font-bold tracking-[0.3em] text-yellow-300">{p.screenCode}</span>}
                    {p.emergencyContact && (
                      <a href={`tel:${p.emergencyContact.phone.replace(/[^\d+]/g, '')}`} className="block text-xs text-sky-300 hover:underline">
                        <Phone className="w-3 h-3 inline mr-1" aria-hidden="true" />
                        Emergency: {p.emergencyContact.name ? `${p.emergencyContact.name}, ` : ''}{p.emergencyContact.phone}
                      </a>
                    )}
                  </span>
                  <span className={`text-xs flex items-center gap-1 ${p.checkedOutAt ? 'text-emerald-400' : p.checkedInAt ? 'text-amber-300' : 'text-earth-500'}`}>
                    {p.checkedOutAt ? <><CheckCircle className="w-3.5 h-3.5" /> {tr('Done')}</> : p.checkedInAt ? <><LogIn className="w-3.5 h-3.5" /> {tr('Here')}</> : 'Not yet'}
                    {p.checkedOutAt
                      ? <span className="text-earth-300 whitespace-nowrap">· {clock(p.checkedInAt)}–{clock(p.checkedOutAt)} · {hoursText(p.hours)}</span>
                      : p.checkedInAt && <span className="text-earth-300 whitespace-nowrap">· since {clock(p.checkedInAt)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {stillHere > 0 && (
            <div className="mt-3 border-t border-white/10 pt-3">
              {confirmClose ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-earth-300">Check out {stillHere === 1 ? 'the 1 volunteer' : `all ${stillHere} volunteers`} still here, and log their hours until now?</span>
                  <button onClick={checkEveryoneOut} disabled={closing} className="btn-primary btn-sm">{closing ? 'Checking out…' : 'Yes'}</button>
                  <button onClick={() => setConfirmClose(false)} disabled={closing} className="btn-ghost btn-sm">{tr('No')}</button>
                </div>
              ) : (
                <button onClick={() => { setCloseMsg(null); setConfirmClose(true) }} className="btn-secondary btn-sm">
                  Check everyone out ({stillHere})
                </button>
              )}
              <p className="text-xs text-earth-500 mt-1">{tr('For volunteers who leave without scanning again.')}</p>
            </div>
          )}
          {closeMsg && <p className={`text-sm mt-2 ${closeMsg.ok ? 'text-emerald-300' : 'text-red-400'}`} role="status">{closeMsg.text}</p>}
          <PinSection kind="checkin" taskId={task.id} until={data?.checkinPinUntil} onChange={load} />
          <PinSection kind="checkout" taskId={task.id} until={data?.checkoutPinUntil} onChange={load} />
        </div>
      </div>
    </div>
  )
}
