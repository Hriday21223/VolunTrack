// Event extras from the #1805 wish list (#1839). Each part is behind its own
// switch (server/featureSwitches.js) and the server checks it again.
//   BackgroundChecksCard — school Setup → Staff
//   CarpoolApprovalsCard — school Messages tab
//   CarpoolBoard         — Family dashboard
//   RescheduleBadge / useTaskStatuses — "Postponed" / "New date" on event cards
//   RescheduleForm       — My Tasks, for the event's creator
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { ShieldCheck, Car, CalendarClock, Trash2, CloudSun, Map as MapIcon } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'
import { fmtDate, fmtClock, todayLocal } from '@/utils/date.js'
import { eventExtrasCall as call, weatherLink } from '@/lib/eventExtras.js'

const EventLocationMap = lazy(() => import('@/components/EventLocationMap.jsx'))


// ── Background checks ─────────────────────────────────────────────────────

const STATUS_LABELS = {
  cleared: tr('Cleared'),
  pending: tr('Waiting for the result'),
  not_cleared: tr('Not cleared'),
  expired: tr('Expired'),
}
const ROLE_LABELS = {
  task_maker: tr('Task Maker'),
  supervisor: tr('Supervisor'),
  chaperone: tr('Chaperone'),
  other: tr('Other'),
}
const EMPTY_CHECK = { personName: '', role: 'supervisor', status: 'cleared', checkedOn: '', checkedBy: '' }

export function BackgroundChecksCard() {
  const on = useFeature('background_checks')
  const [checks, setChecks] = useState([])
  const [form, setForm] = useState(EMPTY_CHECK)
  const [editId, setEditId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    call('/background-checks').then((d) => setChecks(d.checks || [])).catch((e) => setError(e.message))
  }, [])
  useEffect(() => { if (on) load() }, [on, load])
  if (!on) return null

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await call(editId ? `/background-checks/${encodeURIComponent(editId)}` : '/background-checks', { method: editId ? 'PUT' : 'POST', body: form })
      setForm(EMPTY_CHECK)
      setEditId(null)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id) => {
    setError('')
    try { await call(`/background-checks/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() } catch (err) { setError(err.message) }
  }

  return (
    <Card>
      <h3 className="font-semibold mb-1 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Background checks')}</h3>
      <p className="text-sm text-earth-500 mb-3">{tr('Keep track of the adults who help at your events. Only the status, the date and who checked are kept: never upload documents or type ID or Social Security numbers.')}</p>
      {checks.length > 0 && (
        <ul className="space-y-2 mb-4">
          {checks.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{c.personName} <span className="text-xs text-earth-500">· {ROLE_LABELS[c.role] || c.role}</span></p>
                <p className={`text-xs ${c.status === 'cleared' ? 'text-emerald-400' : c.status === 'pending' ? 'text-amber-400' : 'text-red-400'}`}>
                  {STATUS_LABELS[c.status] || c.status}
                  {c.checkedOn ? ` · ${fmtDate(c.checkedOn)}` : ''}
                  {c.checkedBy ? ` · ${tr('checked by {name}', { name: c.checkedBy })}` : ''}
                </p>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditId(c.id); setForm({ personName: c.personName, role: c.role, status: c.status, checkedOn: c.checkedOn || '', checkedBy: c.checkedBy || '' }) }}>{tr('Edit')}</button>
              <button type="button" className="btn-ghost btn-sm text-red-400" aria-label={tr('Remove')} onClick={() => remove(c.id)}><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={save} className="grid gap-2 sm:grid-cols-2">
        <input className="input" maxLength={120} placeholder={tr('Name')} aria-label={tr('Name')} value={form.personName} onChange={(e) => setForm({ ...form, personName: e.target.value })} required />
        <select className="input" aria-label={tr('Role')} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          {Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="input" aria-label={tr('Status')} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          {Object.entries(STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input type="date" className="input" aria-label={tr('Date checked')} max={todayLocal()} value={form.checkedOn} onChange={(e) => setForm({ ...form, checkedOn: e.target.value })} />
        <input className="input sm:col-span-2" maxLength={120} placeholder={tr('Checked by (a name, not a number)')} aria-label={tr('Checked by')} value={form.checkedBy} onChange={(e) => setForm({ ...form, checkedBy: e.target.value })} />
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? tr('Saving…') : editId ? tr('Save') : tr('Add')}</button>
          {editId && <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditId(null); setForm(EMPTY_CHECK) }}>{tr('Cancel')}</button>}
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  )
}

// ── Carpool: the school approves ──────────────────────────────────────────

export function CarpoolApprovalsCard() {
  const on = useFeature('carpool')
  const [posts, setPosts] = useState([])
  const [error, setError] = useState('')
  const load = useCallback(() => {
    call('/carpool/school').then((d) => setPosts(d.posts || [])).catch((e) => setError(e.message))
  }, [])
  useEffect(() => { if (on) load() }, [on, load])
  if (!on) return null

  const decide = async (id, approve) => {
    setError('')
    try { await call(`/carpool/${encodeURIComponent(id)}/decide`, { method: 'POST', body: { approve } }); load() } catch (err) { setError(err.message) }
  }

  return (
    <Card>
      <h3 className="font-semibold mb-1 flex items-center gap-2"><Car className="w-4 h-4 text-brand-600" />{' '}{tr('Carpool posts')}</h3>
      <p className="text-sm text-earth-500 mb-3">{tr('Parents offer or ask for rides to one event. Other parents of students going see a post only after you approve it. Students never see the board.')}</p>
      {posts.length === 0 ? <p className="text-sm text-earth-500">{tr('No carpool posts right now.')}</p> : (
        <ul className="space-y-2">
          {posts.map((p) => (
            <li key={p.id} className="rounded-xl bg-white/5 p-3">
              <p className="text-sm font-medium">{p.title} · {fmtDate(p.date)}</p>
              <p className="text-xs text-earth-400">
                {p.parentName} · {p.kind === 'offer' ? tr('Offers {n} seats', { n: p.seats }) : tr('Needs {n} seats', { n: p.seats })}{p.email ? ` · ${p.email}` : ''}
              </p>
              {p.note && <p className="text-sm mt-1 whitespace-pre-line">{p.note}</p>}
              <div className="flex gap-2 mt-2">
                {p.status === 'pending' && <button type="button" className="btn-primary btn-sm" onClick={() => decide(p.id, true)}>{tr('Approve')}</button>}
                <button type="button" className="btn-ghost btn-sm" onClick={() => decide(p.id, false)}>{p.status === 'pending' ? tr('Turn down') : tr('Take down')}</button>
                {p.status === 'approved' && <span className="text-xs text-emerald-400 self-center">{tr('Approved')}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  )
}

// ── Carpool: the parents' board ───────────────────────────────────────────
// A parent's resolved switches don't say which school a child is at, so the
// server decides per child's school and sends no events when it's off.

export function CarpoolBoard() {
  const [events, setEvents] = useState([])
  const [open, setOpen] = useState(null)
  const [form, setForm] = useState({ kind: 'offer', seats: 2, note: '', shareEmail: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    call('/carpool/mine').then((d) => setEvents(d.events || [])).catch(() => setEvents([]))
  }, [])
  useEffect(() => { load() }, [load])
  if (events.length === 0) return null

  const post = async (ev) => {
    setBusy(true)
    setError('')
    try {
      await call('/carpool', { method: 'POST', body: { ...form, seats: Number(form.seats), taskId: ev.taskId, childId: ev.children[0].id } })
      setForm({ kind: 'offer', seats: 2, note: '', shareEmail: false })
      setOpen(null)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id) => {
    try { await call(`/carpool/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() } catch (err) { setError(err.message) }
  }

  return (
    <Card>
      <h3 className="font-semibold mb-1 flex items-center gap-2"><Car className="w-4 h-4 text-brand-600" />{' '}{tr('Carpool board')}</h3>
      <p className="text-sm text-earth-500 mb-3">{tr('Offer or ask for a ride with other parents from your child’s school going to the same event. The school approves each post first. Never put your child’s details in a post.')}</p>
      <div className="space-y-4">
        {events.map((ev) => {
          const key = `${ev.taskId}`
          const mine = ev.posts.find((p) => p.mine)
          return (
            <div key={key} className="rounded-xl border border-white/10 p-3">
              <p className="text-sm font-medium">{ev.title}</p>
              <p className="text-xs text-earth-500">{fmtDate(ev.date)}{ev.time ? ` · ${fmtClock(ev.time)}` : ''}{ev.location ? ` · ${ev.location}` : ''}</p>
              {ev.posts.length === 0 && <p className="text-xs text-earth-500 mt-2">{tr('No rides posted yet.')}</p>}
              <ul className="space-y-2 mt-2">
                {ev.posts.map((p) => (
                  <li key={p.id} className="text-sm rounded-lg bg-white/5 p-2">
                    <span className="font-medium">{p.name}</span>{' · '}{p.kind === 'offer' ? tr('Offers {n} seats', { n: p.seats }) : tr('Needs {n} seats', { n: p.seats })}
                    {p.email && <> · <a className="text-brand-400 hover:underline" href={`mailto:${p.email}`}>{p.email}</a></>}
                    {p.note && <span className="block text-earth-400 whitespace-pre-line">{p.note}</span>}
                    {p.mine && (
                      <span className="block text-xs mt-1">
                        <span className={p.status === 'approved' ? 'text-emerald-400' : p.status === 'pending' ? 'text-amber-400' : 'text-red-400'}>
                          {p.status === 'approved' ? tr('Approved') : p.status === 'pending' ? tr('Waiting for the school to approve') : tr('Not approved')}
                        </span>
                        {' · '}<button type="button" className="text-red-400 hover:underline" onClick={() => remove(p.id)}>{tr('Remove')}</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {!mine && (open === key ? (
                <div className="grid gap-2 mt-3 sm:grid-cols-2">
                  <select className="input" aria-label={tr('Offer or need')} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                    <option value="offer">{tr('I can give a ride')}</option>
                    <option value="need">{tr('We need a ride')}</option>
                  </select>
                  <input type="number" min={1} max={8} className="input" aria-label={tr('Seats')} value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} />
                  <textarea className="input sm:col-span-2" rows={2} maxLength={300} placeholder={tr('Where from and when (no phone numbers)')} aria-label={tr('Note')} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  <label className="text-sm flex items-center gap-2 sm:col-span-2">
                    <input type="checkbox" checked={form.shareEmail} onChange={(e) => setForm({ ...form, shareEmail: e.target.checked })} />
                    {tr('Show my email to the other parents on this board')}
                  </label>
                  <div className="flex gap-2 sm:col-span-2">
                    <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => post(ev)}>{busy ? tr('Sending…') : tr('Send to the school')}</button>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(null)}>{tr('Cancel')}</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setOpen(key)}>{tr('Post a ride')}</button>
              ))}
            </div>
          )
        })}
      </div>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  )
}

// ── Postponed / rescheduled ───────────────────────────────────────────────

export function RescheduleBadge({ status, className = '' }) {
  if (!status) return null
  return (
    <p className={`text-xs text-amber-400 flex items-center gap-1 ${className}`}>
      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
      {status.state === 'postponed'
        ? tr('Postponed: a new date will follow')
        : tr('Moved from {date}', { date: fmtDate(status.oldDate) })}
      {status.note ? ` · ${status.note}` : ''}
    </p>
  )
}

export function RescheduleForm({ task, onDone, onCancel }) {
  const [mode, setMode] = useState('postponed')
  const [date, setDate] = useState('')
  const [time, setTime] = useState(task.time || '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const weather = weatherLink(task)

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const d = await call(`/tasks/${encodeURIComponent(task.id)}/reschedule`, { method: 'POST', body: { mode, date, time, note } })
      onDone?.(tr('Done. {n} people were told in the app.', { n: d.notified }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-4 p-3 rounded-xl border border-amber-500/30 space-y-2">
      <p className="label text-xs">{tr('Postpone or move this event')}</p>
      {weather && (
        <a href={weather} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-400 hover:underline inline-flex items-center gap-1">
          <CloudSun className="w-3.5 h-3.5" />{' '}{tr('Check the weather forecast')}
        </a>
      )}
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="flex items-center gap-1"><input type="radio" name={`rs-${task.id}`} checked={mode === 'postponed'} onChange={() => setMode('postponed')} />{' '}{tr('Postponed, new date to follow')}</label>
        <label className="flex items-center gap-1"><input type="radio" name={`rs-${task.id}`} checked={mode === 'rescheduled'} onChange={() => setMode('rescheduled')} />{' '}{tr('Move to a new date')}</label>
      </div>
      {mode === 'rescheduled' && (
        <div className="flex flex-wrap gap-2">
          <input type="date" className="input" aria-label={tr('New date')} min={todayLocal()} value={date} onChange={(e) => setDate(e.target.value)} />
          <input className="input" maxLength={40} placeholder={tr('New time (optional)')} aria-label={tr('New time (optional)')} value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      )}
      <input className="input" maxLength={300} placeholder={tr('Reason (optional), like “storm expected”')} aria-label={tr('Reason')} value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="text-xs text-earth-500">{tr('Everyone signed up, and the parents of students, get a notice in the app.')}</p>
      <div className="flex gap-2">
        <button type="button" className="btn-primary btn-sm" disabled={busy || (mode === 'rescheduled' && !date)} onClick={save}>{busy ? tr('Saving…') : tr('Save and tell everyone')}</button>
        <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>{tr('Cancel')}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </div>
  )
}

// ── Event map ─────────────────────────────────────────────────────────────
// "Show on map" under an in-person event with a position. Leaflet loads only
// when it's opened. The event's own address only.
export function EventMapToggle({ task, className = '' }) {
  const on = useFeature('event_map')
  const [open, setOpen] = useState(false)
  if (!on || !task || task.is_online || task.latitude == null || task.longitude == null) return null
  const lat = Number(task.latitude)
  const lng = Number(task.longitude)
  const osm = `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lng.toFixed(5)}#map=16/${lat.toFixed(5)}/${lng.toFixed(5)}`
  return (
    <div className={className} onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap gap-3 text-xs">
        <button type="button" className="text-brand-400 hover:underline inline-flex items-center gap-1" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <MapIcon className="w-3.5 h-3.5" />{' '}{open ? tr('Hide map') : tr('Show on map')}
        </button>
        <a href={osm} target="_blank" rel="noopener noreferrer" className="text-earth-500 hover:underline">{tr('Open in OpenStreetMap')}</a>
      </div>
      {open && (
        <Suspense fallback={<div className="h-48 w-full rounded-xl bg-white/5 mt-2" />}>
          <div className="mt-2"><EventLocationMap lat={lat} lng={lng} title={task.title || task.location || ''} /></div>
        </Suspense>
      )}
    </div>
  )
}
