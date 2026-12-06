import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { CheckCircle2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

// The volunteer badge of someone without an account: from a sign-up by email
// (EmailSignup.jsx) or a quick check-in at the door (QuickCheckIn.jsx, #1199).
// A QR code staff scan (/badge/<code>), with a live clock and a moving shine
// like the app's badge, so a screenshot is easy to spot. A quick check-in's
// badge also shows their check-out PIN (#1214), kept only on their phone.
export default function GuestBadge({ name, title, url, note, pin }) {
  const canvas = useRef(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (canvas.current) QRCode.toCanvas(canvas.current, url, { width: 200, margin: 1, color: { dark: '#0f2a1a', light: '#ffffff' } }).catch(() => {})
  }, [url])
  return (
    <Card className="relative overflow-hidden text-center bg-brand-700 text-white">
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 badge-shine" />
      <p className="text-xs uppercase tracking-widest opacity-80">{tr('Volunteer badge')}</p>
      <p className="mt-1 text-2xl font-bold">{name}</p>
      <p className="text-sm opacity-90">{title}</p>
      <div className="mt-4 inline-block rounded-xl bg-white p-2"><canvas ref={canvas} aria-label={tr('Check-in QR code')} /></div>
      {pin && (
        <div className="mt-4 mx-auto max-w-[16rem] rounded-xl bg-yellow-400/20 px-3 py-2 ring-1 ring-yellow-300/50">
          <p className="text-xs font-semibold uppercase tracking-wide text-yellow-100">{tr('Your check-out PIN')}</p>
          <p className="font-mono text-3xl font-bold tracking-[0.3em] text-yellow-300">{pin}</p>
        </div>
      )}
      {note && <p className="mt-3 inline-flex items-center gap-1 text-sm"><CheckCircle2 className="w-4 h-4" aria-hidden="true" />{note}</p>}
      <p className="mt-1 font-mono text-lg tabular-nums">{now.toLocaleTimeString()}</p>
    </Card>
  )
}
