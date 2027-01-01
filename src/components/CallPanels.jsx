import { useEffect, useRef, useState } from 'react'
import { Hand, MicOff, Send, UserX, X } from 'lucide-react'
import { MAX_CHAT } from '@/lib/callMessages.js'
import { tr } from '@/lib/i18n.js'

// The side panel of a video call (VideoCall.jsx): the chat, and for our team
// who's in. Over the pictures on a phone, beside them on a computer.
function Panel({ title, onClose, children }) {
  return (
    <aside aria-label={title} className="absolute inset-0 z-10 sm:static sm:w-80 flex flex-col bg-[#101c14] sm:border-l border-white/10">
      <div className="flex items-center justify-between p-3 border-b border-white/10">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label={tr('Close')} className="p-1 rounded hover:bg-white/10"><X className="w-5 h-5" aria-hidden="true" /></button>
      </div>
      {children}
    </aside>
  )
}

export function ChatPanel({ chat, onSend, onClose }) {
  const [text, setText] = useState('')
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length])
  const submit = async (e) => {
    e.preventDefault()
    const t = text.trim()
    if (t && await onSend({ t: 'chat', text: t })) setText('')
  }
  return (
    <Panel title={tr('Chat')} onClose={onClose}>
      <div role="log" aria-live="polite" className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-sm text-left" data-testid="call-chat">
        <p className="text-white/60 text-xs">{tr('Only people in the call see this. It’s gone when you leave.')}</p>
        {chat.map((m) => (
          <div key={m.id}>
            <p className="text-xs text-white/60">{m.mine ? tr('You') : m.name || tr('Guest')}</p>
            <p className="whitespace-pre-wrap break-words" dir="auto">{m.text}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="p-3 flex gap-2 border-t border-white/10">
        <input className="input flex-1 min-w-0" maxLength={MAX_CHAT} aria-label={tr('Message')} placeholder={tr('Message')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn-primary px-3" aria-label={tr('Send')}><Send className="w-4 h-4" aria-hidden="true" /></button>
      </form>
    </Panel>
  )
}

// Our team only, so English only like the rest of the admin side.
export function PeoplePanel({ people, me, hands, isTeam, onMute, onRemove, onClose }) {
  return (
    <Panel title="People" onClose={onClose}>
      <ul className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 text-sm text-left" data-testid="call-people">
        {people.map((p) => (
          <li key={p.identity} className="flex items-center gap-2">
            <span className="flex-1 min-w-0 truncate">{p.name || 'Guest'}{p === me ? ' (you)' : isTeam(p) ? ' · VolunTrack' : ''}</span>
            {hands.includes(p.identity) && <Hand className="w-4 h-4 text-amber-300" aria-label="Hand raised" />}
            {p !== me && (p.isMicrophoneEnabled
              ? <button type="button" className="px-2 py-1 rounded bg-white/10 hover:bg-white/20" onClick={() => onMute(p)}>Mute</button>
              : <MicOff className="w-4 h-4 text-white/60" aria-label="Microphone off" />)}
            {p !== me && !isTeam(p) && <button type="button" className="p-1.5 rounded bg-red-600/80 hover:bg-red-600" aria-label={`Remove ${p.name || 'this guest'}`} title="Remove" onClick={() => onRemove(p)}><UserX className="w-4 h-4" aria-hidden="true" /></button>}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export function Door({ waiting, busy, onAnswer }) {
  if (!waiting.length) return null
  return (
    <ul role="status" className="p-2 space-y-1 bg-brand-800 text-sm max-h-40 overflow-y-auto" data-testid="call-door">
      {waiting.map((w) => (
        <li key={w.id} className="flex items-center justify-center gap-3">
          <span className="truncate"><strong>{w.name}</strong> wants to join</span>
          <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => onAnswer(w, true)}>Let in</button>
          <button type="button" className="underline" disabled={busy} onClick={() => onAnswer(w, false)}>Refuse</button>
        </li>
      ))}
    </ul>
  )
}
