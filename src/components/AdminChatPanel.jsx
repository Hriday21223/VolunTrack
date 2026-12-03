import { useCallback, useEffect, useRef, useState } from 'react'
import { Users, User, Send, Trash2 } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const POLL_MS = 5000
const MAX_BODY = 2000

function authHeaders(json = false) {
  const h = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
  if (json) h['Content-Type'] = 'application/json'
  return h
}

function timeLabel(iso) {
  const d = new Date(iso)
  const today = new Date()
  const sameDay = d.toDateString() === today.toDateString()
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// Admin → Team chat (#1116): every admin can talk to all admins at once or to
// one other admin, without leaving VolunTrack. Polls while the tab is open and
// the page is visible.
export default function AdminChatPanel({ onUnreadChange }) {
  const [rooms, setRooms] = useState(null)
  const [room, setRoom] = useState('team')
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef(null)
  const lastAt = useRef(null)
  const roomRef = useRef(room)
  roomRef.current = room

  const loadRooms = useCallback(async () => {
    try {
      const r = await fetch(`${apiUrl}/admin/chat/rooms`, { headers: authHeaders() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not load the team chat.')
      setRooms(d.rooms)
      onUnreadChange?.(d.total)
    } catch (e) { setError(e.message) }
  }, [onUnreadChange])

  const markRead = useCallback((r) => {
    fetch(`${apiUrl}/admin/chat/read`, { method: 'POST', headers: authHeaders(true), body: JSON.stringify({ room: r }) })
      .then(() => loadRooms()).catch(() => {})
  }, [loadRooms])

  // Full load when the room changes.
  useEffect(() => {
    let cancelled = false
    setMessages([])
    lastAt.current = null
    fetch(`${apiUrl}/admin/chat/messages?room=${encodeURIComponent(room)}`, { headers: authHeaders() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || 'Could not load the messages.')
        if (cancelled) return
        setMessages(d.messages)
        lastAt.current = d.messages.at(-1)?.createdAt || null
        setError('')
        markRead(room)
      })
      .catch((e) => { if (!cancelled) setError(e.message) })
    return () => { cancelled = true }
  }, [room, markRead])

  // Poll for new messages and unread counts while visible.
  useEffect(() => {
    loadRooms()
    const tick = async () => {
      if (document.hidden) return
      const r = roomRef.current
      const after = lastAt.current ? `&after=${encodeURIComponent(lastAt.current)}` : ''
      try {
        const res = await fetch(`${apiUrl}/admin/chat/messages?room=${encodeURIComponent(r)}${after}`, { headers: authHeaders() })
        if (!res.ok || roomRef.current !== r) return
        const d = await res.json()
        if (d.messages.length) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id))
            return [...prev, ...d.messages.filter((m) => !seen.has(m.id))]
          })
          lastAt.current = d.messages.at(-1).createdAt
          markRead(r)
        } else {
          loadRooms()
        }
      } catch { /* try again next tick */ }
    }
    const id = setInterval(tick, POLL_MS)
    return () => clearInterval(id)
  }, [loadRooms, markRead])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  async function send(e) {
    e.preventDefault()
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError('')
    try {
      const r = await fetch(`${apiUrl}/admin/chat/messages`, { method: 'POST', headers: authHeaders(true), body: JSON.stringify({ room, body }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not send the message.')
      setMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]))
      lastAt.current = d.message.createdAt
      setDraft('')
      loadRooms()
    } catch (err) { setError(err.message) } finally { setSending(false) }
  }

  async function remove(id) {
    try {
      const r = await fetch(`${apiUrl}/admin/chat/messages/${encodeURIComponent(id)}`, { method: 'DELETE', headers: authHeaders() })
      if (!r.ok && r.status !== 404) throw new Error('Could not delete the message.')
      setMessages((prev) => prev.filter((m) => m.id !== id))
      loadRooms()
    } catch (err) { setError(err.message) }
  }

  const current = rooms?.find((r) => r.id === room)

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <Card className="p-2 h-fit">
        <ul className="space-y-1" aria-label="Chats">
          {(rooms || [{ id: 'team', name: 'All admins', unread: 0 }]).map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setRoom(r.id)}
                aria-current={room === r.id ? 'true' : undefined}
                className={`w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${room === r.id ? 'bg-brand-100 dark:bg-brand-900/40 font-semibold' : 'hover:bg-earth-100 dark:hover:bg-earth-800'}`}
              >
                {r.id === 'team' ? <Users className="w-4 h-4 shrink-0" /> : <User className="w-4 h-4 shrink-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{r.name}</span>
                  {r.last && <span className="block truncate text-xs text-earth-500">{r.last.mine ? 'You: ' : ''}{r.last.body}</span>}
                </span>
                {r.unread > 0 && (
                  <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center font-bold" aria-label={`${r.unread} unread`}>{r.unread > 99 ? '99+' : r.unread}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {rooms && rooms.length === 1 && (
          <p className="px-3 py-2 text-xs text-earth-500">You're the only admin right now. Invite one from Users → Admin team, and they'll show up here.</p>
        )}
      </Card>

      <Card className="p-0 flex flex-col h-[32rem]">
        <div className="px-4 py-3 border-b border-earth-200 dark:border-earth-700">
          <h2 className="font-semibold">{current?.name || 'All admins'}</h2>
          <p className="text-xs text-earth-500">{room === 'team' ? 'Every admin sees this chat.' : 'Only the two of you see this chat.'}</p>
        </div>
        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3" aria-live="polite">
          {messages.length === 0 && <p className="text-sm text-earth-500 text-center mt-8">No messages yet. Say hi.</p>}
          {messages.map((m) => (
            <div key={m.id} className={`group flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${m.mine ? 'bg-brand-600 text-white' : 'bg-earth-100 dark:bg-earth-800'}`}>
                {!m.mine && <div className="text-xs font-semibold mb-0.5">{m.senderName}</div>}
                <div className="text-sm whitespace-pre-wrap break-words">{m.body}</div>
                <div className={`flex items-center gap-2 mt-1 text-[0.6875rem] ${m.mine ? 'text-white/75' : 'text-earth-500'}`}>
                  <span>{timeLabel(m.createdAt)}</span>
                  {m.mine && (
                    <button type="button" onClick={() => remove(m.id)} className="opacity-60 hover:opacity-100" aria-label="Delete this message" title="Delete">
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
        {error && <p className="px-4 pb-1 text-sm text-red-600" role="alert">{error}</p>}
        <form onSubmit={send} className="flex gap-2 p-3 border-t border-earth-200 dark:border-earth-700">
          <label htmlFor="admin-chat-input" className="sr-only">Message</label>
          <textarea
            id="admin-chat-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAX_BODY))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e) } }}
            rows={1}
            placeholder={room === 'team' ? 'Message all admins' : `Message ${current?.name || ''}`}
            className="input flex-1 resize-none"
          />
          <button type="submit" className="btn-primary" disabled={!draft.trim() || sending} aria-label="Send">
            <Send className="w-4 h-4" />
          </button>
        </form>
      </Card>
    </div>
  )
}
