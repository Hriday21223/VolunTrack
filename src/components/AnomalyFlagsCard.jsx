import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Hours that look unusual (#1842, part of #1805), above Hours to check:
// likely duplicates, overlapping check-ins, very long days and many sign-offs
// by one unconfirmed supervisor. Only for the adviser to look at: nothing is
// rejected or changed, and "Looks fine" just hides the flag.
// Switch: anomaly_flags.

function flagText(f) {
  const who = f.students.map((s) => s.name).filter(Boolean).join(', ')
  switch (f.kind) {
    case 'duplicate': return tr('{name}: {n} entries look the same ({hours} hours each) on {date}', { name: who, n: f.detail.count, hours: f.detail.hours, date: f.date })
    case 'long_day': return tr('{name}: {hours} hours logged on {date}', { name: who, hours: f.detail.hours, date: f.date })
    case 'overlap': return tr('{name}: checked in at “{a}” and “{b}” at the same time on {date}', { name: who, a: f.detail.events[0], b: f.detail.events[1], date: f.date })
    case 'unconfirmed_supervisor': return tr('{supervisor} signed {n} entries for {count} students without confirming their email', { supervisor: f.detail.supervisor || tr('One supervisor'), n: f.detail.entries, count: f.detail.students })
    default: return ''
  }
}

export default function AnomalyFlagsCard() {
  const on = useFeature('anomaly_flags')
  const [flags, setFlags] = useState(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/safety/anomalies`, { headers: auth() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not check the hours.'))
      setFlags(d.flags || [])
      setErr('')
    } catch (e) { setErr(e.message) }
  }, [])

  useEffect(() => { if (on) load() }, [on, load])

  const markFine = async (id) => {
    const res = await fetch(`${apiUrl}/safety/anomalies/${id}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ fine: true }) })
    if (res.ok) setFlags((list) => list.filter((f) => f.id !== id))
  }

  if (!on) return null
  return (
    <Card className="mb-4" data-testid="anomaly-flags">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" aria-hidden="true" /> {tr('Hours that look unusual')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('From the last 90 days. These are only for you to look at: nothing has been rejected or changed.')}</p>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      {flags && flags.length === 0 && <p className="text-sm text-slate-500">{tr('Nothing looks unusual right now.')}</p>}
      {flags && flags.length > 0 && (
        <ul className="space-y-2">
          {flags.map((f) => (
            <li key={f.id} className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
              <span className="flex-1 min-w-[12rem]">{flagText(f)}</span>
              <button type="button" className="btn-ghost btn-sm" data-no-success onClick={() => markFine(f.id)}>{tr('Looks fine')}</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
