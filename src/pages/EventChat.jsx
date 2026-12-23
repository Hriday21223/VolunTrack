import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, BellOff, Bell, Ban, Flag, Loader2, MessagesSquare, Send, ShieldCheck, Trash2 } from 'lucide-react'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useSeo } from '@/hooks/useSeo.js'
import { fmtDate } from '@/utils/date.js'
import { timeLabel } from '@/lib/schoolChat.js'
import { eventChatApi, eventChatPath, POLL_MS } from '@/lib/eventChat.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const dayOf = (d) => String(d || '').slice(0, 10)

// Same keys as REPORT_REASONS in server/routes/reports.js.
const REASONS = [
  ['unsafe', () => tr('Unsafe or inappropriate')],
  ['spam', () => tr('Spam or a scam')],
  ['other', () => tr('Something else')],
]

// /event-chat (#1625): the events whose group messages you can see.
function EventChatList() {
  const [state, setState] = useState({ status: 'loading' })
  useEffect(() => {
    eventChatApi('/mine').then((d) => setState({ status: 'ready', ...d })).catch((e) => setState({ status: 'error', error: e.message }))
  }, [])
  if (state.status === 'loading') return <Loader2 className="w-6 h-6 animate-spin text-brand-600 mt-6" aria-label={tr('Loading…')} />
  if (state.status === 'error') return <Card><p className="text-sm text-red-500">{state.error}</p></Card>
  if (state.events.length === 0) {
    return <Card><p className="text-sm text-earth-500">{tr('No event messages yet. Once you’re approved for an event, or you post one, its group messages are here.')}</p></Card>
  }
  return (
    <Card>
      <ul className="divide-y divide-earth-200 dark:divide-white/10">
        {state.events.map((e) => (
          <li key={e.id}>
            <Link to={eventChatPath(e.id)} className="flex items-center gap-3 py-3 hover:opacity-90">
              <MessagesSquare className="w-5 h-5 text-brand-600 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium truncate">{e.title}</span>
                <span className="block text-xs text-earth-500">
                  {fmtDate(dayOf(e.date))}
                  {' · '}
                  {e.place === 'host' ? tr('You’re organizing') : e.place === 'parent' ? tr('Your child is going') : tr('You’re going')}
                  {e.muted ? ` · ${tr('Muted')}` : ''}
                </span>
              </span>
              {e.unread > 0 && <span className="rounded-full bg-red-500 text-white text-xs font-semibold px-2 py-0.5" aria-label={tr('{n} new', { n: e.unread })}>{e.unread}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ReportBox({ taskId, message, onClose }) {
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const send = async () => {
    if (!reason) { setError(tr('Choose a reason.')); return }
    setBusy(true); setError('')
    try {
      await eventChatApi(`/${encodeURIComponent(taskId)}/messages/${encodeURIComponent(message.id)}/report`, { method: 'POST', body: { reason, details } })
      setDone(true)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  if (done) {
    return (
      <div className="mt-2 rounded-xl border border-earth-200 dark:border-white/10 p-3 text-sm" role="status">
        {tr('Thanks. Our team will look at it.')}{' '}
        <button type="button" className="underline" onClick={onClose}>{tr('Close')}</button>
      </div>
    )
  }
  return (
    <div className="mt-2 rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-2 text-sm">
      <p className="font-medium">{tr('Report this message')}</p>
      {REASONS.map(([key, label]) => (
        <label key={key} className="flex items-center gap-2 cursor-pointer">
          <input type="radio" name={`reason-${message.id}`} checked={reason === key} onChange={() => setReason(key)} /> {label()}
        </label>
      ))}
      <textarea className="input" rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={tr('Anything else we should know? (optional)')} aria-label={tr('Details')} />
      {error && <p className="text-red-500" role="alert">{error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm" onClick={send} disabled={busy}>{busy ? tr('Sending…') : tr('Send report')}</button>
        <button type="button" className="btn-ghost btn-sm" onClick={onClose} disabled={busy}>{tr('Cancel')}</button>
      </div>
    </div>
  )
}

function EventChatThread({ taskId }) {
  const [state, setState] = useState({ status: 'loading' })
  const [text, setText] = useState('')
  const [alsoEmail, setAlsoEmail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [reporting, setReporting] = useState(null)
  const [blocking, setBlocking] = useState(null)
  const [blockErr, setBlockErr] = useState('')
  // Block whoever wrote a message (#1649): their messages leave this view at once.
  const block = async (m) => {
    setBlockErr('')
    try {
      const data = await eventChatApi(`/${encodeURIComponent(taskId)}/messages/${encodeURIComponent(m.id)}/block`, { method: 'POST' })
      setBlocking(null)
      setState((st) => ({ ...st, messages: data.messages || st.messages, can: data.can || st.can }))
    } catch (e) { setBlockErr(e.message) }
  }
  const end = useRef(null)
  const path = `/${encodeURIComponent(taskId)}`

  const load = useCallback(async () => {
    try {
      const d = await eventChatApi(path)
      setState({ status: 'ready', ...d })
    } catch (e) {
      setState((s) => (s.status === 'ready' && !e.closed ? s : { status: 'error', error: e.message, closed: e.closed }))
    }
  }, [path])

  useEffect(() => {
    load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, POLL_MS)
    return () => clearInterval(id)
  }, [load])

  const count = state.messages?.length || 0
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }) }, [count])

  const send = async (e) => {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setBusy(true); setError(''); setNote('')
    try {
      const d = await eventChatApi(path, { method: 'POST', body: { body } })
      setState((s) => ({ ...s, messages: d.messages }))
      setText('')
      if (alsoEmail && state.can?.moderate) {
        // The organizer's email to everyone (also reaches volunteers who
        // signed up without an account).
        const token = localStorage.getItem('voluntrack:auth_token')
        const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/message`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ message: body }),
        })
        const x = await res.json().catch(() => ({}))
        setNote(res.ok ? tr('Posted, and emailed to {n} people.', { n: x.sent ?? 0 }) : (x.error || tr('Posted, but the email couldn’t be sent.')))
      }
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const remove = async (m) => {
    if (!window.confirm(tr('Delete this message for everyone?'))) return
    try {
      const d = await eventChatApi(`${path}/messages/${encodeURIComponent(m.id)}`, { method: 'DELETE' })
      setState((s) => ({ ...s, messages: d.messages }))
    } catch (err) { setError(err.message) }
  }

  const toggleMute = async () => {
    try {
      const d = await eventChatApi(`${path}/mute`, { method: 'PUT', body: { muted: !state.muted } })
      setState((s) => ({ ...s, muted: d.muted }))
    } catch (err) { setError(err.message) }
  }

  if (state.status === 'loading') return <Loader2 className="w-6 h-6 animate-spin text-brand-600 mt-6" aria-label={tr('Loading…')} />
  if (state.status === 'error') {
    return <Card><p className="text-sm">{state.closed ? tr('This event’s messages have ended.') : state.error}</p></Card>
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{state.event.title}</h2>
          <p className="text-xs text-earth-500">{fmtDate(dayOf(state.event.date))}</p>
        </div>
        <button type="button" onClick={toggleMute} className="btn-ghost btn-sm inline-flex items-center gap-1" aria-pressed={state.muted}>
          {state.muted ? <><Bell className="w-4 h-4" aria-hidden="true" /> {tr('Unmute')}</> : <><BellOff className="w-4 h-4" aria-hidden="true" /> {tr('Mute')}</>}
        </button>
      </div>

      <div className="mb-3 rounded-xl border border-brand-500/30 bg-brand-500/5 px-3 py-2 text-xs text-earth-600 dark:text-earth-300 flex gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 text-brand-600 mt-0.5" aria-hidden="true" />
        <span>
          {tr('Everyone in this event sees these messages: the Task Maker, co-hosts, approved volunteers and their parents. Volunteers are shown by first name and last initial. Don’t share phone numbers, addresses or other private details. Messages are deleted 30 days after the event.')}
          {state.place === 'parent' && <> {tr('You can read along because your child is in this event.')}</>}
        </span>
      </div>

      <div className="max-h-[28rem] overflow-y-auto space-y-2 py-2" aria-live="polite">
        {count === 0 && <p className="text-sm text-earth-500">{tr('No messages yet.')}</p>}
        {state.messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className="max-w-[85%]">
              <div className={`rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${m.deleted ? 'italic text-earth-500 border border-dashed border-earth-300 dark:border-white/15' : m.mine ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-white/10 text-gray-900 dark:text-gray-100'}`}>
                {!m.mine && (
                  <div className="text-xs font-semibold mb-0.5">
                    {m.from}
                    {m.host && <span className="ml-1 rounded-full bg-brand-600/15 text-brand-700 dark:text-brand-300 px-1.5 py-px font-medium">{tr('Task Maker')}</span>}
                  </div>
                )}
                {m.deleted ? tr('Message deleted') : m.body}
                <div className={`mt-1 text-[0.6875rem] ${m.mine && !m.deleted ? 'text-white/75' : 'text-earth-500'}`}>{timeLabel(m.at)}</div>
              </div>
              {!m.deleted && (
                <div className={`flex gap-3 mt-0.5 text-[0.6875rem] text-earth-500 ${m.mine ? 'justify-end' : ''}`}>
                  {(m.mine || state.can.moderate) && (
                    <button type="button" className="inline-flex items-center gap-0.5 hover:text-red-500" onClick={() => remove(m)}>
                      <Trash2 className="w-3 h-3" aria-hidden="true" /> {tr('Delete')}
                    </button>
                  )}
                  {!m.mine && (
                    <button type="button" className="inline-flex items-center gap-0.5 hover:text-red-500" onClick={() => setReporting(reporting === m.id ? null : m.id)}>
                      <Flag className="w-3 h-3" aria-hidden="true" /> {tr('Report')}
                    </button>
                  )}
                  {!m.mine && (
                    <button type="button" className="inline-flex items-center gap-0.5 hover:text-red-500" onClick={() => setBlocking(blocking === m.id ? null : m.id)} data-no-success>
                      <Ban className="w-3 h-3" aria-hidden="true" /> {tr('Block')}
                    </button>
                  )}
                </div>
              )}
              {reporting === m.id && <ReportBox taskId={taskId} message={m} onClose={() => setReporting(null)} />}
              {blocking === m.id && (
                <div className="mt-2 rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-2 text-sm">
                  <p>{tr('Block {name}? You won’t see their messages or get notices for them. You can undo this in Settings → Blocked people.', { name: m.from })}</p>
                  {blockErr && <p className="text-red-500" role="alert">{blockErr}</p>}
                  <div className="flex gap-2">
                    <button type="button" className="btn-primary btn-sm" onClick={() => block(m)} data-no-success>{tr('Block')}</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => { setBlocking(null); setBlockErr('') }}>{tr('Cancel')}</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>

      {state.can.post ? (
        <form onSubmit={send} className="mt-3">
          <div className="flex gap-2 items-end">
            <label className="sr-only" htmlFor="event-chat-text">{tr('Message')}</label>
            <textarea
              id="event-chat-text" className="input flex-1" rows={2} maxLength={1000}
              value={text} onChange={(e) => setText(e.target.value)}
              placeholder={state.can.moderate ? tr('Write to everyone in this event…') : tr('Write a message to the group…')}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
            />
            <button type="submit" className="btn-primary" disabled={busy || !text.trim()} aria-label={tr('Send')}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          {state.can.moderate && (
            <label className="mt-2 flex items-center gap-2 text-xs text-earth-500 cursor-pointer">
              <input type="checkbox" checked={alsoEmail} onChange={(e) => setAlsoEmail(e.target.checked)} />
              {tr('Also email it to every approved volunteer (reaches people without the app)')}
            </label>
          )}
        </form>
      ) : (
        <p className="mt-3 text-xs text-earth-500">{tr('You can read these messages but not write here.')}</p>
      )}
      {note && <p className="mt-2 text-sm text-brand-700 dark:text-brand-300" role="status">{note}</p>}
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </Card>
  )
}

export default function EventChat() {
  const { taskId } = useParams()
  useSeo({ title: tr('Event messages'), path: '/event-chat' })
  const navigate = useNavigate()
  const goBack = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(taskId ? '/event-chat' : '/'))
  return (
    <AppLayout title={tr('Event messages')} subtitle={tr('Group messages for the events you’re in')}>
      <div className="max-w-2xl">
        <button type="button" onClick={goBack} className="btn-ghost btn-sm mb-3 inline-flex items-center gap-1.5">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> {tr('Back')}
        </button>
        {taskId ? <EventChatThread taskId={taskId} /> : <EventChatList />}
      </div>
    </AppLayout>
  )
}
