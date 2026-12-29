import { useCallback, useEffect, useState } from 'react'
import { Copy, UserCheck } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Check-in helpers (#1801), in the Kiosk dialog on My Tasks: give someone a
// link that only runs this event's QR check-in and check-out (no names list,
// no contact details, no other events). It stops working when the event's day
// ends, and can be turned off at once. The link is shown once.
export default function CheckinHelpersSection({ task }) {
  const [links, setLinks] = useState([])
  const [label, setLabel] = useState('')
  const [made, setMade] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${apiUrl}/checkin-helpers/tasks/${task.id}`, { headers: auth() })
      const d = await r.json().catch(() => ({}))
      if (r.ok) setLinks(d.links || [])
    } catch { /* the list is optional */ }
  }, [task.id])
  useEffect(() => { load() }, [load])

  const make = async (e) => {
    e.preventDefault()
    setBusy(true); setError(''); setMsg('')
    try {
      const r = await fetch(`${apiUrl}/checkin-helpers/tasks/${task.id}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Something went wrong.'))
      setMade(`${SITE}${d.path}`)
      setLabel('')
      load()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const turnOff = async (id) => {
    setError('')
    try {
      const r = await fetch(`${apiUrl}/checkin-helpers/${id}`, { method: 'DELETE', headers: auth() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Something went wrong.'))
      load()
    } catch (err) { setError(err.message) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(made); setMsg(tr('Link copied')) } catch { setMsg('') }
  }

  const active = links.filter((l) => l.active)
  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <p className="font-medium flex items-center gap-2"><UserCheck className="w-4 h-4 text-brand-400" aria-hidden="true" /> {tr('Check-in helpers')}</p>
      <p className="text-sm text-earth-300 mt-1">{tr('Give a helper a link that only runs check-in and check-out for this event. They see no contact details and no other events, and the link stops working when the event’s day ends.')}</p>
      <form onSubmit={make} className="mt-3 flex gap-2">
        <label htmlFor="helper-label" className="sr-only">{tr('Helper’s name')}</label>
        <input id="helper-label" className="input flex-1" maxLength={60} placeholder={tr('Helper’s name')} value={label} onChange={(e) => setLabel(e.target.value)} />
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? tr('Making…') : tr('Make a link')}</button>
      </form>
      {made && (
        <div className="mt-3 rounded-lg bg-white/5 p-3 text-sm">
          <p className="text-amber-300">{tr('Copy it now: it is shown only once.')}</p>
          <p className="break-all font-mono text-xs mt-1">{made}</p>
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={copy}><Copy className="w-4 h-4" /> {tr('Copy link')}</button>
        </div>
      )}
      {msg && <p className="text-sm text-brand-300 mt-2">{msg}</p>}
      {error && <p role="alert" className="text-sm text-red-400 mt-2">{error}</p>}
      {active.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {active.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2">
              <span className="min-w-0 truncate">{l.label}{l.lastUsedAt ? ` · ${tr('used')}` : ''}</span>
              <button type="button" className="btn-ghost btn-sm text-red-300" onClick={() => turnOff(l.id)}>{tr('Turn off')}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
