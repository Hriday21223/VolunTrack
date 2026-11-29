import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { CalendarDays, Clock, MapPin, Video, CheckCircle2, Ticket, RefreshCw } from 'lucide-react'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { eventWhen } from '@/lib/schoolEvents.js'

// /events/ticket?t=… (#1071): the ticket someone got by email when they signed
// up for one of our events for schools. The QR code is this page's own
// address; the admin's check-in screen scans it. The PIN is only in the
// email, never here. Robots-disallowed; English only, like /events.

const apiUrl = import.meta.env.VITE_API_URL || '/api'

export default function EventTicket() {
  useSeo({ title: 'Your event ticket', description: 'Your ticket for a VolunTrack event.', path: '/events/ticket' })
  const [params] = useSearchParams()
  const ticket = params.get('t') || ''
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const canvasRef = useRef(null)

  const load = async () => {
    try {
      const res = await fetch(`${apiUrl}/events/ticket/${encodeURIComponent(ticket)}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'Ticket not found.')
      setData(body)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => {
    if (!/^[a-f0-9]{32}$/.test(ticket)) { setError('This ticket link isn’t complete. Open it from your email again.'); return }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per ticket
  }, [ticket])

  useEffect(() => {
    if (!data || !canvasRef.current) return
    const url = `${window.location.origin}/events/ticket?t=${ticket}`
    QRCode.toCanvas(canvasRef.current, url, { width: 280, margin: 2 }, () => {})
  }, [data, ticket])

  const ev = data?.event
  const when = ev ? eventWhen(ev) : null
  const online = ev?.mode === 'online'

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="flex-1 w-full max-w-md mx-auto px-4 py-10">
        {error ? (
          <div className="text-center">
            <Ticket className="w-10 h-10 mx-auto text-brand-600" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-bold">Ticket not found</h1>
            <p className="mt-2 text-earth-600 dark:text-earth-300">{error}</p>
            <Link to="/events" className="btn-primary inline-flex mt-6">See our events</Link>
          </div>
        ) : !data ? (
          <p className="text-center text-earth-500 py-20">Loading your ticket…</p>
        ) : (
          <div className="rounded-3xl bg-[#10241A] text-[#EEF3EC] p-6 shadow-xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">Your ticket</p>
            <h1 className="mt-2 text-2xl font-bold leading-tight">{ev.title}</h1>
            <p className="mt-1 text-[#A9C2B4]">for {data.firstName}</p>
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
            <div className="mt-6 space-y-2 text-left text-sm">
              <p className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-amber-300" aria-hidden="true" /> {when.day}</p>
              <p className="flex items-center gap-2"><Clock className="w-4 h-4 text-amber-300" aria-hidden="true" /> {when.time} · {ev.durationMinutes} minutes</p>
              <p className="flex items-center gap-2">{online ? <Video className="w-4 h-4 text-amber-300" aria-hidden="true" /> : <MapPin className="w-4 h-4 text-amber-300" aria-hidden="true" />} {online ? 'Online' : ev.place}</p>
            </div>
            {online && ev.joinUrl && (
              <a href={ev.joinUrl} target="_blank" rel="noopener noreferrer" className="btn-primary inline-flex mt-5">Join the session</a>
            )}
            <button type="button" onClick={load} className="mt-5 text-xs text-[#A9C2B4] hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" aria-hidden="true" /> Refresh</button>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
