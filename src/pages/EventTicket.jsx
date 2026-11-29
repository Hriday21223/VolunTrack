import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { CalendarDays, Clock, MapPin, Video, CheckCircle2, Ticket, RefreshCw, Timer, Hourglass, XCircle } from 'lucide-react'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { eventWhen } from '@/lib/schoolEvents.js'

// /events/ticket?t=… (#1071): the ticket someone got by email when they signed
// up for one of our events for schools. For an online event (#1073) it is
// their join page instead: a countdown, then a Join button (no QR or PIN). The QR code is this page's own
// address; the admin's check-in screen scans it. The PIN is only in the
// email, never here. Robots-disallowed; English only, like /events.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Still to come or under way (cancelling is allowed until it ends).
const isUpcomingEvent = (ev) => new Date(ev.startsAt).getTime() + ev.durationMinutes * 60000 > Date.now()

// "2 days 3 h", "1 h 05 min", "4:09"
function countdownText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return `${d} day${d === 1 ? '' : 's'} ${h} h`
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`
  return `${m}:${String(sec).padStart(2, '0')}`
}

// Online events (#1073): counts down to the join window, then a Join button
// that asks the server for the meeting link (and records them as joined).
function JoinBox({ ticket, join, skew, onChanged, checkedInAt }) {
  const [now, setNow] = useState(() => Date.now() + skew)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // After Join: the meeting link, shown with "you're checked in" (#1076).
  const [joined, setJoined] = useState(null)
  const opensAt = new Date(join.opensAt).getTime()
  const early = join.state === 'early' && now < opensAt

  useEffect(() => {
    if (join.state === 'over') return undefined
    const id = setInterval(() => setNow(Date.now() + skew), 1000)
    return () => clearInterval(id)
  }, [join.state, skew])

  // When the countdown runs out, ask the server whether the window is open.
  useEffect(() => {
    if (join.state === 'early' && now >= opensAt) onChanged()
  }, [join.state, now, opensAt, onChanged])

  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      const res = await fetch(`${apiUrl}/events/ticket/${encodeURIComponent(ticket)}/join`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { onChanged(); throw new Error(body.error || 'Could not open the meeting. Try again.') }
      // Joining checks them in (server side). Say so, then open the meeting.
      setJoined({ url: body.joinUrl, at: new Date().toISOString() })
      setBusy(false)
      setTimeout(() => window.location.assign(body.joinUrl), 2500)
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }

  if (joined) {
    return (
      <div className="mt-5 rounded-2xl bg-emerald-500/20 ring-2 ring-emerald-400 px-4 py-5" role="status">
        <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-300" aria-hidden="true" />
        <p className="mt-2 text-xl font-bold">You’re checked in automatically</p>
        <p className="mt-1 text-sm text-[#cfe0d6]">Opening the meeting now…</p>
        <a href={joined.url} className="btn-primary inline-flex items-center gap-2 mt-4"><Video className="w-4 h-4" aria-hidden="true" /> Open the meeting</a>
      </div>
    )
  }
  if (join.state === 'over') {
    return <p className="mt-5 rounded-xl bg-white/10 px-4 py-3 text-[#A9C2B4]">This session has ended. Thanks for signing up!</p>
  }
  if (early) {
    return (
      <div className="mt-5 rounded-2xl bg-white/10 px-4 py-5" role="timer" aria-live="off">
        <p className="text-sm text-[#A9C2B4] flex items-center justify-center gap-1"><Timer className="w-4 h-4" aria-hidden="true" /> The join button appears in</p>
        <p className="mt-1 text-4xl font-bold tabular-nums">{countdownText(opensAt - now)}</p>
        <p className="mt-2 text-xs text-[#A9C2B4]">Keep this page; it opens 10 minutes before the start.</p>
      </div>
    )
  }
  return (
    <div className="mt-5">
      {checkedInAt && (
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-1.5 text-emerald-200 text-sm font-semibold">
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> You’re checked in ({new Date(checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})
        </p>
      )}
      <div>
      <button type="button" onClick={go} disabled={busy} className="btn-primary px-8 py-3 text-lg inline-flex items-center gap-2"><Video className="w-5 h-5" aria-hidden="true" /> {busy ? 'Opening…' : checkedInAt ? 'Join again' : 'Join now'}</button>
      </div>
      {!checkedInAt && <p className="mt-2 text-xs text-[#A9C2B4]">Joining checks you in automatically.</p>}
      {err && <p role="alert" className="mt-2 text-sm text-red-200">{err}</p>}
    </div>
  )
}

// Cancel my spot / leave the waitlist (#1081). Asks first; the email's
// "Cancel my spot" link only opens this (…&cancel=1), so a mail scanner
// opening the link cancels nothing.
function CancelBox({ ticket, waitlisted, startOpen, onDone }) {
  const [open, setOpen] = useState(startOpen)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      const res = await fetch(`${apiUrl}/events/ticket/${encodeURIComponent(ticket)}/cancel`, { method: 'POST' })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Could not cancel. Try again.')
      onDone()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="mt-6 text-sm text-[#A9C2B4] underline hover:text-white">{waitlisted ? 'Leave the waitlist' : 'Can’t make it? Cancel my spot'}</button>
  }
  return (
    <div className="mt-6 rounded-2xl bg-white/10 px-4 py-4 text-left" role="alertdialog" aria-label="Cancel">
      <p className="font-semibold">{waitlisted ? 'Leave the waitlist?' : 'Cancel your spot?'}</p>
      <p className="text-sm text-[#A9C2B4] mt-1">{waitlisted ? 'You won’t get a spot if one opens.' : 'Your ticket will stop working, and your spot goes to the next person on the waitlist. You can sign up again while there are spots.'}</p>
      {err && <p role="alert" className="text-sm text-red-200 mt-2">{err}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={go} disabled={busy} className="rounded-xl px-4 py-2 bg-red-600 text-white font-semibold disabled:opacity-50">{busy ? 'Cancelling…' : waitlisted ? 'Yes, leave' : 'Yes, cancel my spot'}</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-4 py-2 bg-white/10">Keep it</button>
      </div>
    </div>
  )
}

export default function EventTicket() {
  useSeo({ title: 'Your event ticket', description: 'Your ticket for a VolunTrack event.', path: '/events/ticket' })
  const [params] = useSearchParams()
  const ticket = params.get('t') || ''
  const wantsCancel = params.get('cancel') === '1'
  const [cancelled, setCancelled] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const canvasRef = useRef(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/events/ticket/${encodeURIComponent(ticket)}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Ticket not found.')
      setData(body)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [ticket])

  useEffect(() => {
    if (!/^[a-f0-9]{32}$/.test(ticket)) { setError('This link isn’t complete. Open it from your email again.'); return }
    load()
  }, [ticket, load])

  useEffect(() => {
    if (!data || !canvasRef.current || data.event?.mode === 'online') return
    const url = `${window.location.origin}/events/ticket?t=${ticket}`
    QRCode.toCanvas(canvasRef.current, url, { width: 280, margin: 2 }, () => {})
  }, [data, ticket])

  const ev = data?.event
  const when = ev ? eventWhen(ev) : null
  const online = ev?.mode === 'online'
  // Server clock minus ours, so the countdown matches the server's window.
  const skew = data?.serverNow ? new Date(data.serverNow).getTime() - Date.now() : 0

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="flex-1 w-full max-w-md mx-auto px-4 py-10">
        {cancelled ? (
          <div className="text-center" role="status">
            <XCircle className="w-10 h-10 mx-auto text-earth-400" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-bold">Cancelled</h1>
            <p className="mt-2 text-earth-600 dark:text-earth-300">You’re no longer signed up. Thanks for letting us know.</p>
            <Link to="/events" className="btn-primary inline-flex mt-6">See our events</Link>
          </div>
        ) : error ? (
          <div className="text-center">
            <Ticket className="w-10 h-10 mx-auto text-brand-600" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-bold">Ticket not found</h1>
            <p className="mt-2 text-earth-600 dark:text-earth-300">{error}</p>
            <p className="mt-2 text-sm text-earth-500">Got a newer email from us, for example because a spot opened up for you? Use the link in that one: older links stop working.</p>
            <Link to="/events" className="btn-primary inline-flex mt-6">See our events</Link>
          </div>
        ) : !data ? (
          <p className="text-center text-earth-500 py-20">Loading your ticket…</p>
        ) : (
          <div className="rounded-3xl bg-[#10241A] text-[#EEF3EC] p-6 shadow-xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">{online ? 'Your join page' : 'Your ticket'}</p>
            <h1 className="mt-2 text-2xl font-bold leading-tight">{ev.title}</h1>
            <p className="mt-1 text-[#A9C2B4]">for {data.firstName}</p>
            {data.status === 'waitlisted' ? (
              <div className="mt-5 rounded-2xl bg-white/10 px-4 py-5" role="status">
                <Hourglass className="w-8 h-8 mx-auto text-amber-300" aria-hidden="true" />
                <p className="mt-2 text-xl font-bold">You’re #{data.waitlistPosition} on the waitlist</p>
                <p className="mt-1 text-sm text-[#A9C2B4]">The event is full. If a spot opens, we’ll email you your {online ? 'join page' : 'ticket and check-in PIN'}.</p>
              </div>
            ) : online ? (
              data.join && <JoinBox ticket={ticket} join={data.join} skew={skew} onChanged={load} checkedInAt={data.checkedInAt} />
            ) : (
            <>
            <div className="mt-5 inline-block rounded-2xl bg-white p-3">
              <canvas ref={canvasRef} aria-label="Ticket QR code to scan at check-in" />
            </div>
            {data.checkedInAt ? (
              <p role="status" className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-1.5 text-emerald-200 font-semibold">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Checked in at {new Date(data.checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </p>
            ) : (
              <p className="mt-4 text-sm text-[#A9C2B4]">Show this code when you arrive. No phone? Give your name and the PIN from your email.</p>
            )}
            </>
            )}
            <div className="mt-6 space-y-2 text-left text-sm">
              <p className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-amber-300" aria-hidden="true" /> {when.day}</p>
              <p className="flex items-center gap-2"><Clock className="w-4 h-4 text-amber-300" aria-hidden="true" /> {when.time} · {ev.durationMinutes} minutes</p>
              <p className="flex items-center gap-2">{online ? <Video className="w-4 h-4 text-amber-300" aria-hidden="true" /> : <MapPin className="w-4 h-4 text-amber-300" aria-hidden="true" />} {online ? 'Online' : ev.place}</p>
            </div>
            {!data.checkedInAt && (data.status === 'waitlisted' || isUpcomingEvent(ev)) && (
              <div><CancelBox ticket={ticket} waitlisted={data.status === 'waitlisted'} startOpen={wantsCancel} onDone={() => setCancelled(true)} /></div>
            )}
            <button type="button" onClick={load} className="mt-5 text-xs text-[#A9C2B4] hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" aria-hidden="true" /> Refresh</button>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
