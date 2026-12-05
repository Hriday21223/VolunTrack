import { useEffect, useRef, useState } from 'react'
import { Send, Loader2 } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { timeLabel } from '@/lib/schoolChat.js'

// One conversation between a student and their school (#1174): the messages
// and a box to write in. `mine` is which side is reading ('student'|'school').
export default function ChatThread({ messages, mine, onSend, placeholder, disabled }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const end = useRef(null)

  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }) }, [messages.length])

  const submit = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true); setError(null)
    try { await onSend(text.trim()); setText('') } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div>
      <div className="max-h-[26rem] overflow-y-auto space-y-2 py-2" aria-live="polite">
        {messages.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{tr('No messages yet.')}</p>}
        {messages.map((m) => {
          const own = m.sender === mine
          return (
            <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${own ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-white/10 text-gray-900 dark:text-gray-100'}`}>
                {m.body}
                <div className={`mt-1 text-[11px] ${own ? 'text-white/75' : 'text-gray-500 dark:text-gray-400'}`}>
                  {m.from && !own ? `${m.from} · ` : ''}{timeLabel(m.at)}
                </div>
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2 items-end">
        <label className="sr-only" htmlFor="chat-text">{tr('Message')}</label>
        <textarea
          id="chat-text" className="input flex-1" rows={2} maxLength={2000}
          value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder}
          disabled={disabled}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) submit(e) }}
        />
        <button type="submit" className="btn-primary" disabled={busy || disabled || !text.trim()} aria-label={tr('Send')}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </div>
  )
}
