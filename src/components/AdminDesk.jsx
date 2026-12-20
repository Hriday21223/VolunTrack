import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, StickyNote, Plane, ChevronDown, ChevronUp, CalendarDays, CalendarClock } from 'lucide-react'
import AdminTimeOff from './AdminTimeOff'
import AdminCheckIn from './AdminCheckIn'

// Each admin's desk (#1236), under "Needs attention": the team's handover
// note, My work (what's waiting on me) and away mode. All of it lives on the
// server (/api/admin/desk), nothing on this device. Checks every minute while
// the page is visible.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/desk`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const ago = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function AdminDesk() {
  const [d, setD] = useState(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null) // { text, baseAt }
  const [awayNote, setAwayNote] = useState('')
  const [askAway, setAskAway] = useState(false)
  const [msg, setMsg] = useState(null)
  const [timeOff, setTimeOff] = useState(false)

  const load = useCallback(() => {
    if (document.hidden) return
    fetch(`${base}/mine`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : null)).then((x) => { if (x) setD(x) }).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    const events = ['voluntrack:approvals-changed', 'visibilitychange']
    events.forEach((e) => (e === 'visibilitychange' ? document : window).addEventListener(e, load))
    return () => { clearInterval(t); events.forEach((e) => (e === 'visibilitychange' ? document : window).removeEventListener(e, load)) }
  }, [load])
  if (!d) return null

  const tasks = d.tasks || []
  const mentions = d.mentions || []
  const count = mentions.length + tasks.length + d.inbox.length + d.helpChats.length + d.approvals.length

  const saveNote = async () => {
    setMsg(null)
    const res = await fetch(`${base}/note`, { method: 'PUT', headers: headers(), body: JSON.stringify({ text: editing.text, baseAt: editing.baseAt }) })
    const x = await res.json().catch(() => ({}))
    if (res.status === 409 && x.note) {
      setMsg(x.error)
      setD((cur) => ({ ...cur, note: x.note }))
      setEditing({ text: `${x.note.text}\n\n${editing.text}`.trim(), baseAt: x.note.at })
      return
    }
    if (!res.ok) return setMsg(x.error || 'Could not save the note.')
    setD((cur) => ({ ...cur, note: x.note })); setEditing(null)
  }

  const setAway = async (away) => {
    setMsg(null)
    const res = await fetch(`${base}/away`, { method: 'PUT', headers: headers(), body: JSON.stringify({ away, note: awayNote }) })
    const x = await res.json().catch(() => ({}))
    if (!res.ok) return setMsg(x.error || 'Could not update.')
    setAskAway(false); setAwayNote('')
    if (away) setMsg(x.handedBack ? `You're away. ${x.handedBack} Inbox conversation${x.handedBack === 1 ? '' : 's'} went back to nobody, and you're off the help desk.` : 'You’re away, and off the help desk.')
    load()
  }

  return (
    <div className="mb-4 space-y-2" data-testid="admin-desk">
      {/* Handover note: the whole team sees and edits one note. */}
      {editing ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
          <label htmlFor="handover-note" className="text-sm font-semibold flex items-center gap-1.5 mb-1"><StickyNote className="w-4 h-4 text-amber-600" aria-hidden="true" /> Handover note</label>
          <textarea id="handover-note" className="input text-sm min-h-[80px]" maxLength={1000} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            placeholder="What the next person should know, e.g. Waiting on Lincoln High’s invoice." />
          <div className="flex gap-2 mt-2">
            <button type="button" className="btn-primary btn-sm" onClick={saveNote}>Save note</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditing(null); setMsg(null) }}>Cancel</button>
            <span className="text-xs text-earth-500 self-center">Every admin sees this at the top of the panel.</span>
          </div>
        </div>
      ) : d.note.text ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm flex gap-2" data-testid="handover-note">
          <StickyNote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="whitespace-pre-wrap break-words">{d.note.text}</p>
            <p className="text-xs text-earth-500 mt-1">{d.note.by} · {ago(d.note.at)}</p>
          </div>
          <button type="button" className="text-xs text-earth-500 hover:underline self-start" onClick={() => setEditing({ text: d.note.text, baseAt: d.note.at })}>Edit</button>
        </div>
      ) : null}

      {/* Phones (#1677): check-in on its own line, then the actions as tidy
          buttons two to a row; a computer keeps them in one line. */}
      <div className="grid grid-cols-2 gap-2 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-1 [&>button]:justify-center [&>button]:rounded-xl [&>button]:bg-earth-100/60 [&>button]:px-3 [&>button]:py-2 dark:[&>button]:bg-white/5 sm:[&>button]:justify-start sm:[&>button]:bg-transparent sm:[&>button]:p-0 dark:sm:[&>button]:bg-transparent">
        <div className="col-span-2 sm:contents"><AdminCheckIn /></div>
        <button type="button" onClick={() => setOpen(!open)} className="inline-flex items-center gap-1.5 font-semibold hover:underline" aria-expanded={open} data-testid="my-work-toggle">
          <ClipboardList className="w-4 h-4" aria-hidden="true" /> <span>My work{count ? ` (${count})` : <span className="hidden sm:inline font-normal text-earth-500">: nothing waiting</span>}</span>
          {count > 0 && (open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />)}
        </button>
        <button type="button" onClick={() => setTimeOff(!timeOff)} className="inline-flex items-center gap-1 text-earth-500 hover:underline" aria-expanded={timeOff} data-testid="time-off-toggle">
          <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> Time off
          {d.leave?.waiting > 0 && <span className="ml-1 rounded-full bg-amber-500 text-white text-[0.65rem] px-1.5 font-semibold" data-testid="time-off-waiting-count">{d.leave.waiting} to review</span>}
        </button>
        {d.nextMeeting && (
          <Link to="/admin/calendar" className="col-span-2 inline-flex items-center gap-1 text-brand-600 hover:underline" data-testid="next-meeting">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
            {new Date(d.nextMeeting.startsAt) <= new Date() ? 'Now' : `Next: ${new Date(d.nextMeeting.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`} · {d.nextMeeting.title}
          </Link>
        )}
        {!d.note.text && !editing && (
          <button type="button" className="inline-flex items-center gap-1 text-earth-500 hover:underline" onClick={() => setEditing({ text: '', baseAt: d.note.at })}>
            <StickyNote className="w-3.5 h-3.5" aria-hidden="true" /> <span className="sm:hidden">Handover note</span><span className="hidden sm:inline">Add a handover note</span>
          </button>
        )}
        {d.away ? (
          <span className="col-span-2 inline-flex items-center gap-2 text-amber-600" data-testid="away-on">
            <Plane className="w-4 h-4" aria-hidden="true" /> You’re away{d.away.note ? ` (${d.away.note})` : ''}
            <button type="button" className="btn-ghost btn-sm py-0.5" onClick={() => setAway(false)}>I’m back</button>
          </span>
        ) : askAway ? (
          <span className="col-span-2 inline-flex flex-wrap items-center gap-2">
            <input className="input py-0.5 text-xs w-56" maxLength={200} placeholder="Optional: back Monday" aria-label="Away note" value={awayNote} onChange={(e) => setAwayNote(e.target.value)} />
            <button type="button" className="btn-primary btn-sm py-0.5" onClick={() => setAway(true)}>Go away</button>
            <button type="button" className="btn-ghost btn-sm py-0.5" onClick={() => setAskAway(false)}>Cancel</button>
          </span>
        ) : (
          <button type="button" className="inline-flex items-center gap-1 text-earth-500 hover:underline" onClick={() => setAskAway(true)} title="Hand back your Inbox conversations and stop getting help chats until you’re back">
            <Plane className="w-3.5 h-3.5" aria-hidden="true" /> I’m away
          </button>
        )}
      </div>
      {msg && <p role="status" className="text-xs text-earth-500">{msg}</p>}
      {timeOff && <AdminTimeOff onChange={load} />}

      {open && count > 0 && (
        <ul className="rounded-xl border border-earth-200 dark:border-earth-700 divide-y divide-earth-200 dark:divide-earth-800 text-sm" data-testid="my-work">
          {mentions.map((m) => (
            <li key={m.id} className="px-3 py-1.5 flex gap-2" data-testid="my-work-mention">
              <span className="text-xs text-earth-500 w-20 shrink-0 pt-0.5">Mention</span>
              <Link className="flex-1 min-w-0 truncate hover:underline" to={m.to}>{m.from}: {m.body}</Link>
              <span className="text-xs text-earth-500">{ago(m.at)}</span>
            </li>
          ))}
          {tasks.map((t) => {
            const late = t.dueOn && d.today && t.dueOn < d.today
            const today = t.dueOn && t.dueOn === d.today
            return (
              <li key={t.id} className="px-3 py-1.5 flex gap-2" data-testid="my-work-task">
                <span className="text-xs text-earth-500 w-20 shrink-0 pt-0.5">Task</span>
                <Link className="flex-1 min-w-0 truncate hover:underline" to="/admin/tasks">{t.title}{t.link?.label ? ` · ${t.link.label}` : ''}</Link>
                <span className={`text-xs ${late ? 'text-red-500 font-semibold' : today ? 'text-amber-500 font-semibold' : 'text-earth-500'}`}>{late ? 'Overdue' : today ? 'Due today' : t.dueOn ? `Due ${new Date(`${t.dueOn}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })}` : 'No date'}</span>
              </li>
            )
          })}
          {d.inbox.map((t) => (
            <li key={t.threadId} className="px-3 py-1.5 flex gap-2">
              <span className="text-xs text-earth-500 w-20 shrink-0 pt-0.5">Inbox</span>
              <Link className="flex-1 min-w-0 truncate hover:underline" to={`/admin/inbox?thread=${encodeURIComponent(t.threadId)}`}>{t.name || 'Someone'}: {t.subject || 'Message'}</Link>
              <span className="text-xs text-earth-500">{t.state === 'waiting' ? 'Waiting on them' : 'Needs a reply'}</span>
            </li>
          ))}
          {d.helpChats.map((c) => (
            <li key={c.id} className="px-3 py-1.5 flex gap-2">
              <span className="text-xs text-earth-500 w-20 shrink-0 pt-0.5">Help chat</span>
              <Link className="flex-1 min-w-0 truncate hover:underline" to="/admin/help-desk">{c.name}</Link>
              <span className="text-xs text-earth-500">{ago(c.at)}</span>
            </li>
          ))}
          {d.approvals.map((a) => (
            <li key={a.id} className="px-3 py-1.5 flex gap-2">
              <span className="text-xs text-earth-500 w-20 shrink-0 pt-0.5">Owner’s OK</span>
              <span className="flex-1 min-w-0 truncate">{a.description}</span>
              <span className="text-xs text-earth-500">asked {ago(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
