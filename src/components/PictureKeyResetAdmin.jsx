import { useState } from 'react'
import { Images, Send } from 'lucide-react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Find a user → reset someone's picture key (server/pictureKeyReset.js): we
// email them a PIN, they read it out, it's typed here, and they're emailed a
// one-time link to pick a new one. English only, like the admin panel.
export default function PictureKeyResetAdmin({ userId }) {
  const [sentTo, setSentTo] = useState(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const base = `${apiUrl}/admin/users/${encodeURIComponent(userId)}/picture-key`
  const post = async (url, body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }, body: JSON.stringify(body || {}) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || 'Something went wrong. Please try again.')
    return d
  }
  const send = async () => {
    setBusy('send'); setError(null)
    try { const d = await post(`${base}/send-pin`); setSentTo(d.sentTo); setPin('') } catch (e) { setError(e.message) } finally { setBusy(null) }
  }
  const check = async (e) => {
    e.preventDefault()
    setBusy('check'); setError(null)
    try { const d = await post(`${base}/check-pin`, { pin }); setDone(d.sentTo) } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  return (
    <div className="mt-3 text-sm">
      <p className="font-medium flex items-center gap-1.5"><Images className="w-4 h-4" aria-hidden="true" />Reset picture key</p>
      {done ? (
        <p className="text-xs text-brand-700 dark:text-brand-300 mt-1">PIN checked. A link to pick a new picture key was emailed to {done}. It works once, for 24 hours, and needs their password.</p>
      ) : !sentTo ? (
        <>
          <p className="text-xs text-earth-500 dark:text-earth-400 mt-1 mb-1.5">We email them a PIN. They read it out to you, you type it here, and then they get a link to pick a new picture key.</p>
          <button type="button" onClick={send} disabled={!!busy} className="btn-secondary btn-sm">
            <Send className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{busy === 'send' ? 'Sending…' : 'Email them a PIN'}
          </button>
        </>
      ) : (
        <form onSubmit={check} className="space-y-1.5 mt-1">
          <p className="text-xs text-earth-600 dark:text-earth-300">A PIN was emailed to {sentTo}. Ask them to read it to you. It works for 30 minutes.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="input w-32 py-1 text-sm tracking-widest" inputMode="numeric" autoComplete="off" maxLength={7} value={pin} onChange={(e) => setPin(e.target.value)} aria-label="PIN they read to you" placeholder="123456" />
            <button type="submit" disabled={!!busy || pin.replace(/\D/g, '').length !== 6} className="btn-primary btn-sm">{busy === 'check' ? 'Checking…' : 'Check PIN and send the link'}</button>
            <button type="button" onClick={send} disabled={!!busy} className="btn-ghost btn-sm">Send a new PIN</button>
          </div>
        </form>
      )}
      {error && <p className="text-xs text-red-600 dark:text-red-300 mt-1" role="alert">{error}</p>}
    </div>
  )
}
