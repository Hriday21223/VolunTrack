import { useCallback, useEffect, useRef, useState } from 'react'
import { Send, BookPlus, Trash2, Circle, X, ImagePlus, Search, Settings2, HeartHandshake, MessageSquareText, StickyNote, BarChart3, Bell, BellOff, ThumbsUp, ThumbsDown } from 'lucide-react'
import { alertsOn, turnOnAlerts, turnOffAlerts, chime } from '@/lib/helpDeskAlerts.js'
import Card from '@/components/Card.jsx'
import { roleLabel } from '@/lib/roleLabels.js'
import { shrinkImage } from '@/lib/helpChat.js'
import ChatImage from '@/components/ChatImage.jsx'
import ChatPersonPanel from '@/components/ChatPersonPanel.jsx'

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

function systemLabel(m) {
  const who = m.name || 'An admin'
  switch (m.body) {
    case 'ended_by_team': return 'The team ended this chat.'
    case 'ended_by_visitor': return 'They ended this chat.'
    case 'joined': return `${who} joined. They were told the chat is recorded.`
    case 'transferred': return `Transferred to ${who}.`
    case 'returned': return 'Put back in line.'
    default: return m.body
  }
}

// Quick replies (#1141): a few everyday lines, then the saved help answers.
const QUICK = [
  'Hi! I’m here to help. Give me a minute to look into this.',
  'Thanks for waiting! Let me check that for you.',
  'Could you tell me a bit more about what you see on your screen?',
  'Could you send a picture of your screen? Use the picture button next to the message box.',
  'Is there anything else I can help you with?',
  'Thanks for chatting with us! Have a great day.',
]

function QuickReplies({ onPick }) {
  const [open, setOpen] = useState(false)
  const [answers, setAnswers] = useState(null)
  useEffect(() => { if (open && !answers) call('/admin/answers').then((d) => setAnswers(d.answers)).catch(() => setAnswers([])) }, [open, answers])
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn-ghost px-2" aria-label="Quick replies" title="Quick replies" aria-expanded={open}>
        <MessageSquareText className="w-5 h-5" />
      </button>
      {open && (
        <div className="absolute bottom-full left-0 mb-2 z-20 w-80 max-h-72 overflow-y-auto rounded-xl border border-earth-200 dark:border-earth-700 bg-white dark:bg-earth-900 shadow-lg p-1 text-sm">
          {QUICK.map((q) => (
            <button key={q} type="button" className="block w-full text-left rounded-lg px-2 py-1.5 hover:bg-earth-100 dark:hover:bg-earth-800" onClick={() => { onPick(q); setOpen(false) }}>{q}</button>
          ))}
          {answers?.length > 0 && <p className="px-2 pt-2 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wide text-earth-500">Help answers</p>}
          {(answers || []).map((a) => (
            <button key={a.id} type="button" className="block w-full text-left rounded-lg px-2 py-1.5 hover:bg-earth-100 dark:hover:bg-earth-800" onClick={() => { onPick(a.answer); setOpen(false) }}>
              <span className="font-medium">{a.question}</span>
              <span className="block truncate text-xs text-earth-500">{a.answer}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// Help desk numbers for the main admin (#1141).
function DeskStats({ onClose }) {
  const [days, setDays] = useState(7)
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { setD(null); call(`/admin/stats?days=${days}`).then(setD).catch((e) => setError(e.message)) }, [days])
  const max = Math.max(1, ...(d?.byDay || []).map((x) => x.started))
  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold flex-1">Help desk numbers</h3>
        <select className="input w-auto py-1 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
        <button type="button" onClick={onClose} className="p-1 rounded hover:bg-earth-100 dark:hover:bg-earth-800" aria-label="Close"><X className="w-4 h-4" /></button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {d && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            {[
              ['Chats', d.totals.started],
              ['Helped', d.totals.taken],
              ['Missed', d.totals.missed],
              ['Typical wait', d.totals.medianWait == null ? '–' : `${d.totals.medianWait} min`],
              ['Ratings', `👍 ${d.totals.up} · 👎 ${d.totals.down}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-earth-100 dark:bg-earth-800 p-2">
                <p className="text-lg font-bold">{value}</p>
                <p className="text-xs text-earth-500">{label}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-earth-500"><em>Missed</em> = they left (or ended the chat) before anyone took them. Many missed chats mean more helpers should be on at those times.</p>
          {d.byDay.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-earth-500 mb-1">By day</h4>
              <ul className="space-y-1 text-xs">
                {d.byDay.map((x) => (
                  <li key={x.day} className="flex items-center gap-2">
                    <span className="w-20 text-earth-500">{new Date(`${x.day}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                    <span className="flex-1 flex h-3 rounded bg-earth-100 dark:bg-earth-800 overflow-hidden" aria-hidden="true">
                      <span className="bg-brand-600" style={{ width: `${(x.taken / max) * 100}%` }} />
                      <span className="bg-red-500" style={{ width: `${(x.missed / max) * 100}%` }} />
                    </span>
                    <span className="w-36 text-right">{x.started} chats · {x.taken} helped · {x.missed} missed</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wide text-earth-500 mb-1">By admin</h4>
            {d.byAdmin.length === 0 ? <p className="text-sm text-earth-500">No chats yet.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-earth-500"><th className="font-medium">Admin</th><th className="font-medium">Helped</th><th className="font-medium">👍</th><th className="font-medium">👎</th></tr></thead>
                <tbody>{d.byAdmin.map((a) => <tr key={a.name}><td>{a.name}</td><td>{a.helped}</td><td>{a.up}</td><td>{a.down}</td></tr>)}</tbody>
              </table>
            )}
          </div>
          {d.comments.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-earth-500 mb-1">What people said</h4>
              <ul className="space-y-1 text-sm">
                {d.comments.map((c, i) => <li key={i}>{c.rating > 0 ? '👍' : '👎'} “{c.comment}” <span className="text-xs text-earth-500">— {c.name}{c.helper ? `, helped by ${c.helper}` : ''}</span></li>)}
              </ul>
            </div>
          )}
        </>
      )}
    </Card>
  )
}

// "I'm on" / "I'm off", and alerts on this device (#1141).
function OnSwitch({ on, onChange }) {
  const [alerts, setAlerts] = useState(alertsOn)
  const [note, setNote] = useState('')
  async function toggleOn() {
    try { const d = await call('/admin/me/on', { method: 'PUT', body: JSON.stringify({ on: !on }) }); onChange(d.on) } catch (e) { setNote(e.message) }
  }
  async function toggleAlerts() {
    if (alerts) { turnOffAlerts(); setAlerts(false); setNote(''); return }
    const perm = await turnOnAlerts()
    setAlerts(true)
    chime()
    setNote(perm === 'granted' ? '' : 'Sound is on. Desktop notices are blocked by the browser; allow notifications for this site to get them too.')
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={toggleOn} className={`btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`} aria-pressed={on}>
        <Circle className={`w-2.5 h-2.5 mr-1.5 ${on ? 'fill-green-400 text-green-400' : 'fill-earth-400 text-earth-400'}`} aria-hidden="true" />
        {on ? 'I’m on' : 'I’m off'}
      </button>
      <button type="button" onClick={toggleAlerts} className="btn-ghost btn-sm" aria-pressed={alerts} title="A chime and a desktop notice when someone joins the line (while you're on)">
        {alerts ? <Bell className="w-3.5 h-3.5 mr-1" /> : <BellOff className="w-3.5 h-3.5 mr-1" />} {alerts ? 'Alerts on' : 'Alerts off'}
      </button>
      {note && <span className="text-xs text-earth-500 w-full">{note}</span>}
    </div>
  )
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu']

// Chat hours and the on/off switch (#1132). Everyone sees the state; only
// the main admin can change it. People already in line are still answered.
function DeskSettings() {
  const [d, setD] = useState(null)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(0) // bumps on every change; saving follows by itself
  useEffect(() => { call('/admin/settings').then((x) => { setD(x); setDraft(x.settings) }).catch((e) => setError(e.message)) }, [])
  // Saves on its own a moment after the last change (no Save button).
  useEffect(() => {
    if (!dirty || !draft) return undefined
    const t = setTimeout(async () => {
      setBusy(true); setError(''); setMsg('Saving…')
      try {
        const x = await call('/admin/settings', { method: 'PUT', body: JSON.stringify(draft) })
        setD((old) => ({ ...old, settings: x.settings, takingChats: x.takingChats, helperOn: x.helperOn })); setMsg('Saved')
      } catch (e) { setError(e.message); setMsg('') } finally { setBusy(false) }
    }, 700)
    return () => clearTimeout(t)
  }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps -- draft is read when the timer fires
  if (!d) return error ? <p className="text-sm text-red-600">{error}</p> : null
  const change = (next) => { setDraft(next); setDirty((n) => n + 1); setMsg('') }
  const h = draft.hours
  const setHours = (patch) => change({ ...draft, hours: { ...h, ...patch } })
  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold flex-1">Chat hours</h3>
        <span className={`text-xs rounded-full px-2 py-0.5 ${d.takingChats ? 'bg-green-600 text-white' : 'bg-earth-500 text-white'}`}>
          {d.takingChats ? 'Taking new chats now' : d.settings.needHelperOn && !d.helperOn && d.settings.accepting ? 'Not taking new chats: no one is on' : 'Not taking new chats now'}
        </span>
      </div>
      {!d.canEdit ? (
        <p className="text-sm text-earth-500">Only the main admin can change chat hours.</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.accepting} onChange={(e) => change({ ...draft, accepting: e.target.checked })} />
            Take new chats (untick to stop new chats now; people already in line are still answered)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.needHelperOn} onChange={(e) => change({ ...draft, needHelperOn: e.target.checked })} disabled={!draft.accepting} />
            Only when an admin is on (pressed <em>I’m on</em>); otherwise people are sent to the Contact page
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={h.on} onChange={(e) => setHours({ on: e.target.checked })} disabled={!draft.accepting} />
            Only during set hours
          </label>
          {h.on && draft.accepting && (
            <div className="flex flex-wrap items-center gap-2 text-sm pl-6">
              <input type="time" className="input w-28" value={h.from} onChange={(e) => setHours({ from: e.target.value })} aria-label="From" />
              to
              <input type="time" className="input w-28" value={h.to} onChange={(e) => setHours({ to: e.target.value })} aria-label="To" />
              <select className="input w-auto" value={h.tz} onChange={(e) => setHours({ tz: e.target.value })} aria-label="Time zone">
                {[...new Set([h.tz, ...ZONES])].map((z) => <option key={z} value={z}>{z.split('/')[1].replace('_', ' ')}</option>)}
              </select>
              <span className="flex flex-wrap gap-1 w-full">
                {DAYS.map((name, i) => (
                  <label key={name} className={`cursor-pointer rounded-full border px-2 py-0.5 text-xs ${h.days.includes(i) ? 'bg-brand-600 text-white border-brand-600' : 'border-earth-300 dark:border-earth-600'}`}>
                    <input type="checkbox" className="sr-only" checked={h.days.includes(i)} onChange={(e) => setHours({ days: e.target.checked ? [...h.days, i].sort() : h.days.filter((x) => x !== i) })} />
                    {name}
                  </label>
                ))}
              </span>
            </div>
          )}
          <p className="text-xs min-h-4" aria-live="polite">
            {error ? <span className="text-red-600" role="alert">{error}</span>
              : msg ? <span className={busy ? 'text-earth-500' : 'text-green-700 dark:text-green-400'}>{msg}</span>
                : <span className="text-earth-500">Changes save by themselves.</span>}
          </p>
        </>
      )}
    </Card>
  )
}

// Pass a chat to another admin, or back to the line.
function TransferMenu({ chatId, onDone, onError }) {
  const [agents, setAgents] = useState(null)
  const [to, setTo] = useState('')
  useEffect(() => { call('/admin/agents').then((d) => setAgents(d.agents)).catch((e) => onError(e.message)) }, [onError])
  async function go() {
    try {
      await call(`/admin/chats/${encodeURIComponent(chatId)}/transfer`, { method: 'POST', body: JSON.stringify({ to: to === 'line' ? null : to }) })
      onDone()
    } catch (e) { onError(e.message) }
  }
  return (
    <span className="flex items-center gap-1">
      <label htmlFor="help-transfer" className="sr-only">Transfer to</label>
      <select id="help-transfer" className="input py-1 text-xs w-auto" value={to} onChange={(e) => setTo(e.target.value)}>
        <option value="">Transfer to…</option>
        <option value="line">Back to the line</option>
        {(agents || []).map((a) => (
          <option key={a.id} value={a.id} disabled={!a.isMain && a.openChats > 0}>
            {a.name}{a.isMain ? ' (main admin)' : a.openChats > 0 ? ' (busy)' : ''}{a.online ? '' : ' · off'}
          </option>
        ))}
      </select>
      <button type="button" className="btn-ghost btn-sm" disabled={!to} onClick={go}>Transfer</button>
    </span>
  )
}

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
  const [confirmEnd, setConfirmEnd] = useState(false)
  useEffect(() => { setConfirmEnd(false) }, [current])
  const [messages, setMessages] = useState([])
  const [info, setInfo] = useState({ status: null, online: false, draft: null })
  const [text, setText] = useState('')
  const [picture, setPicture] = useState(null)
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState('')
  const [showAnswers, setShowAnswers] = useState(false)
  const [showHours, setShowHours] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [on, setOn] = useState(false)
  const [noteMode, setNoteMode] = useState(false)
  const [isMain, setIsMain] = useState(false)
  const [helpedToday, setHelpedToday] = useState(null)
  const [q, setQ] = useState('')
  const [typed, setTyped] = useState('')
  useEffect(() => { const t = setTimeout(() => setQ(typed), 300); return () => clearTimeout(t) }, [typed])
  const lastAt = useRef(null)
  const listRef = useRef(null)

  const loadList = useCallback(() => call(`/admin/chats${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then((d) => {
    setChats(d.chats)
    setIsMain(Boolean(d.isMain))
    setHelpedToday(d.helpedToday ?? null)
    setOn(Boolean(d.on))
    onCountChange?.(d.chats.filter((c) => c.needs_reply).length)
  }).catch((e) => setError(e.message)), [onCountChange, q])

  useEffect(() => {
    loadList()
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadList() }, LIST_MS)
    return () => clearInterval(t)
  }, [loadList])

  const loadChat = useCallback(async (id) => {
    const d = await call(`/admin/chats/${encodeURIComponent(id)}/messages${lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : ''}`)
    setInfo({ status: d.status, online: d.online, draft: d.draft || null })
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
    // The main admin checks more often, to watch a helper's typing live.
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadChat(current).catch(() => {}) }, isMain ? 2000 : CHAT_MS)
    return () => clearInterval(t)
  }, [current, loadChat, isMain])

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, info.draft?.text])

  // Share what I'm typing (#1139) so the main admin can watch live. Sent a
  // moment after typing stops; the server ignores it unless I'm the helper.
  const typingFor = useRef(null)
  useEffect(() => {
    if (!current || isMain) return undefined
    const t = setTimeout(() => {
      if (!text.trim() && typingFor.current !== current) return
      typingFor.current = text.trim() ? current : null
      call(`/admin/chats/${encodeURIComponent(current)}/draft`, { method: 'PUT', body: JSON.stringify({ text }) }).catch(() => {})
    }, 700)
    return () => clearTimeout(t)
  }, [text, current, isMain])

  async function send(e) {
    e.preventDefault()
    if ((!text.trim() && !picture) || !current) return
    setBusy(true)
    setError('')
    try {
      if (noteMode) await call(`/admin/chats/${encodeURIComponent(current)}/notes`, { method: 'POST', body: JSON.stringify({ body: text.trim() }) })
      else await call(`/admin/chats/${encodeURIComponent(current)}/messages`, { method: 'POST', body: JSON.stringify({ body: text.trim(), image: picture || undefined }) })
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
    if (!current) return
    setConfirmEnd(false)
    try {
      await call(`/admin/chats/${encodeURIComponent(current)}/end`, { method: 'POST' })
      await loadChat(current)
      loadList()
    } catch (err) { setError(err.message) }
  }

  async function take() {
    if (!current) return
    setBusy(true)
    setError('')
    try {
      await call(`/admin/chats/${encodeURIComponent(current)}/take`, { method: 'POST' })
    } catch (err) { setError(err.message) }
    await loadChat(current).catch(() => {})
    await loadList()
    setBusy(false)
  }

  async function transferred() {
    setError('')
    await loadChat(current).catch(() => {})
    loadList()
  }

  const chat = chats?.find((c) => c.id === current)
  // A co-admin helps one person at a time (the main admin isn't limited).
  const busyWithOther = !isMain && (chats || []).some((c) => c.status === 'open' && c.mine && c.id !== current)
  const claimedByOther = chat && chat.status === 'open' && chat.claimed_by && !chat.mine
  const canAct = chat && (isMain || chat.mine)
  const active = (chats || []).filter((c) => c.status !== 'closed')
  const closed = (chats || []).filter((c) => c.status === 'closed')
  const firstQuestion = messages.find((m) => m.sender === 'visitor')?.body || ''
  const lastReply = [...messages].reverse().find((m) => m.sender === 'admin')?.body || ''

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-earth-500">People who press <em>Talk to a person</em> in the Help box wait here. Every chat is kept and the main admin can read all of them; chats can't be deleted.</p>
        <span className="flex gap-1">
          {isMain && (
            <button type="button" onClick={() => setShowStats((v) => !v)} className="btn-ghost btn-sm whitespace-nowrap">
              <BarChart3 className="w-3.5 h-3.5 mr-1" /> Numbers
            </button>
          )}
          <button type="button" onClick={() => setShowHours((v) => !v)} className="btn-ghost btn-sm whitespace-nowrap">
            <Settings2 className="w-3.5 h-3.5 mr-1" /> Chat hours
          </button>
          <button type="button" onClick={() => setShowAnswers((v) => !v)} className="btn-ghost btn-sm whitespace-nowrap">
            <BookPlus className="w-3.5 h-3.5 mr-1" /> Help answers
          </button>
        </span>
      </div>
      {helpedToday != null && (
        <Card className="p-3 flex flex-wrap items-center gap-3">
          <HeartHandshake className="w-6 h-6 text-brand-600" aria-hidden="true" />
          <p className="text-sm"><span className="text-2xl font-bold mr-1">{helpedToday}</span> {helpedToday === 1 ? 'person' : 'people'} you helped today</p>
          <OnSwitch on={on} onChange={setOn} />
          {!isMain && <p className="ml-auto text-xs text-earth-500">You help one person at a time. When you end or transfer a chat, you can take the next one. The main admin can see what you type, even before you send it.</p>}
        </Card>
      )}
      {showStats && isMain && <DeskStats onClose={() => setShowStats(false)} />}
      {showHours && <DeskSettings />}
      {showAnswers && <SavedAnswers onClose={() => setShowAnswers(false)} />}

      <div className="grid gap-4 md:grid-cols-[16rem_1fr] xl:grid-cols-[16rem_1fr_18rem]">
        <Card className="p-2 h-fit">
          {isMain && (
            <div className="px-2 pb-2 relative">
              <Search className="w-3.5 h-3.5 absolute left-4 top-2.5 text-earth-400" aria-hidden="true" />
              <label htmlFor="help-desk-search" className="sr-only">Search every chat by name</label>
              <input id="help-desk-search" className="input w-full pl-7 py-1 text-sm" placeholder="Search every chat by name" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
          <h3 className="px-3 pt-1 pb-1 text-xs font-semibold uppercase tracking-wide text-earth-500">Now</h3>
          <ul className="space-y-1" aria-label="Open chats">
            {chats && active.length === 0 && <li className="px-3 py-1 text-xs text-earth-500">No one is waiting.</li>}
            {active.map((c) => <li key={c.id}><ChatRow c={c} active={current === c.id} onPick={setCurrent} /></li>)}
          </ul>
          {closed.length > 0 && (
            <>
              <h3 className="px-3 pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-earth-500">{q.trim() ? 'Ended' : 'Ended (last 14 days)'}</h3>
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
                  {chat.rating != null && (
                    <p className="text-xs mt-0.5 flex items-center gap-1">
                      {chat.rating > 0 ? <ThumbsUp className="w-3.5 h-3.5 text-green-600" aria-label="Rated good" /> : <ThumbsDown className="w-3.5 h-3.5 text-red-600" aria-label="Rated not good" />}
                      {chat.rating_comment ? <span className="truncate">“{chat.rating_comment}”</span> : <span className="text-earth-500">{chat.rating > 0 ? 'Rated good' : 'Rated not good'}</span>}
                    </p>
                  )}
                </div>
                {lastReply && !saving && (
                  <button type="button" onClick={() => setSaving(true)} className="btn-ghost btn-sm whitespace-nowrap" title="Teach the help assistant this answer">
                    <BookPlus className="w-3.5 h-3.5 mr-1" /> Save as help answer
                  </button>
                )}
                {info.status !== 'closed' && canAct && chat.claimed_by && <TransferMenu key={current} chatId={current} onDone={transferred} onError={setError} />}
                {info.status !== 'closed' && canAct && (confirmEnd ? (
                  <span className="flex items-center gap-1.5 text-xs text-earth-200 whitespace-nowrap">
                    End this chat? They will see that it has ended.
                    <button type="button" onClick={end} className="btn-primary btn-sm">Yes, end it</button>
                    <button type="button" onClick={() => setConfirmEnd(false)} className="btn-ghost btn-sm">Cancel</button>
                  </span>
                ) : <button type="button" onClick={() => setConfirmEnd(true)} className="btn-ghost btn-sm whitespace-nowrap">End chat</button>)}
              </div>
              <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
                {messages.map((m) => (
                  m.sender === 'system' ? (
                    <p key={m.id} className="text-center text-xs text-earth-500">{systemLabel(m)} · {timeLabel(m.at)}</p>
                  ) : m.sender === 'note' ? (
                    <div key={m.id} className="mx-auto max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap break-words bg-amber-100 text-amber-950 dark:bg-amber-500/15 dark:text-amber-100 border border-amber-400/50">
                      <span className="flex items-center gap-1 text-[0.6875rem] opacity-80"><StickyNote className="w-3 h-3" aria-hidden="true" /> Team note from {m.name || 'an admin'} · only the team sees this · {timeLabel(m.at)}</span>
                      {m.body}
                    </div>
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
                {isMain && info.draft && (
                  <div className="flex justify-end" aria-live="off">
                    <div className="max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words border border-dashed border-brand-500 text-earth-700 dark:text-earth-200">
                      <span className="block text-[0.6875rem] opacity-75">{info.draft.name} is typing (not sent yet)</span>
                      {info.draft.text}
                    </div>
                  </div>
                )}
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
              {info.status !== 'closed' && !saving && claimedByOther && !isMain && (
                <p className="px-4 py-3 border-t border-earth-200 dark:border-earth-700 text-xs text-earth-500">{chat.claimed_name || 'Another admin'} is helping this person. They can transfer it to you.</p>
              )}
              {info.status === 'waiting' && !saving && (
                <div className="px-4 py-3 border-t border-earth-200 dark:border-earth-700 flex flex-wrap items-center gap-3">
                  {busyWithOther ? (
                    <p className="text-xs text-earth-500">You're already helping someone. End or transfer that chat to take this one.</p>
                  ) : (
                    <>
                      <button type="button" className="btn-primary" disabled={busy} onClick={take}>Take this chat</button>
                      <p className="text-xs text-earth-500 flex-1">The first admin to take them helps them. They'll see your first name and that the chat is recorded.</p>
                    </>
                  )}
                </div>
              )}
              {info.status === 'open' && !saving && !(claimedByOther && !isMain) && (
                <form onSubmit={send} className="px-4 py-3 border-t border-earth-200 dark:border-earth-700 flex flex-wrap gap-2">
                  {picture && (
                    <div className="relative w-full">
                      <img src={picture} alt="Picture to send" className="max-h-24 rounded-lg" />
                      <button type="button" onClick={() => setPicture(null)} className="absolute top-0 left-0 rounded-full bg-earth-700 text-white p-0.5" aria-label="Remove picture"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  )}
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif" className="hidden" onChange={pickPicture} />
                  <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost px-2" aria-label="Add a picture" title="Add a picture" disabled={busy || noteMode}><ImagePlus className="w-5 h-5" /></button>
                  {!noteMode && <QuickReplies onPick={(q) => setText((t) => (t.trim() ? `${t.trimEnd()} ${q}` : q))} />}
                  <label htmlFor="help-desk-reply" className="sr-only">Reply</label>
                  <textarea
                    id="help-desk-reply"
                    className={`input flex-1 ${noteMode ? 'ring-2 ring-amber-400' : ''}`}
                    rows={2}
                    value={text}
                    maxLength={MAX_BODY}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }}
                    placeholder={noteMode ? (isMain ? 'Private tip for the helper (they won’t see it)' : 'Note for the team (they won’t see it)') : 'Reply'}
                  />
                  <button type="submit" className="btn-primary" disabled={busy || (!text.trim() && !picture)} aria-label={noteMode ? 'Add team note' : 'Send'}><Send className="w-4 h-4" /></button>
                  <label className="w-full flex items-center gap-1.5 text-xs text-earth-500">
                    <input type="checkbox" checked={noteMode} onChange={(e) => { setNoteMode(e.target.checked); if (e.target.checked) setPicture(null) }} />
                    <StickyNote className="w-3.5 h-3.5" aria-hidden="true" /> Team note: only admins see it, not the person you’re helping
                  </label>
                </form>
              )}
              {error && <p className="px-4 pb-2 text-xs text-red-600" role="alert">{error}</p>}
            </>
          )}
        </Card>
        {chat && <div className="md:col-span-2 xl:col-span-1"><ChatPersonPanel key={current} chatId={current} /></div>}
      </div>
    </div>
  )
}
