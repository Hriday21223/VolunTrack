import { useCallback, useEffect, useState } from 'react'

// Admin time off (#1243), opened from the desk: ask for days off, see your
// requests, see who's off soon, and (main admin) approve or decline. All on
// the server (/api/admin/desk/leave), nothing on this device. English only,
// like the rest of the admin panel.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/desk/leave`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString([], { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
const range = (a, b) => (a === b ? day(a) : `${day(a)} – ${day(b)}`)
const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) + 1
const STATUS = { pending: 'Waiting for the owner', approved: 'Approved', declined: 'Not approved', cancelled: 'Cancelled' }
const TONE = { pending: 'text-amber-600', approved: 'text-green-600', declined: 'text-red-600', cancelled: 'text-earth-500' }
const todayChicago = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())

export default function AdminTimeOff({ onChange }) {
  const [d, setD] = useState(null)
  const [form, setForm] = useState({ startsOn: '', endsOn: '', reason: '', halfDay: false })
  const [declining, setDeclining] = useState(null) // { id, note }
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    fetch(base, { headers: headers() }).then((r) => (r.ok ? r.json() : null)).then((x) => { if (x) setD(x) }).catch(() => {})
  }, [])
  useEffect(() => { load() }, [load])

  const call = async (url, body, ok) => {
    setBusy(true); setMsg(null)
    try {
      const res = await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify(body || {}) })
      const x = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg(x.error || 'Something went wrong.'); return false }
      setMsg(ok); load(); onChange?.()
      return true
    } finally { setBusy(false) }
  }

  const ask = async (e) => {
    e.preventDefault()
    const done = await call(base, form, d?.isMain ? 'Saved. Your own time off needs nobody’s OK.' : 'Sent. The owner will approve or decline it, and you’ll get an email.')
    if (done) setForm({ startsOn: '', endsOn: '', reason: '', halfDay: false })
  }

  if (!d) return <p className="text-xs text-earth-500 px-1">Loading time off…</p>
  const today = todayChicago()

  return (
    <div className="rounded-xl border border-earth-200 dark:border-earth-700 p-3 space-y-4 text-sm" data-testid="time-off">
      {d.isMain && d.waiting.length > 0 && (
        <section>
          <h3 className="font-semibold mb-1">Time off to review ({d.waiting.length})</h3>
          <ul className="divide-y divide-earth-200 dark:divide-earth-800" data-testid="time-off-waiting">
            {d.waiting.map((l) => (
              <li key={l.id} className="py-2">
                <p><strong>{l.name || 'A co-admin'}</strong> · {range(l.startsOn, l.endsOn)} ({l.halfDay ? 'half day' : `${days(l.startsOn, l.endsOn)} day${days(l.startsOn, l.endsOn) === 1 ? '' : 's'}`})</p>
                <p className="text-earth-500 break-words">{l.reason}</p>
                {declining?.id === l.id ? (
                  <div className="flex flex-wrap gap-2 mt-1">
                    <input className="input py-0.5 text-xs w-64" maxLength={300} placeholder="Optional note, e.g. we need you that week" aria-label="Note for them"
                      value={declining.note} onChange={(e) => setDeclining({ ...declining, note: e.target.value })} />
                    <button type="button" disabled={busy} className="btn-primary btn-sm py-0.5" onClick={async () => { if (await call(`${base}/${encodeURIComponent(l.id)}/decline`, { note: declining.note }, 'Declined. They’ll get an email.')) setDeclining(null) }}>Decline</button>
                    <button type="button" className="btn-ghost btn-sm py-0.5" onClick={() => setDeclining(null)}>Cancel</button>
                  </div>
                ) : (
                  <div className="flex gap-2 mt-1">
                    <button type="button" disabled={busy} className="btn-primary btn-sm py-0.5" onClick={() => call(`${base}/${encodeURIComponent(l.id)}/approve`, {}, 'Approved. They’ll be set to away on those days.')}>Approve</button>
                    <button type="button" disabled={busy} className="btn-ghost btn-sm py-0.5" onClick={() => setDeclining({ id: l.id, note: '' })}>Decline…</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-semibold mb-1">Ask for time off</h3>
        <form onSubmit={ask} className="flex flex-wrap items-end gap-2">
          <label className="text-xs">First day<input type="date" className="input py-1 text-sm block" min={today} required value={form.startsOn}
            onChange={(e) => setForm({ ...form, startsOn: e.target.value, endsOn: form.endsOn && form.endsOn >= e.target.value ? form.endsOn : e.target.value })} /></label>
          <label className="text-xs">Last day<input type="date" className="input py-1 text-sm block" min={form.startsOn || today} required value={form.endsOn}
            onChange={(e) => setForm({ ...form, endsOn: e.target.value })} /></label>
          <label className="text-xs flex-1 min-w-[12rem]">Reason<input className="input py-1 text-sm block w-full" maxLength={300} required placeholder="e.g. Family trip" value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
          {form.startsOn && form.startsOn === form.endsOn && (
            <label className="text-xs inline-flex items-center gap-1 pb-1.5"><input type="checkbox" checked={form.halfDay} onChange={(e) => setForm({ ...form, halfDay: e.target.checked })} data-testid="half-day" /> Half day</label>
          )}
          <button type="submit" disabled={busy} className="btn-primary btn-sm">{d.isMain ? 'Save' : 'Send request'}</button>
        </form>
        <p className="text-xs text-earth-500 mt-1">
          {d.isMain ? 'Your own time off is approved at once.' : 'The owner approves or declines it.'} On those days you’re set to away (no new Inbox conversations or help chats), and back on your own after the last day. If you’re paid by the week, month or year, time off comes off your pay (a half day is half).
        </p>
      </section>
      {msg && <p role="status" className="text-xs text-earth-500">{msg}</p>}

      {d.mine.length > 0 && (
        <section>
          <h3 className="font-semibold mb-1">My requests</h3>
          <ul className="divide-y divide-earth-200 dark:divide-earth-800" data-testid="time-off-mine">
            {d.mine.map((l) => {
              const canCancel = l.status === 'pending' || (l.status === 'approved' && l.endsOn >= today)
              return (
                <li key={l.id} className="py-1.5 flex flex-wrap items-center gap-x-3">
                  <span className="flex-1 min-w-0">{range(l.startsOn, l.endsOn)}{l.halfDay ? ' (half day)' : ''} · <span className="text-earth-500">{l.reason}</span></span>
                  <span className={`text-xs ${TONE[l.status]}`}>{STATUS[l.status]}{l.status === 'declined' && l.note ? `: ${l.note}` : ''}</span>
                  {canCancel && <button type="button" disabled={busy} className="text-xs text-earth-500 hover:underline" onClick={() => call(`${base}/${encodeURIComponent(l.id)}/cancel`, {}, 'Cancelled.')}>Cancel</button>}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-semibold mb-1">Who’s off soon</h3>
        {d.team.length ? (
          <ul className="space-y-0.5" data-testid="time-off-team">
            {d.team.map((l) => (
              <li key={l.id}>{l.name || 'An admin'}: {range(l.startsOn, l.endsOn)}{l.halfDay ? ' (half day)' : ''}{l.startsOn <= today ? <span className="text-amber-600"> (off now)</span> : null}</li>
            ))}
          </ul>
        ) : <p className="text-earth-500">Nobody in the next 60 days.</p>}
      </section>
    </div>
  )
}
