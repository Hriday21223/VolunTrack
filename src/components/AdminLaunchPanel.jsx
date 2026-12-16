import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, RefreshCw, Rocket } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const ICON = { ok: CheckCircle2, warn: AlertTriangle, fail: XCircle }
const COLOR = { ok: 'text-brand-400', warn: 'text-amber-400', fail: 'text-red-400' }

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
              {data.summary.ok} ready · {data.summary.warn} to check · {data.summary.fail} not ready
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
            {data.items.filter((i) => i.group === g).map((i) => {
              const Icon = ICON[i.status]
              return (
                <li key={i.id} className="flex items-start gap-3 py-2.5" data-testid={`launch-${i.id}`} data-status={i.status}>
                  <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${COLOR[i.status]}`} aria-label={i.status === 'ok' ? 'Ready' : i.status === 'warn' ? 'Check' : 'Not ready'} />
                  <div className="min-w-0">
                    <p className="font-medium">{i.label}</p>
                    <p className="text-sm text-earth-400">{i.detail}</p>
                    {i.status !== 'ok' && i.fix && <p className="text-xs text-earth-500 mt-0.5">What to do: {i.fix}</p>}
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
