import { useCallback, useEffect, useState } from 'react'
import { LifeBuoy, Plus, Trash2, AlertTriangle } from 'lucide-react'
import Card from '@/components/Card.jsx'

// Help desk roster (#1268): who covers live chat when, every week, in the
// help desk's own time zone. On Admin → Calendar and Admin → Help desk.
// Everyone adds and removes their own shifts; the main admin, anyone's.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/roster`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
async function call(path, opts = {}) {
  const res = await fetch(`${base}${path}`, { headers: headers(), ...opts })
  if (res.status === 204) return {}
  const x = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(x.error || 'Something went wrong.')
  return x
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEK = [1, 2, 3, 4, 5, 6, 0] // Monday first
const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)
const clock = (t) => {
  if (t === '24:00') return 'midnight'
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}
const tzName = (tz) => (tz || '').split('/').pop().replace(/_/g, ' ')

export default function HelpDeskRoster() {
  const [d, setD] = useState(null)
  const [f, setF] = useState(null) // { userId, weekday, from, to }
  const [msg, setMsg] = useState(null)
  const load = useCallback(() => { call('').then(setD).catch((e) => setMsg(e.message)) }, [])
  useEffect(() => { load() }, [load])
  if (!d) return <Card><p className="text-sm text-earth-500">{msg || 'Loading the help desk roster…'}</p></Card>

  const add = async (e) => {
    e.preventDefault()
    setMsg(null)
    try { await call('', { method: 'POST', body: JSON.stringify(f) }); setF(null); load() } catch (err) { setMsg(err.message) }
  }
  const remove = async (s) => {
    if (!window.confirm(`Take ${s.userId === d.me ? 'your' : `${s.name}’s`} ${DAYS[s.weekday]} ${clock(s.from)} – ${clock(s.to)} shift off the roster?`)) return
    try { await call(`/${s.id}`, { method: 'DELETE' }); load() } catch (err) { setMsg(err.message) }
  }
  const gapsBy = (day) => (d.gaps || []).filter((g) => g.weekday === day)
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h2 className="font-semibold flex items-center gap-2"><LifeBuoy className="w-4 h-4" aria-hidden="true" /> Help desk roster</h2>
        {!f && <button type="button" className="btn-primary btn-sm" onClick={() => setF({ userId: d.me, weekday: 1, from: '09:00', to: '13:00' })} data-testid="roster-add"><Plus className="w-4 h-4 inline mr-1" aria-hidden="true" />Add a shift</button>}
      </div>
      <p className="text-xs text-earth-500 mb-3">
        Every week, in {tzName(d.tz)} time. {d.onNow.length ? <span className="text-emerald-600 font-medium" data-testid="roster-on-now">On now: {d.onNow.join(', ')}.</span> : 'Nobody is on a shift right now.'} People get a reminder 10 minutes before their shift.
      </p>
      {f && (
        <form onSubmit={add} className="rounded-xl border border-brand-500/40 bg-brand-500/5 p-3 mb-3 flex flex-wrap items-end gap-2 text-sm" data-testid="roster-form">
          {d.isMain && (
            <label className="text-xs">Who
              <select className="input py-1 text-sm block" value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} data-testid="roster-who">
                {d.admins.map((a) => <option key={a.id} value={a.id}>{a.id === d.me ? `${a.name} (me)` : a.name}</option>)}
              </select>
            </label>
          )}
          <label className="text-xs">Day
            <select className="input py-1 text-sm block" value={f.weekday} onChange={(e) => setF({ ...f, weekday: Number(e.target.value) })} data-testid="roster-day">
              {WEEK.map((w) => <option key={w} value={w}>{DAYS[w]}</option>)}
            </select>
          </label>
          <label className="text-xs">From
            <select className="input py-1 text-sm block" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="roster-from">
              {TIMES.map((t) => <option key={t} value={t}>{clock(t)}</option>)}
            </select>
          </label>
          <label className="text-xs">To
            <select className="input py-1 text-sm block" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="roster-to">
              {[...TIMES.slice(1), '24:00'].map((t) => <option key={t} value={t}>{clock(t)}</option>)}
            </select>
          </label>
          <button type="submit" className="btn-primary btn-sm" data-testid="roster-save">Add</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => { setF(null); setMsg(null) }}>Cancel</button>
        </form>
      )}
      {msg && <p role="alert" className="text-sm text-red-500 mb-2">{msg}</p>}
      <ul className="divide-y divide-earth-200 dark:divide-earth-800 rounded-xl border border-earth-200 dark:border-earth-700 text-sm" data-testid="roster">
        {WEEK.map((day) => {
          const list = d.shifts.filter((s) => s.weekday === day)
          const gaps = gapsBy(day)
          return (
            <li key={day} className={`px-3 py-2 flex flex-wrap items-center gap-2 ${day === d.today ? 'bg-brand-500/5' : ''}`} data-testid="roster-day-row">
              <span className={`w-12 shrink-0 font-semibold ${day === d.today ? 'text-brand-500' : ''}`}>{DAYS[day]}</span>
              {list.length === 0 && gaps.length === 0 && <span className="text-xs text-earth-500">Nobody</span>}
              {list.map((s) => (
                <span key={s.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${s.userId === d.me ? 'bg-brand-600 text-white' : 'bg-earth-500/15'}`} data-testid="roster-shift">
                  {s.userId === d.me ? 'You' : s.name} · {clock(s.from)} – {clock(s.to)}{s.away ? ' (away)' : ''}
                  {(d.isMain || s.userId === d.me) && <button type="button" onClick={() => remove(s)} aria-label={`Remove ${s.name}’s shift`} className="opacity-70 hover:opacity-100"><Trash2 className="w-3 h-3" /></button>}
                </span>
              ))}
              {gaps.map((g) => (
                <span key={g.from} className="inline-flex items-center gap-1 rounded-full bg-red-500/15 text-red-500 px-2 py-0.5 text-xs font-semibold" data-testid="roster-gap">
                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />Nobody {clock(g.from)} – {clock(g.to)}
                </span>
              ))}
            </li>
          )
        })}
      </ul>
      <p className="text-xs text-earth-500 mt-2">
        {d.gaps === null
          ? 'Turn on Chat hours (on the Help desk tab) to see the open times nobody covers.'
          : (d.gaps.length ? `${d.gaps.length} open time${d.gaps.length === 1 ? '' : 's'} in chat hours with nobody on the roster. The main admin gets a notice an hour before one.` : 'Every open hour is covered.')}
      </p>
    </Card>
  )
}
