import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { X, Share2, Copy, Download } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import { fmtDate } from '@/utils/date.js'
import useGrowIn from '@/hooks/useGrowIn.js'

const SITE = ((isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin).replace(/\/$/, '')

// The link anyone can open to see and sign up for one event (#1605): the
// public opportunities page with that event first, or the app's
// Opportunities page for someone signed in.
const eventShareUrl = (taskId) => `${SITE}/volunteer-opportunities?task=${encodeURIComponent(taskId)}`

// Share in My Tasks: the event's link and a QR code for posters and flyers,
// sent with the share sheet, copied, or the QR saved as a picture.
export default function ShareEventModal({ task, onClose }) {
  const grow = useGrowIn()
  const canvas = useRef(null)
  const [msg, setMsg] = useState('')
  const url = eventShareUrl(task.id)

  useEffect(() => {
    if (canvas.current) QRCode.toCanvas(canvas.current, url, { width: 240, margin: 2 }, () => {})
  }, [url])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const text = tr('Volunteer with me: {title} on {date}. Sign up here:', { title: task.title, date: fmtDate(task.date) })

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setMsg(tr('Link copied')) } catch { setMsg(tr('Couldn’t copy. Press and hold the link to copy it.')) }
  }
  const share = async () => {
    setMsg('')
    if (navigator.share) {
      try { await navigator.share({ title: task.title, text, url }); return } catch (e) { if (e?.name === 'AbortError') return }
    }
    copy()
  }
  const download = () => {
    const c = canvas.current
    if (!c) return
    const a = document.createElement('a')
    a.href = c.toDataURL('image/png')
    a.download = `${(task.title || 'event').replace(/[^\w-]+/g, '-').slice(0, 40)}-qr.png`
    a.click()
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="share-event-title">
      <div ref={grow} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f1813] p-5 text-white shadow-soft max-h-[95vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="share-event-title" className="font-display font-semibold text-lg flex items-center gap-2"><Share2 className="w-5 h-5 text-brand-400" aria-hidden="true" /> {tr('Share this event')}</h2>
            <p className="text-sm text-earth-400">{task.title}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-1" aria-label={tr('Close')}><X className="w-5 h-5" /></button>
        </div>

        <p className="text-sm text-earth-300 mt-3">{tr('Anyone with this link or QR code can see the event and sign up. Put the QR code on a poster or flyer.')}</p>
        <div className="mt-3 grid place-items-center">
          <div className="rounded-2xl bg-white p-3"><canvas ref={canvas} aria-label={tr('QR code for this event')} /></div>
        </div>
        <p className="mt-3 text-xs text-earth-400 break-all text-center select-all" data-testid="share-url">{url}</p>

        <div className="flex flex-wrap justify-center gap-2 mt-4">
          <button type="button" className="btn-primary btn-sm" onClick={share}><Share2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{tr('Share')}</button>
          <button type="button" className="btn-secondary btn-sm" onClick={copy}><Copy className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{tr('Copy link')}</button>
          {!isNativeApp && <button type="button" className="btn-ghost btn-sm" onClick={download}><Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{tr('Save QR code')}</button>}
        </div>
        {msg && <p className="text-sm text-green-400 mt-2 text-center" role="status">{msg}</p>}
      </div>
    </div>
  )
}
