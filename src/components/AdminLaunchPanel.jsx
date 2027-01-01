import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, Rocket } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const ICON = { ok: CheckCircle2, warn: AlertTriangle, fail: XCircle }
const COLOR = { ok: 'text-brand-400', warn: 'text-amber-400', fail: 'text-red-400' }
// Green = nothing to do; yellow and red rows are tinted and tagged so work
// stands out at a glance.
const ROW = { ok: '', warn: 'bg-amber-500/10 border-l-4 border-amber-400', fail: 'bg-red-500/10 border-l-4 border-red-400' }
const TAG = { ok: 'All good', warn: 'Needs work', fail: 'Fix now' }
const TAG_COLOR = { ok: 'bg-brand-500/15 text-brand-300', warn: 'bg-amber-500/20 text-amber-300', fail: 'bg-red-500/20 text-red-300' }
const ORDER = { fail: 0, warn: 1, ok: 2 }

// Launch checklist (#1492), main admin only: what must work before launch,
// from GET /api/admin/launch. English only, like the rest of the admin panel.
export default function AdminLaunchPanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/admin/launch`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not run the checks.')
      setData(d)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }, [])
  useEffect(() => { load() }, [load])

  const groups = data ? [...new Set(data.items.map((i) => i.group))] : []
  const days = data?.daysToLaunch
  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center gap-4">
        <Rocket className="w-8 h-8 text-brand-400 shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="font-display text-lg font-semibold">
            {days == null ? 'Launch checklist' : days > 0 ? `${days} day${days === 1 ? '' : 's'} to launch` : days === 0 ? 'Launch day!' : 'Launched'}
          </p>
          {data && (
            <p className="text-sm text-earth-400">
              {data.summary.ok} all good · {data.summary.warn + data.summary.fail} need work
              {' · '}checked {new Date(data.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </p>
          )}
        </div>
        <button type="button" onClick={load} disabled={busy} className="btn-secondary text-sm">
          <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" /> Check again
        </button>
      </Card>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!data && !error && <p className="text-sm text-earth-400">Running the checks…</p>}
      {groups.map((g) => (
        <Card key={g}>
          <h3 className="font-semibold mb-2">{g}</h3>
          <ul className="divide-y divide-white/5">
            {data.items.filter((i) => i.group === g).sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((i) => {
              const Icon = ICON[i.status]
              return (
                <li key={i.id} className={`flex items-start gap-3 py-2.5 px-2 rounded-lg my-1 ${ROW[i.status]}`} data-testid={`launch-${i.id}`} data-status={i.status}>
                  <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${COLOR[i.status]}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${i.status === 'ok' ? '' : COLOR[i.status]}`}>
                      {i.label}
                      <span className={`ml-2 align-middle text-[0.6875rem] font-semibold px-2 py-0.5 rounded-full ${TAG_COLOR[i.status]}`}>{TAG[i.status]}</span>
                    </p>
                    <p className="text-sm text-earth-400">{i.detail}</p>
                    {i.status !== 'ok' && i.fix && <p className="text-sm text-earth-200 mt-1"><span className="font-semibold">What to do:</span> {i.fix}</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      ))}
    </div>
  )
}
