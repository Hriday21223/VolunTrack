import { useState } from 'react'
import { PlayCircle, Send } from 'lucide-react'
import useResendWait from '@/hooks/useResendWait'
import { formatWait } from '@/lib/resendWait'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Making an inactive account active again (#1170, #1172): email the person a
// PIN, they read it out, it's typed here. `path` is the reactivate route
// without /api (…/reactivate); its /send-pin sends the PIN. Used by Find a
// user (our team) and a school's Student list.
export default function ReactivatePin({ path, onDone }) {
  const [sentTo, setSentTo] = useState(null)
  const [needsId, setNeedsId] = useState(false) // a student with a school ID number on file (#1174)
  const [idNumber, setIdNumber] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  const post = async (url, body) => {
    const res = await fetch(`${apiUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
      body: JSON.stringify(body || {}),
    })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || tr('Something went wrong. Please try again.'))
    return d
  }
  const [sentAt, setSentAt] = useState(0)
  const left = useResendWait(sentAt)
  const send = async () => {
    setBusy('send'); setError(null)
    try { const d = await post(`${path}/send-pin`); setSentTo(d.sentTo); setSentAt(Date.now()); setNeedsId(!!d.needsStudentId); setPin('') } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  const confirm = async (e) => {
    e.preventDefault()
    setBusy('confirm'); setError(null)
    try { await post(path, { pin, ...(needsId ? { studentIdNumber: idNumber } : {}) }); onDone?.() } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  return (
    <div className="mt-2 text-sm">
      {!sentTo ? (
        <>
          <p className="text-xs text-earth-500 dark:text-earth-400 mb-1.5">{tr('To make it active, we email them a PIN. They read it out to you, and you type it in. That shows it’s really them.')}</p>
          <button type="button" onClick={send} disabled={!!busy} className="btn-primary btn-sm">
            <Send className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{busy === 'send' ? tr('Sending…') : tr('Email them a PIN')}
          </button>
        </>
      ) : (
        <form onSubmit={confirm} className="space-y-1.5">
          <p className="text-xs text-earth-600 dark:text-earth-300">{tr('A PIN was emailed to {email}. Ask them to read it to you. It works for 30 minutes.', { email: sentTo })}</p>
          {needsId && (
            <div>
              <label className="text-xs text-earth-600 dark:text-earth-300" htmlFor={`reactivate-id-${path}`}>{tr('Their school ID number (ask them for it)')}</label>
              <input id={`reactivate-id-${path}`} className="input w-48 py-1 text-sm mt-0.5 block" autoComplete="off" maxLength={40} value={idNumber} onChange={(e) => setIdNumber(e.target.value)} />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="input w-32 py-1 text-sm tracking-widest"
              inputMode="numeric" autoComplete="off" maxLength={7}
              value={pin} onChange={(e) => setPin(e.target.value)}
              aria-label={tr('PIN they read to you')} placeholder="123456"
            />
            <button type="submit" disabled={!!busy || pin.replace(/\D/g, '').length !== 6 || (needsId && !idNumber.trim())} className="btn-primary btn-sm">
              <PlayCircle className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{busy === 'confirm' ? tr('Checking…') : tr('Make active')}
            </button>
            <button type="button" onClick={send} disabled={!!busy || left > 0} className="btn-ghost btn-sm">{left > 0 ? tr('Send a new PIN in {time}', { time: formatWait(left) }) : tr('Send a new PIN')}</button>
          </div>
        </form>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-300 mt-1" role="alert">{error}</p>}
    </div>
  )
}
