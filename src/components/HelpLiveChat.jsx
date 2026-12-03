import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Send, ArrowLeft, ImagePlus, X } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { CONTACT_DRAFT_KEY } from '@/lib/contactDraft.js'
import Turnstile from '@/components/Turnstile.jsx'
import { startChat, readChat, sendChat, endChat, saveChat, forgetChat, chatImageUrl, shrinkImage } from '@/lib/helpChat.js'
import ChatImage from '@/components/ChatImage.jsx'

const POLL_MS = 4000
const QUIET_MS = 3 * 60 * 1000 // no one has joined after this → offer Contact

function MessageImage({ chat, id }) {
  const load = useCallback(() => chatImageUrl(chat, id), [chat, id])
  return <ChatImage load={load} alt={tr('Picture')} className="mt-1" />
}

function systemText(body) {
  return body === 'ended_by_team' || body === 'ended_by_visitor' ? tr('This chat has ended.') : ''
}

// The live help desk inside the help box (#1128). Without a chat yet it shows
// the start form; with one it shows the conversation, polling while visible.
export default function HelpLiveChat({ chat, setChat, defaultName, draft, page, onBack, onClosePanel, onActivity }) {
  const [name, setName] = useState(defaultName || '')
  const [first, setFirst] = useState(draft || '')
  const [captcha, setCaptcha] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [messages, setMessages] = useState([])
  const [status, setStatus] = useState('waiting')
  const [agent, setAgent] = useState(null)
  const [text, setText] = useState('')
  const [picture, setPicture] = useState(null) // data: URL waiting to be sent
  const fileRef = useRef(null)
  const [startedAt] = useState(() => Date.now())
  const [, tick] = useState(0)
  const lastAt = useRef(null)
  const listRef = useRef(null)

  // Load and follow the chat.
  useEffect(() => {
    if (!chat) return undefined
    let stop = false
    let timer
    lastAt.current = null
    setMessages([])
    async function poll() {
      if (stop) return
      if (document.visibilityState === 'visible') {
        try {
          const d = await readChat(chat, lastAt.current)
          if (stop) return
          setStatus(d.status)
          setAgent(d.agent)
          if (d.messages.length) {
            lastAt.current = d.messages.at(-1).at
            setMessages((m) => {
              const seen = new Set(m.map((x) => x.id))
              return [...m, ...d.messages.filter((x) => !seen.has(x.id))]
            })
            onActivity?.(d.messages)
          }
          if (d.status === 'closed') return
        } catch (e) {
          if (e.status === 404) { forgetChat(); setChat(null); return }
        }
      }
      tick((n) => n + 1)
      timer = setTimeout(poll, POLL_MS)
    }
    poll()
    return () => { stop = true; clearTimeout(timer) }
  }, [chat, setChat, onActivity])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  async function start(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const c = await startChat({ name: name.trim(), message: first.trim(), page, turnstileToken: captcha })
      saveChat(c)
      setChat(c)
    } catch (err) {
      setError(err.status && err.status < 500 && err.status !== 503 ? err.message : tr('Could not start the chat. Please send us a message instead.'))
      setCaptcha('')
      setCaptchaKey((k) => k + 1)
    } finally { setBusy(false) }
  }

  async function pickPicture(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try { setPicture(await shrinkImage(file)) } catch { setError(tr('Could not add that picture. Try another one.')) }
  }

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if ((!body && !picture) || !chat) return
    setError('')
    setBusy(true)
    try {
      await sendChat(chat, body, picture || undefined)
      setText('')
      setPicture(null)
      const d = await readChat(chat, lastAt.current)
      if (d.messages.length) {
        lastAt.current = d.messages.at(-1).at
        setMessages((m) => {
          const seen = new Set(m.map((x) => x.id))
          return [...m, ...d.messages.filter((x) => !seen.has(x.id))]
        })
      }
      setStatus(d.status)
    } catch (err) {
      if (err.data?.closed) setStatus('closed')
      else setError(tr('Could not send. Try again.'))
    } finally { setBusy(false) }
  }

  async function finish() {
    if (!chat) return
    try { await endChat(chat) } catch { /* already gone */ }
    setStatus('closed')
  }

  function startOver() {
    forgetChat()
    setChat(null)
    setMessages([])
    setStatus('waiting')
    setAgent(null)
  }

  function toContact() {
    const words = messages.filter((m) => m.sender === 'visitor').map((m) => m.body).join('\n') || first
    try { if (words) sessionStorage.setItem(CONTACT_DRAFT_KEY, words.slice(0, 2000)) } catch { /* private mode */ }
    onClosePanel?.()
  }

  if (!chat) {
    return (
      <form onSubmit={start} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs underline">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Back to answers')}
        </button>
        <p className="text-sm">{tr('Someone from the VolunTrack team will join this chat. Your name and messages are kept for 90 days.')}</p>
        <div>
          <label htmlFor="help-chat-name" className="block text-xs font-medium mb-1">{tr('Your name')}</label>
          <input id="help-chat-name" className="input w-full" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="given-name" required />
        </div>
        <div>
          <label htmlFor="help-chat-first" className="block text-xs font-medium mb-1">{tr('Your question')}</label>
          <textarea id="help-chat-first" className="input w-full" rows={3} value={first} maxLength={1000} onChange={(e) => setFirst(e.target.value)} required />
        </div>
        <Turnstile key={captchaKey} onVerify={setCaptcha} action="help_chat" />
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error} <Link to="/contact" onClick={toContact} className="underline">{tr('Send a message instead')}</Link></p>}
        <button type="submit" className="btn-primary w-full" disabled={busy || !name.trim() || !first.trim()}>{tr('Start chat')}</button>
      </form>
    )
  }

  const quiet = status === 'waiting' && Date.now() - startedAt > QUIET_MS
  return (
    <>
      <div className="px-4 py-2 text-xs border-b border-earth-200 dark:border-white/10" aria-live="polite">
        {status === 'closed' ? tr('This chat has ended.') : agent ? tr("You're chatting with {name}", { name: agent }) : tr('Waiting for someone from our team…')}
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2" aria-live="polite">
        {messages.map((m) => (
          m.sender === 'system' ? (
            <p key={m.id} className="text-center text-xs text-earth-500">{systemText(m.body)}</p>
          ) : (
            <div key={m.id} className={`flex ${m.sender === 'visitor' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${m.sender === 'visitor' ? 'bg-brand-600 text-white' : 'bg-earth-100 dark:bg-white/5'}`}>
                {m.sender === 'admin' && <span className="block text-[0.6875rem] font-semibold opacity-75">{m.name || tr('VolunTrack team')}</span>}
                {m.image && <MessageImage chat={chat} id={m.id} />}
                {m.body}
              </div>
            </div>
          )
        ))}
        {quiet && (
          <div className="rounded-2xl bg-earth-100 dark:bg-white/5 px-3 py-2 text-sm">
            {tr("No one has joined yet. You can keep waiting, or send us a message and we'll reply by email.")}{' '}
            <Link to="/contact" onClick={toContact} className="underline">{tr('Send a message instead')}</Link>
          </div>
        )}
      </div>
      <div className="px-4 pt-2 pb-3 border-t border-earth-200 dark:border-white/10 space-y-2">
        {status === 'closed' ? (
          <button type="button" onClick={startOver} className="btn-secondary w-full">{tr('Start a new chat')}</button>
        ) : (
          <>
            {picture && (
              <div className="relative w-fit">
                <img src={picture} alt={tr('Picture')} className="max-h-24 rounded-lg" />
                <button type="button" onClick={() => setPicture(null)} className="absolute -top-2 -right-2 rounded-full bg-earth-700 text-white p-0.5" aria-label={tr('Remove picture')}>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <form onSubmit={send} className="flex gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" className="hidden" onChange={pickPicture} />
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost px-2" aria-label={tr('Add a picture')} title={tr('Add a picture')} disabled={busy}>
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
              </button>
              <label htmlFor="help-chat-input" className="sr-only">{tr('Type a message')}</label>
              <input id="help-chat-input" className="input flex-1" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={tr('Type a message')} autoComplete="off" />
              <button type="submit" className="btn-primary" disabled={busy || (!text.trim() && !picture)} aria-label={tr('Send')}>
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
            {error && <p className="text-xs text-red-600 dark:text-red-400" role="alert">{error}</p>}
            <div className="flex justify-between text-xs text-earth-500">
              <button type="button" onClick={onBack} className="underline">{tr('Back to answers')}</button>
              <button type="button" onClick={finish} className="underline">{tr('End chat')}</button>
            </div>
          </>
        )}
      </div>
    </>
  )
}
