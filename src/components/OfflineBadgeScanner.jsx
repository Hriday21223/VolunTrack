import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { CloudOff, RefreshCw, ScanLine, X } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'
import { badgeCodeFrom } from '../../server/offlineCheckins.js'

// Offline badge check-in (#1842, part of #1805), on the Task Maker's own kiosk:
// scan a volunteer's badge QR code, with or without signal. Each scan waits on
// this device ({ id, code, at }) and is sent to the server when it's online;
// the server counts a scan id once, so a retry never checks anyone in twice.
// Switch: offline_checkin. The server checks it again when scans are sent.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const QUEUE_KEY = 'voluntrack:offline-scans'
// Remembers that the feature was on, so a kiosk opened with no signal (when
// /features/me can't be read) still shows the scanner.
const ON_KEY = 'voluntrack:offline-checkin-on'
const RETRY_MS = 30 * 1000

const queueKey = (taskId) => `${QUEUE_KEY}:${taskId}`
function readQueue(taskId) {
  try { const v = JSON.parse(localStorage.getItem(queueKey(taskId)) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
function writeQueue(taskId, list) {
  try { localStorage.setItem(queueKey(taskId), JSON.stringify(list)) } catch { /* storage full */ }
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)

function resultText(r) {
  switch (r.result) {
    case 'check_in': return tr('{name} checked in', { name: r.name || '' })
    case 'check_out': return tr('{name} checked out', { name: r.name || '' })
    case 'too_soon': return tr('{name}: scanned again too soon to check out', { name: r.name || '' })
    case 'repeat':
    case 'duplicate': return tr('Already counted')
    case 'already_done': return tr('{name} was already checked out', { name: r.name || '' })
    case 'unknown_badge': return tr('That badge isn’t for an approved volunteer at this event')
    default: return tr('That scan couldn’t be used')
  }
}

export default function OfflineBadgeScanner({ taskId, onSynced }) {
  const live = useFeature('offline_checkin')
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [remembered, setRemembered] = useState(() => { try { return localStorage.getItem(ON_KEY) === '1' } catch { return false } })
  const [queue, setQueue] = useState(() => readQueue(taskId))
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState('')
  const [err, setErr] = useState('')
  const scanner = useRef(null)
  const lastCode = useRef({ code: '', at: 0 })

  useEffect(() => {
    if (!live) return
    try { localStorage.setItem(ON_KEY, '1') } catch { /* ignore */ }
    setRemembered(true)
  }, [live])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const send = useCallback(async () => {
    const waiting = readQueue(taskId)
    if (waiting.length === 0 || busy) return
    setBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/offline-checkins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token') || ''}` },
        body: JSON.stringify({ scans: waiting.slice(0, 200) }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.status === 403 && body.featureOff) {
        try { localStorage.removeItem(ON_KEY) } catch { /* ignore */ }
        setRemembered(false)
      }
      if (!res.ok) { setErr(body.error || tr('Couldn’t send the scans yet. They stay on this device.')); return }
      // Anything the server answered for is done, whatever the answer.
      const answered = new Set((body.results || []).map((r) => r.id))
      const left = readQueue(taskId).filter((s) => !answered.has(s.id))
      writeQueue(taskId, left)
      setQueue(left)
      setErr('')
      const shown = (body.results || []).filter((r) => r.result !== 'duplicate').slice(-1)[0]
      if (shown) setLast(resultText(shown))
      onSynced?.()
    } catch {
      setErr(tr('Couldn’t send the scans yet. They stay on this device.'))
    } finally {
      setBusy(false)
    }
  }, [taskId, busy, onSynced])

  // Send when the connection comes back, and keep trying while scans wait.
  useEffect(() => {
    if (!online || queue.length === 0) return undefined
    send()
    const t = setInterval(send, RETRY_MS)
    return () => clearInterval(t)
  }, [online, queue.length, send])

  const addScan = useCallback((text) => {
    const code = badgeCodeFrom(text)
    if (!code) { setErr(tr('That isn’t a VolunTrack badge.')); return }
    // The camera reads the same badge many times a second: one scan per 3 s.
    const now = Date.now()
    if (lastCode.current.code === code && now - lastCode.current.at < 3000) return
    lastCode.current = { code, at: now }
    const list = [...readQueue(taskId), { id: newId(), code, at: new Date(now).toISOString() }]
    writeQueue(taskId, list)
    setQueue(list)
    setErr('')
    setLast(tr('Badge scanned. Waiting to send.'))
  }, [taskId])

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const s = new Html5Qrcode('offline-badge-reader')
        scanner.current = s
        await s.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, addScan, () => {})
        if (cancelled) s.stop().then(() => s.clear()).catch(() => {})
      } catch {
        if (!cancelled) setErr(tr('Camera unavailable. Allow camera access to scan badges.'))
      }
    })()
    return () => {
      cancelled = true
      const s = scanner.current
      scanner.current = null
      if (s) s.stop().then(() => s.clear()).catch(() => {})
    }
  }, [open, addScan])

  // Off: nothing at all. Offline with the switch remembered: still shown.
  if (!live && !(remembered && !online) && queue.length === 0) return null

  return (
    <div className="rounded-2xl bg-white/5 p-4 mb-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="rounded-xl bg-white/10 px-4 py-2 font-semibold inline-flex items-center gap-2 hover:bg-white/15" onClick={() => setOpen((v) => !v)}>
          {open ? <X className="w-4 h-4" aria-hidden="true" /> : <ScanLine className="w-4 h-4" aria-hidden="true" />}
          {open ? tr('Stop scanning badges') : tr('Scan badges')}
        </button>
        <p role="status" className="text-sm text-white/80 flex-1 min-w-[12rem]">
          {!online && <CloudOff className="inline w-4 h-4 mr-1 -mt-0.5" aria-hidden="true" />}
          {queue.length === 0
            ? (online ? tr('Works without signal: scans wait on this device.') : tr('No signal. Scans wait on this device and send when it’s back.'))
            : queue.length === 1 ? tr('1 scan waiting to send.') : tr('{n} scans waiting to send.', { n: queue.length })}
        </p>
        {online && queue.length > 0 && (
          <button type="button" className="text-sm underline inline-flex items-center gap-1" onClick={send} disabled={busy}>
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" /> {busy ? tr('Sending…') : tr('Send now')}
          </button>
        )}
      </div>
      {open && <div id="offline-badge-reader" className="mt-3 max-w-xs overflow-hidden rounded-xl bg-black min-h-[220px]" />}
      {last && <p className="text-sm text-emerald-300 mt-2">{last}</p>}
      {err && <p role="alert" className="text-sm text-amber-300 mt-2">{err}</p>}
    </div>
  )
}
