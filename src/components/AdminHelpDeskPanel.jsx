import { useCallback, useEffect, useRef, useState } from 'react'
import { Send, BookPlus, Trash2, Circle, X, ImagePlus } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { roleLabel } from '@/lib/roleLabels.js'
import { shrinkImage } from '@/lib/helpChat.js'
import ChatImage from '@/components/ChatImage.jsx'

// Admin → Help desk (#1128): people who pressed *Talk to a person* in the
// help box wait here. Any admin replies (the first reply joins the chat),
// ends it, or saves a good reply as a help answer, which the help assistant
// then gives to everyone. English only, like the rest of the admin panel.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const LIST_MS = 5000
const CHAT_MS = 4000
const MAX_BODY = 1000
const MAX_QUESTION = 200
const MAX_ANSWER = 2000

async function call(path, options = {}) {
  const headers = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
  if (options.body) headers['Content-Type'] = 'application/json'
  const r = await fetch(`${apiUrl}/help-desk${path}`, { ...options, headers })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.')
  return d
}

function timeLabel(iso) {
  const d = new Date(iso)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function waitingFor(iso) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  return min < 1 ? 'just now' : min < 60 ? `${min} min` : `${Math.round(min / 60)} h`
}

// A picture in a chat (#1130), fetched with the admin's sign-in.
function AdminImage({ chatId, id }) {
  const load = useCallback(async () => {
    const r = await fetch(`${apiUrl}/help-desk/admin/chats/${encodeURIComponent(chatId)}/images/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
    if (!r.ok) throw new Error('Picture not found')
    return URL.createObjectURL(await r.blob())
  }, [chatId, id])
  return <ChatImage load={load} alt="Picture" className="mt-1" />
}

const SYSTEM = { ended_by_team: 'The team ended this chat.', ended_by_visitor: 'They ended this chat.' }

function ChatRow({ c, active, onPick }) {
  return (
    <button
      type="button"
      onClick={() => onPick(c.id)}
      aria-current={active ? 'true' : undefined}
      className={`w-full rounded-lg px-3 py-2 text-left text-sm ${active ? 'bg-brand-100 dark:bg-brand-900/40' : 'hover:bg-earth-100 dark:hover:bg-earth-800'}`}
    >
      <span className="flex items-center gap-1.5">
        {c.status !== 'closed' && <Circle className={`w-2 h-2 shrink-0 ${c.online ? 'fill-green-500 text-green-500' : 'fill-earth-400 text-earth-400'}`} aria-label={c.online ? 'Online' : 'Away'} />}
        <span className={`truncate flex-1 ${c.needs_reply ? 'font-semibold' : ''}`}>{c.name}</span>
        {c.status === 'waiting' && <span className="text-[0.625rem] rounded-full bg-amber-500 text-white px-1.5">waiting {waitingFor(c.created_at)}</span>}
        {c.status === 'open' && c.needs_reply && <span className="text-[0.625rem] rounded-full bg-red-500 text-white px-1.5">reply</span>}
      </span>
      {c.last_body && <span className="block truncate text-xs text-earth-500">{c.last_body}</span>}
    </button>
  )
}

function SaveAnswerForm({ chatId, question, answer, onDone }) {
  const [q, setQ] = useState(question.slice(0, MAX_QUESTION))
  const [a, setA] = useState(answer.slice(0, MAX_ANSWER))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await call('/admin/answers', { method: 'POST', body: JSON.stringify({ question: q, answer: a, chatId }) })
      onDone(true)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="px-4 py-3 border-t border-earth-200 dark:border-earth-700 space-y-2 bg-earth-50 dark:bg-earth-900/40">
      <p className="text-xs text-earth-500">The help assistant will give this answer to anyone who asks something like the question. Write it for everyone: no names, emails or account details.</p>
      <label className="block text-xs font-medium">Question
        <input className="input w-full mt-1" value={q} maxLength={MAX_QUESTION} onChange={(e) => setQ(e.target.value)} required />
      </label>
      <label className="block text-xs font-medium">Answer
        <textarea className="input w-full mt-1" rows={4} value={a} maxLength={MAX_ANSWER} onChange={(e) => setA(e.target.value)} required />
      </label>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-ghost btn-sm" onClick={() => onDone(false)}>Cancel</button>
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !q.trim() || !a.trim()}>Save help answer</button>
      </div>
    </form>
  )
}

function SavedAnswers({ onClose }) {
  const [answers, setAnswers] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => call('/admin/answers').then((d) => setAnswers(d.answers)).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])
  async function remove(id) {
    if (!window.confirm('Delete this help answer? The help assistant will stop giving it.')) return
    try { await call(`/admin/answers/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() } catch (e) { setError(e.message) }
  }
  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">Help answers the assistant learned</h3>
        <button type="button" onClick={onClose} className="p-1 rounded hover:bg-earth-100 dark:hover:bg-earth-800" aria-label="Close"><X className="w-4 h-4" /></button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {answers?.length === 0 && <p className="text-sm text-earth-500">None yet. Open a chat and press <em>Save as help answer</em> on a good reply.</p>}
      <ul className="space-y-2">
        {(answers || []).map((a) => (
          <li key={a.id} className="rounded-lg border border-earth-200 dark:border-earth-700 p-3 text-sm">
            <div className="flex gap-2">
              <p className="font-semibold flex-1">{a.question}</p>
              <button type="button" onClick={() => remove(a.id)} className="p-1 rounded hover:bg-earth-100 dark:hover:bg-earth-800" aria-label="Delete help answer"><Trash2 className="w-4 h-4" /></button>
            </div>
            <p className="whitespace-pre-line text-earth-700 dark:text-earth-200">{a.answer}</p>
            <p className="text-xs text-earth-500 mt-1">Saved {timeLabel(a.created_at)}{a.created_by_name ? ` by ${a.created_by_name}` : ''}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function AdminHelpDeskPanel({ onCountChange }) {
  const [chats, setChats] = useState(null)
  const [current, setCurrent] = useState(null)
  const [messages, setMessages] = useState([])
  const [info, setInfo] = useState({ status: null, online: false })
  const [text, setText] = useState('')
  const [picture, setPicture] = useState(null)
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [showAnswers, setShowAnswers] = useState(false)
  const lastAt = useRef(null)
  const listRef = useRef(null)

  const loadList = useCallback(() => call('/admin/chats').then((d) => {
    setChats(d.chats)
    onCountChange?.(d.chats.filter((c) => c.needs_reply).length)
  }).catch((e) => setError(e.message)), [onCountChange])

  useEffect(() => {
    loadList()
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadList() }, LIST_MS)
    return () => clearInterval(t)
  }, [loadList])

  const loadChat = useCallback(async (id) => {
    const d = await call(`/admin/chats/${encodeURIComponent(id)}/messages${lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : ''}`)
    setInfo({ status: d.status, online: d.online })
    if (d.messages.length) {
      lastAt.current = d.messages.at(-1).at
      setMessages((m) => {
        const seen = new Set(m.map((x) => x.id))
        return [...m, ...d.messages.filter((x) => !seen.has(x.id))]
      })
    }
  }, [])

  useEffect(() => {
    if (!current) return undefined
    lastAt.current = null
    setMessages([])
    setSaving(false)
    setSaved('')
    loadChat(current).catch((e) => setError(e.message))
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadChat(current).catch(() => {}) }, CHAT_MS)
    return () => clearInterval(t)
  }, [current, loadChat])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  async function send(e) {
    e.preventDefault()
    if ((!text.trim() && !picture) || !current) return
    setBusy(true)
    setError('')
    try {
      await call(`/admin/chats/${encodeURIComponent(current)}/messages`, { method: 'POST', body: JSON.stringify({ body: text.trim(), image: picture || undefined }) })
      setText('')
      setPicture(null)
      await loadChat(current)
      loadList()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function pickPicture(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try { setPicture(await shrinkImage(file)) } catch { setError('Could not add that picture. Try another one.') }
  }

  async function end() {
    if (!current || !window.confirm('End this chat? They will see that it has ended.')) return
    try {
      await call(`/admin/chats/${encodeURIComponent(current)}/end`, { method: 'POST' })
      await loadChat(current)
      loadList()
    } catch (err) { setError(err.message) }
  }

  const chat = chats?.find((c) => c.id === current)
  const active = (chats || []).filter((c) => c.status !== 'closed')
  const closed = (chats || []).filter((c) => c.status === 'closed')
  const firstQuestion = messages.find((m) => m.sender === 'visitor')?.body || ''
  const lastReply = [...messages].reverse().find((m) => m.sender === 'admin')?.body || ''

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-earth-500">People who press <em>Talk to a person</em> in the Help box wait here. The main admin gets an email when someone starts waiting (at most every 15 minutes).</p>
        <button type="button" onClick={() => setShowAnswers((v) => !v)} className="btn-ghost btn-sm whitespace-nowrap">
          <BookPlus className="w-3.5 h-3.5 mr-1" /> Help answers
        </button>
      </div>
      {showAnswers && <SavedAnswers onClose={() => setShowAnswers(false)} />}

      <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
        <Card className="p-2 h-fit">
          <h3 className="px-3 pt-1 pb-1 text-xs font-semibold uppercase tracking-wide text-earth-500">Now</h3>
          <ul className="space-y-1" aria-label="Open chats">
            {chats && active.length === 0 && <li className="px-3 py-1 text-xs text-earth-500">No one is waiting.</li>}
            {active.map((c) => <li key={c.id}><ChatRow c={c} active={current === c.id} onPick={setCurrent} /></li>)}
          </ul>
          {closed.length > 0 && (
            <>
              <h3 className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-earth-500">Ended (last 14 days)</h3>
              <ul className="space-y-1" aria-label="Ended chats">
                {closed.map((c) => <li key={c.id}><ChatRow c={c} active={current === c.id} onPick={setCurrent} /></li>)}
              </ul>
            </>
          )}
        </Card>

        <Card className="p-0 flex flex-col h-[32rem] min-w-0">
          {!chat ? (
            <p className="m-auto text-sm text-earth-500 px-4 text-center">Pick a chat on the left.</p>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-earth-200 dark:border-earth-700 flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold truncate">{chat.name}</h2>
                  <p className="text-xs text-earth-500 truncate">
                    {chat.user_role ? `Signed in · ${roleLabel(chat.user_role)}` : 'Visitor (not signed in)'}
                    {chat.page ? ` · asked on ${chat.page}` : ''}
                    {chat.language && chat.language !== 'en' ? ` · language: ${chat.language}` : ''}
                    {info.status !== 'closed' ? (info.online ? ' · online now' : ' · away') : ''}
                    {chat.claimed_name ? ` · with ${chat.claimed_name}` : ''}
                  </p>
                </div>
                {lastReply && !saving && (
                  <button type="button" onClick={() => setSaving(true)} className="btn-ghost btn-sm whitespace-nowrap" title="Teach the help assistant this answer">
                    <BookPlus className="w-3.5 h-3.5 mr-1" /> Save as help answer
                  </button>
                )}
                {info.status !== 'closed' && <button type="button" onClick={end} className="btn-ghost btn-sm whitespace-nowrap">End chat</button>}
              </div>
              <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
                {messages.map((m) => (
                  m.sender === 'system' ? (
                    <p key={m.id} className="text-center text-xs text-earth-500">{SYSTEM[m.body] || m.body} · {timeLabel(m.at)}</p>
                  ) : (
                    <div key={m.id} className={`flex ${m.sender === 'admin' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${m.sender === 'admin' ? 'bg-brand-600 text-white' : 'bg-earth-100 dark:bg-earth-800'}`}>
                        <span className="block text-[0.6875rem] opacity-75">{m.sender === 'admin' ? (m.name || 'Team') : chat.name} · {timeLabel(m.at)}</span>
                        {m.image && <AdminImage chatId={current} id={m.id} />}
                        {m.body}
                      </div>
                    </div>
                  )
                ))}
              </div>
              {saved && <p className="px-4 py-2 text-xs text-green-700 dark:text-green-400 border-t border-earth-200 dark:border-earth-700">{saved}</p>}
              {saving && (
                <SaveAnswerForm
                  chatId={current}
                  question={firstQuestion}
                  answer={lastReply}
                  onDone={(ok) => { setSaving(false); if (ok) setSaved('Saved. The help assistant will give this answer from now on.') }}
                />
              )}
              {info.status !== 'closed' && !saving && (
                <form onSubmit={send} className="px-4 py-3 border-t border-earth-200 dark:border-earth-700 flex flex-wrap gap-2">
                  {picture && (
                    <div className="relative w-full">
                      <img src={picture} alt="Picture to send" className="max-h-24 rounded-lg" />
                      <button type="button" onClick={() => setPicture(null)} className="absolute top-0 left-0 rounded-full bg-earth-700 text-white p-0.5" aria-label="Remove picture"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  )}
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" className="hidden" onChange={pickPicture} />
                  <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost px-2" aria-label="Add a picture" title="Add a picture" disabled={busy}><ImagePlus className="w-5 h-5" /></button>
                  <label htmlFor="help-desk-reply" className="sr-only">Reply</label>
                  <textarea
                    id="help-desk-reply"
                    className="input flex-1"
                    rows={2}
                    value={text}
                    maxLength={MAX_BODY}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
                    placeholder={chat.status === 'waiting' ? 'Reply to join this chat' : 'Reply'}
                  />
                  <button type="submit" className="btn-primary" disabled={busy || (!text.trim() && !picture)} aria-label="Send"><Send className="w-4 h-4" /></button>
                </form>
              )}
              {error && <p className="px-4 pb-2 text-xs text-red-600" role="alert">{error}</p>}
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
