import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Send, ArrowLeft, ImagePlus, X, Clock, ThumbsUp, ThumbsDown } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { CONTACT_DRAFT_KEY } from '@/lib/contactDraft.js'
import Turnstile from '@/components/Turnstile.jsx'
import { deskStatus, startChat, readChat, sendChat, endChat, rateChat, saveChat, forgetChat, chatImageUrl, shrinkImage } from '@/lib/helpChat.js'
import ChatImage from '@/components/ChatImage.jsx'

const POLL_MS = 4000
const QUIET_MS = 3 * 60 * 1000 // no one has joined after this → offer Contact

function MessageImage({ chat, id }) {
  const load = useCallback(() => chatImageUrl(chat, id), [chat, id])
  return <ChatImage load={load} alt={tr('Picture')} className="mt-1" />
}

function systemText(m) {
  const name = m.name || tr('VolunTrack team')
  switch (m.body) {
    case 'ended_by_team':
    case 'ended_by_visitor': return tr('This chat has ended.')
    case 'joined': return tr('{name} joined the chat. This chat is recorded, so please be kind to our helper.', { name })
    case 'transferred': return tr('You were passed to {name}, who will help you from here.', { name })
    case 'returned': return tr("You're back in line. The next person on our team will help you.")
    default: return ''
  }
}

// 0:42, 12:05, 1:02:09
function clock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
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
  const [joinedAt, setJoinedAt] = useState(null) // from the server, so a reload doesn't reset the timer
  const [position, setPosition] = useState(null)
  const [estimate, setEstimate] = useState(null)
  const [desk, setDesk] = useState(null) // { accepting, noHelper, estimateMinutes } before a chat starts
  const [canRate, setCanRate] = useState(false)
  const [rating, setRating] = useState(null) // 'up' | 'down' once picked
  const [ratingNote, setRatingNote] = useState('')
  const [rated, setRated] = useState(false)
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
          if (d.createdAt) setJoinedAt(new Date(d.createdAt).getTime())
          setPosition(d.position ?? null)
          setCanRate(Boolean(d.canRate))
          if (d.rated) setRated(true)
          setEstimate(d.estimateMinutes ?? null)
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

  // Before a chat: is the team taking chats right now?
  useEffect(() => {
    if (chat) return undefined
    let gone = false
    deskStatus().then((d) => { if (!gone) setDesk(d) }).catch(() => { if (!gone) setDesk({ accepting: true, estimateMinutes: null }) })
    return () => { gone = true }
  }, [chat])

  // The wait timer ticks every second while waiting.
  useEffect(() => {
    if (!chat || status !== 'waiting') return undefined
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [chat, status])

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
      if (err.data?.closedHours) setDesk({ accepting: false, noHelper: Boolean(err.data.noHelper), estimateMinutes: null })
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
    setJoinedAt(null)
    setPosition(null)
    setEstimate(null)
    setCanRate(false)
    setRating(null)
    setRatingNote('')
    setRated(false)
  }

  async function sendRating(e) {
    e?.preventDefault()
    if (!rating || !chat) return
    try { await rateChat(chat, rating, ratingNote.trim()) } catch { /* already rated */ }
    setRated(true)
  }

  // After an ended chat: a last poll so the rating offer appears.
  useEffect(() => {
    if (!chat || status !== 'closed' || canRate || rated) return undefined
    const t = setTimeout(() => readChat(chat).then((d) => { setCanRate(Boolean(d.canRate)); if (d.rated) setRated(true) }).catch(() => {}), 1500)
    return () => clearTimeout(t)
  }, [chat, status, canRate, rated])

  function toContact() {
    const words = messages.filter((m) => m.sender === 'visitor').map((m) => m.body).join('\n') || first
    try { if (words) sessionStorage.setItem(CONTACT_DRAFT_KEY, words.slice(0, 2000)) } catch { /* private mode */ }
    onClosePanel?.()
  }

  if (!chat && desk && !desk.accepting) {
    return (
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs underline">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Back to answers')}
        </button>
        <p className="text-sm">{desk.noHelper ? tr("No one from our team is online right now. Send us a message and we'll reply by email.") : tr("Our team isn't taking new chats right now. Send us a message and we'll reply by email.")}</p>
        <Link to="/contact" onClick={toContact} className="btn-primary w-full text-center">{tr('Send a message instead')}</Link>
      </div>
    )
  }

  if (!chat) {
    return (
      <form onSubmit={start} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs underline">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Back to answers')}
        </button>
        <p className="text-sm">{tr('Someone from the VolunTrack team will join this chat. Your name and messages are kept for 90 days.')}</p>
        <p className="text-sm rounded-lg bg-earth-100 dark:bg-white/5 px-3 py-2">{tr('This chat is recorded. Please be kind to our helpers.')}</p>
        {desk?.estimateMinutes != null && <p className="text-xs text-earth-500">{tr('Estimated wait: about {n} min', { n: desk.estimateMinutes })}</p>}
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

  const waited = joinedAt ? Date.now() - joinedAt : 0
  const quiet = status === 'waiting' && waited > QUIET_MS
  return (
    <>
      <div className="px-4 py-2 text-xs border-b border-earth-200 dark:border-white/10" aria-live="polite">
        {status === 'closed' ? tr('This chat has ended.') : agent ? tr("You're chatting with {name}", { name: agent }) : tr('Waiting for someone from our team…')}
        {status === 'waiting' && joinedAt && (
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-earth-500">
            <span className="flex items-center gap-1" aria-live="off"><Clock className="w-3 h-3" aria-hidden="true" /> {tr('Waiting {time}', { time: clock(waited) })}</span>
            {position != null && <span>{tr("You're number {n} in line", { n: position })}</span>}
            {estimate != null && <span>{tr('Estimated wait: about {n} min', { n: estimate })}</span>}
          </span>
        )}
      </div>
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2" aria-live="polite">
        {messages.map((m) => (
          m.sender === 'system' ? (
            <p key={m.id} className="text-center text-xs text-earth-500">{systemText(m)}</p>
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
          <>
            {canRate && !rated && (
              <form onSubmit={sendRating} className="rounded-xl bg-earth-100 dark:bg-white/5 p-3 space-y-2">
                <p className="text-sm font-medium">{tr('How did we do?')}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setRating('up')} aria-pressed={rating === 'up'} className={`btn-sm ${rating === 'up' ? 'btn-primary' : 'btn-secondary'}`}><ThumbsUp className="w-4 h-4 mr-1" aria-hidden="true" /> {tr('Helpful')}</button>
                  <button type="button" onClick={() => setRating('down')} aria-pressed={rating === 'down'} className={`btn-sm ${rating === 'down' ? 'btn-primary' : 'btn-secondary'}`}><ThumbsDown className="w-4 h-4 mr-1" aria-hidden="true" /> {tr('Not helpful')}</button>
                </div>
                {rating && (
                  <>
                    <label htmlFor="help-chat-rating-note" className="sr-only">{tr('Anything to add? (optional)')}</label>
                    <input id="help-chat-rating-note" className="input w-full" maxLength={500} value={ratingNote} onChange={(e) => setRatingNote(e.target.value)} placeholder={tr('Anything to add? (optional)')} />
                    <button type="submit" className="btn-primary btn-sm">{tr('Send')}</button>
                  </>
                )}
              </form>
            )}
            {rated && <p className="text-sm text-center text-earth-500">{tr('Thanks for telling us!')}</p>}
            <button type="button" onClick={startOver} className="btn-secondary w-full">{tr('Start a new chat')}</button>
          </>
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
