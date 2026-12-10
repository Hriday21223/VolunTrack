import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Target, Pencil, ExternalLink, AlertTriangle } from 'lucide-react'
import Card from '@/components/Card.jsx'

// Admin → Today (#1265): the first page of the admin panel. One row of
// numbers (only the admin's areas), today's meetings and this month's goals
// (#1270). Re-checks every minute while the page is visible.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })
const GOAL_FIELDS = [['schools', 'New schools'], ['organizations', 'New organizations'], ['signups', 'Sign-ups'], ['hours', 'Hours logged']]

export default function AdminTodayPanel() {
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    if (document.hidden) return
    fetch(`${apiUrl}/admin/today`, { headers: headers() })
      .then(async (r) => { const x = await r.json().catch(() => ({})); if (!r.ok) throw new Error(x.error || 'Could not load today.'); setD(x); setErr('') })
      .catch((e) => setErr(e.message))
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    document.addEventListener('visibilitychange', load)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', load) }
  }, [load])

  const startEdit = () => {
    const cur = Object.fromEntries((d?.goals?.goals || []).map((g) => [g.key, String(g.target)]))
    setEditing(Object.fromEntries(GOAL_FIELDS.map(([k]) => [k, cur[k] || ''])))
  }
  const saveGoals = async () => {
    setSaving(true); setErr('')
    try {
      const res = await fetch(`${apiUrl}/admin/today/goals`, { method: 'PUT', headers: headers(), body: JSON.stringify(editing) })
      const x = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(x.error || 'Could not save the goals.')
      setD((cur) => ({ ...cur, goals: x.goals })); setEditing(null)
    } catch (e) { setErr(e.message) } finally { setSaving(false) }
  }

  if (!d) return <p className="text-sm text-earth-500">{err || 'Loading…'}</p>
  const monthName = new Date(`${d.goals.month}-15T12:00:00`).toLocaleDateString([], { month: 'long' })

  return (
    <div className="space-y-6" data-testid="admin-today">
      {err && <p role="alert" className="text-sm text-red-500">{err}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" data-testid="today-cards">
        {d.cards.map((c) => (
          <Link key={c.key} to={c.to} data-testid={`today-${c.key}`}
            className={`rounded-2xl border p-4 hover:shadow-sm transition ${c.alert ? 'border-amber-500/50 bg-amber-500/5' : 'border-earth-200 dark:border-earth-800 bg-white/60 dark:bg-earth-900/40'}`}>
            <p className="text-2xl font-display font-bold text-earth-900 dark:text-earth-50">{fmt(c.value)}</p>
            <p className="text-sm text-earth-600 dark:text-earth-300">{c.label}</p>
            {c.detail && <p className="text-xs text-earth-500 mt-0.5">{c.detail}</p>}
          </Link>
        ))}
      </div>

      {d.atRisk?.length > 0 && (
        <Card data-testid="today-at-risk">
          <h3 className="font-display font-semibold flex items-center gap-2 mb-1"><AlertTriangle className="w-4 h-4 text-red-400" aria-hidden="true" /> Customers at risk</h3>
          <p className="text-xs text-earth-500 mb-2">Paying, and no hours logged, sign-ins or new students for {d.quietDays}+ days. Get in touch before they stop paying.</p>
          <ul className="divide-y divide-earth-200 dark:divide-earth-800 text-sm">
            {d.atRisk.slice(0, 10).map((r) => (
              <li key={`${r.kind}-${r.id}`} className="py-1.5 flex items-center justify-between gap-2">
                <Link to={`/admin/${r.kind === 'school' ? 'schools' : 'organizations'}?crm=${encodeURIComponent(r.id)}`} className="text-brand-600 hover:underline truncate">{r.name}</Link>
                <span className="text-xs text-earth-500 shrink-0">{r.kind === 'school' ? 'School' : 'Organization'} · {r.lastActiveAt ? `last active ${new Date(r.lastActiveAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : 'never active'}</span>
              </li>
            ))}
          </ul>
          {d.atRisk.length > 10 && <p className="text-xs text-earth-500 mt-1">and {d.atRisk.length - 10} more: <Link to="/admin/schools?risk=1" className="text-brand-600 hover:underline">schools</Link> · <Link to="/admin/organizations?risk=1" className="text-brand-600 hover:underline">organizations</Link></p>}
        </Card>
      )}

      <Card>
        <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><CalendarClock className="w-4 h-4" aria-hidden="true" /> Today’s meetings</h3>
        {d.meetings.length === 0 ? (
          <p className="text-sm text-earth-500">No meetings today. <Link to="/admin/calendar" className="text-brand-600 hover:underline">Open the calendar</Link></p>
        ) : (
          <ul className="divide-y divide-earth-200 dark:divide-earth-800 text-sm" data-testid="today-meetings">
            {d.meetings.map((m) => (
              <li key={m.id} className={`py-2 flex flex-wrap items-center gap-x-3 ${m.mine ? '' : 'opacity-60'}`}>
                <span className="w-36 shrink-0 text-earth-500">{time(m.startsAt)} – {time(m.endsAt)}</span>
                <Link to="/admin/calendar" className="font-medium hover:underline flex-1 min-w-0 truncate">{m.title}{m.withName ? ` · ${m.withName}` : ''}</Link>
                {!m.mine && <span className="text-xs text-earth-500">You’re not in it</span>}
                {m.mine && m.link && <a href={m.link} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1">Join <ExternalLink className="w-3 h-3" aria-hidden="true" /></a>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="font-display font-semibold flex items-center gap-2"><Target className="w-4 h-4" aria-hidden="true" /> {monthName} goals</h3>
          {d.isMain && !editing && (
            <button type="button" className="btn-ghost btn-sm" onClick={startEdit} data-testid="edit-goals"><Pencil className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {d.goals.goals.length ? 'Change goals' : 'Set goals'}</button>
          )}
        </div>
        {editing ? (
          <div data-testid="goals-form">
            <p className="text-xs text-earth-500 mb-2">Targets for {monthName}. Leave one blank to skip it. Test accounts and admins aren’t counted.</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {GOAL_FIELDS.map(([k, label]) => (
                <label key={k} className="text-sm">
                  <span className="block text-earth-600 dark:text-earth-300 mb-1">{label}</span>
                  <input type="number" min="0" step="1" inputMode="numeric" className="input" value={editing[k]} onChange={(e) => setEditing({ ...editing, [k]: e.target.value })} />
                </label>
              ))}
            </div>
            <div className="flex gap-2 mt-3">
              <button type="button" className="btn-primary btn-sm" disabled={saving} onClick={saveGoals}>{saving ? 'Saving…' : 'Save goals'}</button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
            </div>
          </div>
        ) : d.goals.goals.length === 0 ? (
          <p className="text-sm text-earth-500">{d.isMain ? 'No goals for this month yet.' : 'The main admin hasn’t set goals for this month.'}</p>
        ) : (
          <ul className="space-y-3" data-testid="goals">
            {d.goals.goals.map((g) => (
              <li key={g.key}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="font-medium">{g.label}</span>
                  <span className="text-earth-500">{fmt(g.done)} of {fmt(g.target)}{g.percent >= 100 ? ' · Done!' : ` · ${g.percent}%`}</span>
                </div>
                <div className="h-2 rounded-full bg-earth-200 dark:bg-earth-800 overflow-hidden" role="progressbar" aria-label={g.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={g.percent}>
                  <div className={`h-full rounded-full ${g.percent >= 100 ? 'bg-emerald-500' : 'bg-brand-500'}`} style={{ width: `${g.percent}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
