import { useCallback, useEffect, useState } from 'react'
import { Handshake } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { extrasApi, authToken } from '@/lib/extrasApi.js'
import { tr } from '@/lib/i18n.js'

// Mentor messages (#1837, switch `mentor_matching`, run by the school): the
// student's or mentor's own pairs. The school reads every message, and the
// server refuses emails, phone numbers, links and social accounts.
export default function MentorChatCard() {
  const [pairs, setPairs] = useState([])
  const [open, setOpen] = useState(null)
  useEffect(() => {
    if (!authToken()) return
    extrasApi('/mentors/mine').then((r) => { if (r.ok) setPairs(r.data.pairs || []) })
  }, [])
  if (pairs.length === 0) return null
  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Handshake className="w-4 h-4 text-brand-600" />{' '}{tr('Mentor messages')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Your school set this up and can read every message. Keep contact details out: talk here.')}</p>
      <div className="flex flex-wrap gap-2 mt-3">
        {pairs.map((p) => (
          <button key={p.id} type="button" className={open === p.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setOpen(open === p.id ? null : p.id)}>
            {p.iAm === 'student' ? tr('Your mentor: {name}', { name: p.with }) : tr('Your student: {name}', { name: p.with })}
          </button>
        ))}
      </div>
      {open && <Thread pairId={open} />}
    </Card>
  )
}

function Thread({ pairId }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const r = await extrasApi(`/mentors/pairs/${encodeURIComponent(pairId)}/messages`)
    if (r.ok) setMessages(r.data.messages || [])
  }, [pairId])
  useEffect(() => { load() }, [load])
  const send = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await extrasApi(`/mentors/pairs/${encodeURIComponent(pairId)}/messages`, { method: 'POST', body: { body: text } })
    setBusy(false)
    if (!r.ok) { setError(r.data.error || tr('Could not send that.')); return }
    setText(''); load()
  }
  return (
    <div className="mt-3">
      <ul className="space-y-2 max-h-72 overflow-auto">
        {messages.map((m) => (
          <li key={m.id} className={`text-sm rounded-xl px-3 py-2 ${m.mine ? 'bg-brand-600/10 ml-8' : 'bg-earth-100 dark:bg-white/5 mr-8'}`}>
            <span className="block text-xs text-earth-500">{m.mine ? tr('You') : m.from} · {new Date(m.at).toLocaleString()}</span>
            <span className="whitespace-pre-line">{m.body}</span>
          </li>
        ))}
        {messages.length === 0 && <li className="text-sm text-earth-500">{tr('No messages yet. Say hello.')}</li>}
      </ul>
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input className="input flex-1" maxLength={1000} aria-label={tr('Message')} value={text} onChange={(e) => setText(e.target.value)} required />
        <button className="btn-primary btn-sm" disabled={busy}>{busy ? tr('Sending…') : tr('Send')}</button>
      </form>
      {error && <p role="alert" className="text-sm text-red-500 mt-1">{error}</p>}
    </div>
  )
}
