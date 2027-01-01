import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ListChecks, Plus, Check, RotateCcw, Pencil, Trash2, Link2, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { shortDay, taskCall, dueState, KIND_LABEL } from '@/lib/adminCrm.js'

// Admin → Work → Tasks (#1267): the team's to-do list. Every admin sees it;
// a task can be given to one admin, have a due date, and point at a school,
// organization, person or Inbox conversation. TaskForm and TaskRow are also
// used for a customer's follow-ups (CustomerCrm.jsx).
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

function LinkPicker({ value, onChange }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return undefined }
    const t = setTimeout(() => {
      fetch(`${apiUrl}/admin/search?q=${encodeURIComponent(q.trim())}`, { headers: headers() })
        .then((r) => (r.ok ? r.json() : { results: [] }))
        .then((x) => setResults((x.results || []).filter((r) => KIND_LABEL[r.kind]).slice(0, 8)))
        .catch(() => setResults([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  if (value) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/10 text-brand-400 px-2 py-0.5 text-xs" data-testid="task-link-picked">
        <Link2 className="w-3 h-3" aria-hidden="true" />{KIND_LABEL[value.kind]}: {value.label}
        <button type="button" onClick={() => onChange(null)} aria-label="Remove the link"><X className="w-3 h-3" /></button>
      </span>
    )
  }
  return (
    <div className="relative">
      <input className="input py-1 text-sm w-60" placeholder="Link a school, organization or person…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Link to" data-testid="task-link-search" />
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 w-80 rounded-lg border border-earth-200 dark:border-earth-700 bg-white dark:bg-earth-900 shadow-lg text-sm">
          {results.map((r) => (
            <li key={`${r.kind}:${r.id}`}>
              <button type="button" className="w-full text-left px-3 py-1.5 hover:bg-earth-100 dark:hover:bg-white/5" onClick={() => { onChange({ kind: r.kind, id: r.id, label: r.title }); setQ(''); setResults([]) }}>
                <span className="text-xs text-earth-500 mr-1">{KIND_LABEL[r.kind]}</span>{r.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Add or edit a task. `fixedLink` hides the link picker (a customer's follow-ups). */
export function TaskForm({ admins, me, task, fixedLink, onDone, onCancel }) {
  const [f, setF] = useState({
    title: task?.title || '', notes: task?.notes || '', dueOn: task?.dueOn || '',
    assignedTo: task ? (task.assignedTo || '') : me || '',
    link: task?.link?.id ? task.link : null,
  })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const link = fixedLink || (f.link ? { kind: f.link.kind, id: f.link.id } : null)
    const body = { title: f.title, notes: f.notes, dueOn: f.dueOn || null, assignedTo: f.assignedTo || null, link }
    try {
      await taskCall(task ? `/${task.id}` : '', { method: task ? 'PUT' : 'POST', body: JSON.stringify(body) })
      onDone()
    } catch (err) { setMsg(err.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-brand-500/40 bg-brand-500/5 p-3 space-y-2" data-testid="task-form">
      <input className="input w-full" required maxLength={200} placeholder="What needs doing?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Task" data-testid="task-title" autoFocus />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs">For
          <select className="input py-1 text-sm block" value={f.assignedTo} onChange={(e) => setF({ ...f, assignedTo: e.target.value })} data-testid="task-assignee">
            <option value="">Anyone</option>
            {task?.assignedTo && !admins.some((a) => a.id === task.assignedTo) && <option value={task.assignedTo}>{task.assignedName || 'Someone else'}</option>}
            {admins.map((a) => <option key={a.id} value={a.id} disabled={a.away && a.id !== me && a.id !== task?.assignedTo}>{a.id === me ? `${a.name} (me)` : a.name}{a.away ? ' · away' : ''}</option>)}
          </select>
        </label>
        <label className="text-xs">Due
          <input type="date" className="input py-1 text-sm block" value={f.dueOn} onChange={(e) => setF({ ...f, dueOn: e.target.value })} data-testid="task-due" />
        </label>
        {!fixedLink && <LinkPicker value={f.link} onChange={(link) => setF({ ...f, link })} />}
      </div>
      <textarea className="input w-full text-sm" rows={2} maxLength={1000} placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} aria-label="Notes" />
      <div className="flex items-center gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={busy} data-testid="task-save">{task ? 'Save' : 'Add task'}</button>
        <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>Cancel</button>
        {msg && <span role="alert" className="text-xs text-red-500">{msg}</span>}
      </div>
    </form>
  )
}

export function TaskRow({ t, today, me, isMain, admins, onChange, showLink = true }) {
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState(null)
  const canChange = isMain || t.createdBy === me || t.assignedTo === me || !t.assignedTo
  const canDelete = isMain || t.createdBy === me
  const state = dueState(t, today)
  const act = async (path, opts) => { setMsg(null); try { await taskCall(path, opts); onChange() } catch (e) { setMsg(e.message) } }
  if (editing) return <li className="p-2"><TaskForm admins={admins} me={me} task={t} fixedLink={showLink ? null : t.link} onDone={() => { setEditing(false); onChange() }} onCancel={() => setEditing(false)} /></li>
  return (
    <li className="px-3 py-2 flex items-start gap-3 text-sm" data-testid="task-row">
      <button type="button" disabled={!canChange} onClick={() => act(`/${t.id}/${t.doneAt ? 'reopen' : 'done'}`, { method: 'POST' })}
        className={`mt-0.5 h-5 w-5 shrink-0 rounded border flex items-center justify-center ${t.doneAt ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-earth-400 hover:border-emerald-500'} disabled:opacity-40`}
        aria-label={t.doneAt ? `Open “${t.title}” again` : `Mark “${t.title}” done`} data-testid="task-toggle">
        {t.doneAt && <Check className="w-3.5 h-3.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <p className={t.doneAt ? 'line-through text-earth-500' : 'font-medium'}>{t.title}</p>
        <p className="text-xs text-earth-500 flex flex-wrap gap-x-3">
          <span>{t.assignedTo ? (t.assignedTo === me ? 'You' : t.assignedName) : 'Anyone'}</span>
          {t.dueOn && <span className={state === 'overdue' ? 'text-red-500 font-semibold' : state === 'today' ? 'text-amber-500 font-semibold' : ''} data-testid="task-due-label">{state === 'overdue' ? 'Overdue · ' : state === 'today' ? 'Due today · ' : 'Due '}{shortDay(t.dueOn)}</span>}
          {showLink && t.link?.to && <Link className="text-brand-400 hover:underline" to={t.link.to}>{KIND_LABEL[t.link.kind]}: {t.link.label}</Link>}
          {showLink && t.link?.kind && !t.link.to && <span>{KIND_LABEL[t.link.kind]} (not in your areas)</span>}
          <span>{t.doneAt ? `Done by ${t.doneName || 'someone'} ${shortDay(t.doneAt.slice(0, 10))}` : `Added by ${t.createdBy === me ? 'you' : t.createdName}`}</span>
        </p>
        {t.notes && <p className="text-xs text-earth-400 whitespace-pre-wrap mt-0.5">{t.notes}</p>}
        {msg && <p role="alert" className="text-xs text-red-500">{msg}</p>}
      </div>
      {t.doneAt && canChange && <button type="button" className="p-1 text-earth-400 hover:text-earth-200" title="Open again" onClick={() => act(`/${t.id}/reopen`, { method: 'POST' })}><RotateCcw className="w-4 h-4" /></button>}
      {!t.doneAt && canChange && <button type="button" className="p-1 text-earth-400 hover:text-earth-200" title="Edit" onClick={() => setEditing(true)} data-testid="task-edit"><Pencil className="w-4 h-4" /></button>}
      {canDelete && <button type="button" className="p-1 text-earth-400 hover:text-red-500" title="Delete" onClick={() => { if (window.confirm(`Delete “${t.title}”?`)) act(`/${t.id}`, { method: 'DELETE' }) }} data-testid="task-delete"><Trash2 className="w-4 h-4" /></button>}
    </li>
  )
}

const VIEWS = [['mine', 'Mine'], ['team', 'Whole team'], ['done', 'Done']]

export default function AdminTasksPanel() {
  const [params, setParams] = useSearchParams()
  const view = VIEWS.some(([k]) => k === params.get('view')) ? params.get('view') : 'mine'
  const [d, setD] = useState(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(() => { taskCall(`?view=${view}`).then((x) => { setD(x); setError('') }).catch((e) => setError(e.message)) }, [view])
  useEffect(() => { load() }, [load])
  const setView = (v) => { const n = new URLSearchParams(params); n.set('view', v); setParams(n, { replace: true }) }
  const overdue = d ? d.tasks.filter((t) => dueState(t, d.today) === 'overdue').length : 0
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="font-semibold flex items-center gap-2"><ListChecks className="w-4 h-4" aria-hidden="true" /> Team to-do list</h2>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-earth-200 dark:border-earth-700 overflow-hidden text-sm" role="group" aria-label="Show">
            {VIEWS.map(([k, label]) => (
              <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k} data-testid={`tasks-view-${k}`}
                className={`px-3 py-1 ${view === k ? 'bg-brand-600 text-white' : 'hover:bg-earth-100 dark:hover:bg-white/5'}`}>{label}</button>
            ))}
          </div>
          {!adding && <button type="button" className="btn-primary btn-sm" onClick={() => setAdding(true)} data-testid="task-add"><Plus className="w-4 h-4 inline mr-1" aria-hidden="true" />Add a task</button>}
        </div>
      </div>
      {error && <p className="text-sm text-red-500">{error}</p>}
      {adding && d && <div className="mb-3"><TaskForm admins={d.admins} me={d.me} onDone={() => { setAdding(false); load() }} onCancel={() => setAdding(false)} /></div>}
      {!d ? <p className="text-sm text-earth-500">Loading…</p> : d.tasks.length === 0 ? (
        <p className="text-sm text-earth-500 py-4 text-center" data-testid="tasks-empty">{view === 'mine' ? 'Nothing on your list. Tasks given to you or that you add for yourself show here.' : view === 'team' ? 'The team has nothing open.' : 'Nothing finished in the last 30 days.'}</p>
      ) : (
        <>
          {overdue > 0 && <p className="text-xs text-red-500 mb-2">{overdue} overdue</p>}
          <ul className="divide-y divide-earth-200 dark:divide-earth-800 rounded-xl border border-earth-200 dark:border-earth-700" data-testid="task-list">
            {d.tasks.map((t) => <TaskRow key={t.id} t={t} today={d.today} me={d.me} isMain={d.isMain} admins={d.admins} onChange={load} />)}
          </ul>
        </>
      )}
      <p className="text-xs text-earth-500 mt-3">The person a task is for gets a notification. Whoever made it is told when someone else finishes it. Finished tasks stay under Done for 30 days.</p>
    </Card>
  )
}
