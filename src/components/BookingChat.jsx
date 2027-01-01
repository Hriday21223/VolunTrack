import { useCallback, useEffect, useState } from 'react'
import { Mail, Send } from 'lucide-react'
import MakeVideoLink from '@/components/MakeVideoLink.jsx'

// The chat with whoever booked a call, on the call in the admin calendar
// (server/bookingMessages.js). Each message is emailed to them, starting from
// this admin's own draft, and can carry the meeting link. English, like the
// rest of the admin panel.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const fill = (text, v) => text.replace(/\{(name|when|me)\}/g, (_, k) => v[k] ?? '')

export default function BookingChat({ meetingId, name, onLink }) {
  const [d, setD] = useState(null) // { messages, draft, fill, link }
  const [f, setF] = useState(null) // the open email: { subject, body, link }
  const [keep, setKeep] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const url = `${apiUrl}/admin/meetings/${encodeURIComponent(meetingId)}/messages`

  const load = useCallback(() => fetch(url, { headers: headers() }).then(async (r) => {
    const x = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(x.error || 'Could not load the messages.')
    setD(x)
  }).catch((e) => setError(e.message)), [url])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, 10000)
    return () => clearInterval(t)
  }, [load])

  const send = async (e) => {
    e.preventDefault()
    setBusy(true); setError(''); setSaid('')
    try {
      const r = await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify({ ...f, saveDraft: keep }) })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(x.error || 'Could not send the message.')
      setD(x); setF(null); setKeep(false); setSaid(`Sent to ${name}.`)
      onLink?.(x.link)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))

  if (!d) return error ? <p role="alert" className="mt-3 text-red-600">{error}</p> : null
  return (
    <div className="mt-3 border-t border-earth-200 dark:border-white/10 pt-3" data-testid="booking-chat">
      <h4 className="font-semibold">Messages with {name}</h4>
      {d.messages.length === 0 && <p className="text-earth-500">No messages yet.</p>}
      <ul className="mt-2 space-y-2 max-h-72 overflow-y-auto">
        {d.messages.map((m) => (
          <li key={m.id} className={`rounded-lg px-3 py-2 max-w-[85%] w-fit ${m.fromTeam ? 'ml-auto bg-brand-500/15' : 'bg-earth-500/15'}`}>
            <p className="text-xs text-earth-500">{m.fromTeam ? m.name : name} · {new Date(m.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
            {m.subject && <p className="font-medium break-words">{m.subject}</p>}
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
          </li>
        ))}
      </ul>
      {said && !f && <p role="status" className="mt-2 text-brand-700 dark:text-brand-300">{said}</p>}
      {!f ? (
        <button type="button" className="btn-secondary btn-sm mt-3" data-testid="write-email" onClick={() => { setSaid(''); setError(''); setF({ ...d.draft, link: d.link || '' }) }}><Mail className="w-3.5 h-3.5 mr-1" /> Write an email</button>
      ) : (
        <form onSubmit={send} className="mt-3 space-y-3">
          <label className="block">Meeting link (optional)<input className="input w-full" type="url" maxLength={500} placeholder="https://meet.google.com/…" value={f.link} onChange={set('link')} /></label>
          <MakeVideoLink kind="guest" onError={setError} onLink={(link) => setF((x) => ({ ...x, link }))} />
          <p className="text-xs text-earth-500">It becomes the Join button in the email and is saved on this call. Invited guests get a new link too.</p>
          <label className="block">Subject<input className="input w-full" required maxLength={150} value={f.subject} onChange={set('subject')} /></label>
          <label className="block">Message<textarea className="input w-full" required rows={8} maxLength={2000} value={f.body} onChange={set('body')} /></label>
          <p className="text-xs text-earth-500">{'{name}'}, {'{when}'} and {'{me}'} turn into their first name, the time of the call and your name.</p>
          <div className="rounded-lg border border-earth-200 dark:border-white/10 p-3" data-testid="email-preview">
            <p className="text-xs text-earth-500">What {name} gets</p>
            <p className="font-medium break-words">{fill(f.subject, d.fill)}</p>
            <p className="whitespace-pre-wrap break-words">{fill(f.body, d.fill)}</p>
            <p className="mt-1 text-xs text-earth-500">{f.link ? 'Then the Join the call button, and a' : 'A'} link to answer you and to move or cancel the call.</p>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Save this as my draft for next time</label>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? 'Sending…' : <><Send className="w-3.5 h-3.5 mr-1" /> Send</>}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setF(null); setError('') }}>Close</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-red-600">{error}</p>}
    </div>
  )
}
