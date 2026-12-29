import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { AlertTriangle, Loader2, QrCode } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import { fmtDate } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin
const KEY = 'voluntrack:checkin-helper'

// Event check-in helper (#1801): a limited link from the organizer that only
// runs one event's check-in. It shows the QR code volunteers scan to check in
// and out, and the 4-digit code each one reads off this screen. No sign-in,
// no names beyond first name and last initial, nothing else in the app. The
// token comes after '#', so it never reaches a server log.
function readToken() {
  const m = /[#&]t=([A-Za-z0-9_-]{43})/.exec(window.location.hash || '')
  if (m) {
    try { sessionStorage.setItem(KEY, m[1]) } catch { /* private mode */ }
    window.history.replaceState(null, '', window.location.pathname)
    return m[1]
  }
  try { return sessionStorage.getItem(KEY) || '' } catch { return '' }
}

export default function CheckinHelper() {
  const [token] = useState(readToken)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const canvas = useRef(null)

  useEffect(() => {
    if (!token) { setError(tr('This check-in link doesn’t work. Ask the organizer for a new one.')); return undefined }
    let timer
    let stopped = false
    const tick = async () => {
      try {
        const res = await fetch(`${apiUrl}/checkin-helpers/helper`, { headers: { 'X-Helper-Token': token } })
        const body = await res.json().catch(() => ({}))
        if (stopped) return
        if (!res.ok) {
          setError(body.error || tr('Something went wrong.'))
          setData(null)
          if (body.stopped) return
        } else { setError(''); setData(body) }
        timer = setTimeout(tick, Math.min(3, body?.refreshIn ?? 3) * 1000 + 300)
      } catch {
        if (!stopped) timer = setTimeout(tick, 5000)
      }
    }
    tick()
    return () => { stopped = true; clearTimeout(timer) }
  }, [token])

  const url = data?.open ? `${SITE}/checkin/${data.taskId}?c=${encodeURIComponent(data.code)}` : ''
  useEffect(() => {
    if (url && canvas.current) QRCode.toCanvas(canvas.current, url, { width: 300, margin: 2 }, () => {})
  }, [url])

  return (
    <div className="min-h-screen bg-[#0f1813] text-white px-4 py-6">
      <div className="max-w-md mx-auto text-center">
        <p className="text-xs uppercase tracking-wide text-earth-400 flex items-center justify-center gap-1"><QrCode className="w-4 h-4" aria-hidden="true" /> {tr('Check-in helper')}</p>
        {error ? (
          <div className="mt-10">
            <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto mb-3" aria-hidden="true" />
            <p role="alert">{error}</p>
          </div>
        ) : !data ? (
          <p className="mt-10"><Loader2 className="w-6 h-6 animate-spin inline" aria-label={tr('Loading…')} /></p>
        ) : (
          <>
            <h1 className="font-display font-bold text-2xl mt-2 break-words">{data.event.title}</h1>
            <p className="text-sm text-earth-300">{fmtDate(data.event.date)}{data.event.time ? ` · ${data.event.time}` : ''}{data.event.location ? ` · ${data.event.location}` : ''}</p>
            {!data.open ? (
              <p className="mt-8 text-earth-200">{tr('Check-in opens on the day of the event. Keep this page and come back then.')}</p>
            ) : (
              <>
                <p className="mt-4 text-sm text-earth-200">{tr('Volunteers scan this with their phone to check in, and again when they leave.')}</p>
                <div className="mt-3 inline-block rounded-xl bg-white p-2"><canvas ref={canvas} aria-label={tr('Check-in QR code')} /></div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                  <div className="rounded-lg bg-white/5 p-2"><p className="text-2xl font-semibold">{data.checkedIn}</p><p className="text-earth-400">{tr('Checked in')}</p></div>
                  <div className="rounded-lg bg-white/5 p-2"><p className="text-2xl font-semibold">{data.checkedOut}</p><p className="text-earth-400">{tr('Checked out')}</p></div>
                  <div className="rounded-lg bg-white/5 p-2"><p className="text-2xl font-semibold">{data.expected}</p><p className="text-earth-400">{tr('Signed up')}</p></div>
                </div>
                {data.waiting?.length > 0 && (
                  <div className="mt-5 text-left">
                    <p className="font-medium">{tr('Codes to type on their phone')}</p>
                    <ul className="mt-2 space-y-1">
                      {data.waiting.map((w, i) => (
                        <li key={`${w.name}-${i}`} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                          <span>{w.name}{w.leaving ? ` · ${tr('leaving')}` : ''}</span>
                          <span className="font-mono text-2xl tracking-widest">{w.code}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
            <p className="mt-6 text-xs text-earth-400">{tr('This link only runs check-in for this event and stops working on {date}.', { date: new Date(data.expiresAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) })}</p>
          </>
        )}
      </div>
    </div>
  )
}
