import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { X, Tablet, Copy } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'
import useGrowIn from '@/hooks/useGrowIn.js'
import CheckinHelpersSection from '@/components/CheckinHelpersSection.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// The Kiosk button in My Tasks (#1197): open the check-in kiosk here, or scan
// the QR code with a tablet or another phone to run it there too, with no
// sign-in on that device. Several devices can run it at once. "Stop the other
// devices" makes every code made so far stop working.
export default function KioskDevicesModal({ task, onClose }) {
  const grow = useGrowIn()
  const canvas = useRef(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)

  useEffect(() => {
    let live = true
    setUrl(''); setError('')
    fetch(`${apiUrl}/school/public-tasks/${task.id}/kiosk-device`, { method: 'POST', headers: auth() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!live) return
        if (!r.ok) throw new Error(d.error || tr('Something went wrong.'))
        setUrl(`${SITE}${d.path}`)
      })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [task.id, round])

  useEffect(() => {
    if (url && canvas.current) QRCode.toCanvas(canvas.current, url, { width: 240, margin: 2 }, () => {})
  }, [url])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setMsg(tr('Link copied')) } catch { setMsg('') }
  }
  const stop = async () => {
    if (!window.confirm(tr('Close the kiosk on every other device? Their codes stop working. Your own kiosk keeps going.'))) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch(`${apiUrl}/school/public-tasks/${task.id}/kiosk-device/stop`, { method: 'POST', headers: auth() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Something went wrong.'))
      setMsg(tr('The other devices were closed. Here is a new code.'))
      setRound((n) => n + 1)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="kiosk-devices-title">
      <div ref={grow} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0f1813] p-5 text-white shadow-soft max-h-[95vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="kiosk-devices-title" className="font-display font-semibold text-lg flex items-center gap-2"><Tablet className="w-5 h-5 text-brand-400" aria-hidden="true" /> {tr('Kiosk')}</h2>
            <p className="text-sm text-earth-400">{task.title}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-1" aria-label={tr('Close')}><X className="w-5 h-5" /></button>
        </div>

        <Link to={`/kiosk/${task.id}`} className="btn-primary w-full justify-center mt-4">{tr('Open the kiosk on this device')}</Link>

        <div className="mt-5 border-t border-white/10 pt-4 text-center">
          <p className="font-medium">{tr('Run the kiosk on another device')}</p>
          <p className="text-sm text-earth-300 mt-1">{tr('Scan this with a tablet or another phone to run the check-in kiosk there. Several devices can run it at once.')}</p>
          <div className="mt-3 grid place-items-center">
            {error ? <p className="text-sm text-red-400 py-8" role="alert">{error}</p>
              : url ? <div className="rounded-2xl bg-white p-3"><canvas ref={canvas} aria-label={tr('Kiosk QR code')} /></div>
                : <p className="text-sm text-earth-400 py-8">{tr('Loading…')}</p>}
          </div>
          <p className="text-xs text-earth-500 mt-2">{tr('It works on the day of the task. Anyone with this code can open the kiosk, so share it only with your team. Volunteers still need their own PIN.')}</p>
          <div className="flex flex-wrap justify-center gap-2 mt-3">
            <button type="button" className="btn-secondary btn-sm" onClick={copy} disabled={!url}><Copy className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{tr('Copy link')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={stop} disabled={busy}>{tr('Stop the other devices')}</button>
          </div>
          {msg && <p className="text-sm text-green-400 mt-2" role="status">{msg}</p>}
        </div>
        <CheckinHelpersSection task={task} />
      </div>
    </div>
  )
}
