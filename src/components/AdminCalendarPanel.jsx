import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, X, Sparkles, Video, Trash2, Pencil, Plane } from 'lucide-react'
import Card from '@/components/Card.jsx'
import MakeVideoLink from '@/components/MakeVideoLink.jsx'
import BookingAccount from '@/components/BookingAccount.jsx'
import BookingChat from '@/components/BookingChat.jsx'
import BookingPageSettings from '@/components/BookingPageSettings.jsx'

// Admin calendar (#1249): every admin's meetings on one week, booking a team,
// school or organization meeting, and "Find the best time" (when everyone
// picked is free and not on time off). The server refuses a booking that
// would put anyone in two meetings at once. All on the server
// (/api/admin/meetings); times show in this device's time zone.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/meetings`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone
const FIRST_HOUR = 7
const LAST_HOUR = 21
const HOUR_PX = 44
const KIND_LABEL = { team: 'Team', school: 'School', org: 'Organization', other: 'Other' }
const KIND_STYLE = {
  team: 'bg-brand-600/90 border-brand-400 text-white',
  school: 'bg-sky-600/90 border-sky-400 text-white',
  org: 'bg-violet-600/90 border-violet-400 text-white',
  other: 'bg-earth-600/90 border-earth-400 text-white',
}
const LENGTHS = [15, 30, 45, 60, 90, 120]

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const mondayOf = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const timeText = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const dayText = (d) => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const span = (m) => `${new Date(m.startsAt).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${timeText(m.startsAt)} – ${timeText(m.endsAt)}`

// Side-by-side lanes for meetings that overlap in one day column.
function lanes(items) {
  const out = []
  const ends = []
  for (const m of [...items].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))) {
    const s = new Date(m.startsAt).getTime()
    let lane = ends.findIndex((e) => e <= s)
    if (lane === -1) { lane = ends.length; ends.push(0) }
    ends[lane] = new Date(m.endsAt).getTime()
    out.push({ m, lane })
  }
  return out.map((x) => ({ ...x, of: ends.length }))
}

const blankForm = (me, when = null) => {
  const start = when || (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); d.setHours(d.getHours() + 1); return d })()
  return { id: null, title: '', kind: 'team', withName: '', date: ymd(start), time: hm(start), minutes: 30, attendees: [me], link: '', notes: '' }
}

export default function AdminCalendarPanel() {
  const [week, setWeek] = useState(() => mondayOf(new Date()))
  const [d, setD] = useState(null) // { meetings, admins, timeOff, me, isMain }
  const [justMine, setJustMine] = useState(false)
  const [form, setForm] = useState(null)
  const [open, setOpen] = useState(null) // a meeting's details
  const [error, setError] = useState('')
  const [clashes, setClashes] = useState([])
  const [slots, setSlots] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const from = week
    const to = addDays(week, 7)
    try {
      const r = await fetch(`${base}?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`, { headers: headers() })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(x.error || 'Could not load the calendar.')
      setD(x)
    } catch (e) { setError(e.message) }
  }, [week])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load() }, 60000)
    return () => clearInterval(t)
  }, [load])

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week])
  const shown = (d?.meetings || []).filter((m) => !justMine || m.mine)
  const today = ymd(new Date())

  const offOn = (day) => (d?.timeOff || []).filter((l) => l.startsOn <= ymd(day) && l.endsOn >= ymd(day))

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(''); setClashes([])
    const start = new Date(`${form.date}T${form.time}`)
    const body = {
      title: form.title, kind: form.kind, withName: form.withName, link: form.link, notes: form.notes,
      attendees: form.attendees, startsAt: start.toISOString(), endsAt: new Date(start.getTime() + form.minutes * 60000).toISOString(),
    }
    try {
      const r = await fetch(form.id ? `${base}/${encodeURIComponent(form.id)}` : base, { method: form.id ? 'PUT' : 'POST', headers: headers(), body: JSON.stringify(body) })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) { setError(x.error || 'Could not save.'); setClashes(x.clashes || []); return }
      setForm(null); setSlots(null); setWeek(mondayOf(start)); setOpen(x.meeting); load()
    } finally { setBusy(false) }
  }

  const findTimes = async () => {
    setBusy(true); setError(''); setSlots(null)
    try {
      const from = form.date && form.date >= today ? form.date : today
      const q = new URLSearchParams({ attendees: form.attendees.join(','), minutes: String(form.minutes), from, days: '10', tz: TZ, dayStart: '09:00', dayEnd: '17:00' })
      if (form.id) q.set('ignore', form.id)
      const r = await fetch(`${base}/free?${q}`, { headers: headers() })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) { setError(x.error || 'Could not find free times.'); return }
      setSlots(x.slots)
    } finally { setBusy(false) }
  }

  const cancel = async (m) => {
    if (!window.confirm(`Cancel “${m.title}” for everyone in it?`)) return
    const r = await fetch(`${base}/${encodeURIComponent(m.id)}`, { method: 'DELETE', headers: headers() })
    if (!r.ok) { const x = await r.json().catch(() => ({})); setError(x.error || 'Could not cancel it.'); return }
    setOpen(null); load()
  }

  const edit = (m) => {
    const s = new Date(m.startsAt)
    setForm({ id: m.id, title: m.title, kind: m.kind, withName: m.withName || '', date: ymd(s), time: hm(s), minutes: Math.round((new Date(m.endsAt) - s) / 60000), attendees: m.attendees.map((a) => a.id), invited: m.attendees, link: m.link || '', notes: m.notes || '' })
    setOpen(null); setSlots(null); setClashes([]); setError('')
  }

  const toggle = (id) => setForm((f) => ({ ...f, attendees: f.attendees.includes(id) ? f.attendees.filter((x) => x !== id) : [...f.attendees, id] }))
  const slotDays = useMemo(() => {
    const by = new Map()
    for (const s of slots || []) {
      const k = ymd(new Date(s.startsAt))
      if (!by.has(k)) by.set(k, [])
      by.get(k).push(s)
    }
    return [...by.entries()]
  }, [slots])

  if (!d) return <Card className="p-4 text-sm text-earth-500">{error || 'Loading the calendar…'}</Card>
  const weekLabel = `${days[0].toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`

  return (
    <div className="space-y-4" data-testid="admin-calendar">
      <div className="flex flex-wrap items-center gap-2">
        <label className="ml-auto text-sm inline-flex items-center gap-1.5"><input type="checkbox" checked={justMine} onChange={(e) => setJustMine(e.target.checked)} /> Just my meetings</label>
        <label className="text-sm inline-flex items-center gap-1.5" title="An email when you’re added to, moved in, or taken off a meeting, and reminders a day and 15 minutes before">
          <input type="checkbox" data-testid="meeting-emails" checked={d.emails !== false} onChange={async (e) => {
            const on = e.target.checked
            setD((cur) => ({ ...cur, emails: on }))
            const r = await fetch(`${base}/emails`, { method: 'PUT', headers: headers(), body: JSON.stringify({ on }) })
            if (!r.ok) { setD((cur) => ({ ...cur, emails: !on })); setError('Could not save that.') }
          }} /> Email me invites and reminders
        </label>
        <button type="button" className="btn-primary btn-sm" onClick={() => { setForm(blankForm(d.me)); setOpen(null); setSlots(null); setClashes([]); setError('') }} data-testid="book-meeting">
          <Plus className="w-4 h-4 mr-1" /> Book a meeting
        </button>
      </div>
      <p className="text-xs text-earth-500">Every admin sees the whole team’s meetings here, so you can see who is busy. Nobody can be booked into two meetings at once or on a day off. Everyone in a meeting gets an email invite (with a calendar file) and reminders a day and 15 minutes before. Times are in your time zone ({TZ}).</p>
      {error && !form && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <BookingPageSettings />

      {form && (
        <Card className="p-4" data-testid="meeting-form">
          <form onSubmit={save} className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{form.id ? 'Change the meeting' : 'Book a meeting'}</h3>
              <button type="button" aria-label="Close" onClick={() => { setForm(null); setSlots(null); setClashes([]); setError('') }}><X className="w-4 h-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">Title<input className="input w-full" required maxLength={120} placeholder="e.g. Onboarding call" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label className="block">Kind
                <select className="input w-full" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  <option value="team">Team meeting</option>
                  <option value="school">School meeting</option>
                  <option value="org">Organization meeting</option>
                  <option value="other">Other</option>
                </select>
              </label>
              {form.kind !== 'team' && (
                <label className="block sm:col-span-2">{form.kind === 'school' ? 'Which school?' : form.kind === 'org' ? 'Which organization?' : 'With (optional)'}
                  <input className="input w-full" maxLength={120} required={form.kind === 'school' || form.kind === 'org'} placeholder={form.kind === 'school' ? 'e.g. Lincoln High School' : form.kind === 'org' ? 'e.g. Dallas ISD' : ''} value={form.withName} onChange={(e) => setForm({ ...form, withName: e.target.value })} />
                </label>
              )}
              <label className="block">Day<input type="date" className="input w-full" required min={form.id ? undefined : today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
              <div className="flex gap-2">
                <label className="block flex-1">Start<input type="time" className="input w-full" required step={300} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></label>
                <label className="block flex-1">Length
                  <select className="input w-full" value={form.minutes} onChange={(e) => setForm({ ...form, minutes: Number(e.target.value) })}>
                    {[...new Set([...LENGTHS, form.minutes])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n < 60 ? `${n} min` : `${n / 60} h`.replace('.5 h', ' h 30')}</option>)}
                  </select>
                </label>
              </div>
            </div>
            <fieldset>
              <legend className="mb-1">Who’s in it</legend>
              <div className="flex flex-wrap gap-2">
                {[...d.admins, ...(form.invited || []).filter((p) => !d.admins.some((a) => a.id === p.id))].map((a) => {
                  const off = offOn(new Date(`${form.date}T12:00`)).some((l) => l.adminId === a.id)
                  return (
                    <label key={a.id} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${form.attendees.includes(a.id) ? 'border-brand-500 bg-brand-500/10' : 'border-earth-300 dark:border-earth-700'}`}>
                      <input type="checkbox" checked={form.attendees.includes(a.id)} onChange={() => toggle(a.id)} />
                      {a.id === d.me ? 'You' : a.name}
                      {off && <span className="text-amber-600 text-xs inline-flex items-center gap-0.5"><Plane className="w-3 h-3" /> off that day</span>}
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="block">Meeting link (optional)<input className="input w-full" type="url" maxLength={500} placeholder="https://meet.google.com/…"value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} /></label>
                <MakeVideoLink kind={form.kind === 'team' ? 'team' : 'guest'} onError={setError} onLink={(link) => setForm((x) => ({ ...x, link }))} />
              </div>
              <label className="block">Notes (optional)<input className="input w-full" maxLength={1000} placeholder="Agenda, who to call…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              <button type="submit" disabled={busy} className="btn-primary btn-sm">{form.id ? 'Save' : 'Book it'}</button>
              <button type="button" disabled={busy} className="btn-ghost btn-sm" onClick={findTimes} data-testid="find-best-time"><Sparkles className="w-4 h-4 mr-1" /> Find the best time</button>
              <span className="text-xs text-earth-500">Looks 10 days ahead from the day picked, 9 AM – 5 PM on weekdays, when everyone ticked is free.</span>
            </div>
            {error && <p role="alert" className="text-red-600">{error}</p>}
            {clashes.length > 0 && (
              <ul className="text-sm rounded-lg border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-900/20 p-2 space-y-0.5" data-testid="clashes">
                {clashes.map((c, i) => (
                  <li key={i}><strong>{c.name}</strong>: {c.timeOff ? `on time off ${c.timeOff.startsOn === c.timeOff.endsOn ? c.timeOff.startsOn : `${c.timeOff.startsOn} – ${c.timeOff.endsOn}`}` : `already in “${c.title}”, ${timeText(c.startsAt)} – ${timeText(c.endsAt)}`}</li>
                ))}
              </ul>
            )}
            {slots && (
              <div data-testid="free-slots">
                {slots.length === 0 ? <p className="text-earth-500">No time works for everyone in the next 10 days. Try fewer people or a shorter meeting.</p> : (
                  <div className="space-y-1.5">
                    <p className="font-medium">Everyone is free at these times. Pick one:</p>
                    {slotDays.map(([day, list]) => (
                      <div key={day} className="flex flex-wrap items-center gap-1.5">
                        <span className="w-28 text-xs text-earth-500">{dayText(new Date(`${day}T12:00`))}</span>
                        {list.map((s) => (
                          <button key={s.startsAt} type="button" className={`rounded-full border px-2.5 py-0.5 text-xs hover:bg-brand-500/10 ${form.date === day && form.time === hm(new Date(s.startsAt)) ? 'border-brand-500 bg-brand-500/20' : 'border-earth-300 dark:border-earth-700'}`}
                            onClick={() => { const t = new Date(s.startsAt); setForm({ ...form, date: ymd(t), time: hm(t) }); setClashes([]); setError('') }}>
                            {timeText(s.startsAt)}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>
        </Card>
      )}

      {open && (
        <Card className="p-4 text-sm" data-testid="meeting-details">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-xs uppercase tracking-wide text-earth-500">{open.kindLabel}{open.withName ? ` · ${open.withName}` : ''}</p>
              <h3 className="font-semibold text-base">{open.title}</h3>
              <p>{span(open)}</p>
              <p className="text-earth-500">With {open.attendees.map((a) => (a.id === d.me ? 'you' : a.name)).join(', ')}{open.createdName ? ` · booked by ${open.createdBy === d.me ? 'you' : open.createdName}` : ''}</p>
              {open.link && <a href={open.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-600 hover:underline mt-1"><Video className="w-4 h-4" /> Join the call</a>}
              {open.booking && (
                <div className="mt-1" data-testid="booked-by">
                  <p>Booked by {open.booking.name}, <a href={`mailto:${open.booking.email}`} className="text-brand-600 hover:underline break-all">{open.booking.email}</a></p>
                  {open.booking.phone && <p>Phone: <a href={`tel:${open.booking.phone.replace(/[^+\d]/g, '')}`} className="text-brand-600 hover:underline">{open.booking.phone}</a></p>}
                  {open.booking.guests?.length > 0 && <p className="break-words">Also invited: {open.booking.guests.join(', ')}</p>}
                  {open.booking.note && <p className="whitespace-pre-wrap break-words">{open.booking.note}</p>}
                  <p className="text-xs text-earth-500">They get an email if you move or cancel this call.</p>
                </div>
              )}
              {open.notes && <p className="mt-1 whitespace-pre-wrap break-words">{open.notes}</p>}
            </div>
            {open.canEdit && <button type="button" className="btn-ghost btn-sm" onClick={() => edit(open)}><Pencil className="w-3.5 h-3.5 mr-1" /> Change</button>}
            {open.canEdit && <button type="button" className="btn-ghost btn-sm text-red-600" onClick={() => cancel(open)}><Trash2 className="w-3.5 h-3.5 mr-1" /> Cancel it</button>}
            <button type="button" aria-label="Close" onClick={() => setOpen(null)}><X className="w-4 h-4" /></button>
          </div>
          {open.booking && open.canEdit && <BookingAccount key={`a-${open.id}`} meetingId={open.id} booking={open.booking} withName={open.withName} onBooking={(booking) => { setOpen((o) => (o ? { ...o, booking } : o)); load() }} />}
          {open.booking && open.canEdit && <BookingChat key={open.id} meetingId={open.id} name={open.booking.name} onLink={(link) => { setOpen((o) => (o ? { ...o, link } : o)); load() }} />}
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost btn-sm" aria-label="Last week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft className="w-4 h-4" /></button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setWeek(mondayOf(new Date()))}>This week</button>
        <button type="button" className="btn-ghost btn-sm" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><ChevronRight className="w-4 h-4" /></button>
        <h2 className="font-semibold ml-1" data-testid="week-label">{weekLabel}</h2>
      </div>
      <Card className="p-0 overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[3rem_repeat(7,1fr)] border-b border-earth-200 dark:border-earth-700 text-xs">
            <div />
            {days.map((day) => {
              const off = offOn(day)
              return (
                <div key={ymd(day)} className={`px-1.5 py-1.5 border-l border-earth-200 dark:border-earth-700 ${ymd(day) === today ? 'bg-brand-500/10' : ''}`}>
                  <div className={`font-semibold ${ymd(day) === today ? 'text-brand-600' : ''}`}>{dayText(day)}</div>
                  {off.map((l) => <div key={l.adminId + l.startsOn} className="text-amber-600 truncate" title={`${l.name} is off`}><Plane className="w-3 h-3 inline mr-0.5" />{l.adminId === d.me ? 'You' : l.name} off</div>)}
                </div>
              )
            })}
          </div>
          <div className="grid grid-cols-[3rem_repeat(7,1fr)] relative" style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}>
            <div className="relative">
              {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
                <div key={i} className="absolute right-1 text-[0.625rem] text-earth-500" style={{ top: i * HOUR_PX - 6 }}>{i ? new Date(2000, 0, 1, FIRST_HOUR + i).toLocaleTimeString([], { hour: 'numeric' }) : ''}</div>
              ))}
            </div>
            {days.map((day) => {
              const dayStart = new Date(day); dayStart.setHours(FIRST_HOUR, 0, 0, 0)
              const dayEnd = new Date(day); dayEnd.setHours(LAST_HOUR, 0, 0, 0)
              const items = shown.filter((m) => new Date(m.startsAt) < dayEnd && new Date(m.endsAt) > dayStart)
              return (
                <div key={ymd(day)} className={`relative border-l border-earth-200 dark:border-earth-700 ${ymd(day) === today ? 'bg-brand-500/5' : ''}`}
                  onDoubleClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    const mins = Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30
                    const when = new Date(dayStart.getTime() + mins * 60000)
                    if (when > new Date()) { setForm(blankForm(d.me, when)); setOpen(null); setSlots(null); setClashes([]); setError('') }
                  }}>
                  {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => <div key={i} className="absolute left-0 right-0 border-t border-earth-200/60 dark:border-earth-800" style={{ top: i * HOUR_PX }} />)}
                  {lanes(items).map(({ m, lane, of }) => {
                    const s = Math.max(new Date(m.startsAt).getTime(), dayStart.getTime())
                    const e = Math.min(new Date(m.endsAt).getTime(), dayEnd.getTime())
                    const top = ((s - dayStart.getTime()) / 3600000) * HOUR_PX
                    const height = Math.max(18, ((e - s) / 3600000) * HOUR_PX - 2)
                    return (
                      <button key={m.id} type="button" onClick={() => { setOpen(m); setForm(null) }}
                        className={`absolute rounded-md border px-1 py-0.5 text-left text-[0.6875rem] leading-tight overflow-hidden ${KIND_STYLE[m.kind]} ${m.mine ? '' : 'opacity-70'} ${open?.id === m.id ? 'ring-2 ring-amber-400' : ''}`}
                        style={{ top, height, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}
                        title={`${m.title} · ${span(m)} · ${m.attendees.map((a) => a.name).join(', ')}`} data-testid="meeting-block">
                        <span className="font-semibold block truncate">{m.title}</span>
                        <span className="block truncate">{timeText(m.startsAt)} · {KIND_LABEL[m.kind]}</span>
                        {height > 40 && <span className="block truncate opacity-90">{m.attendees.map((a) => (a.id === d.me ? 'You' : a.name.split(' ')[0])).join(', ')}</span>}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </Card>
      <p className="text-xs text-earth-500">Faded meetings are ones you’re not in. Double-click an empty time to book it.</p>
    </div>
  )
}
