import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const day = (t) => (t ? new Date(t).toLocaleDateString() : '')

// Verified partner nonprofits (#1801), Admin → People (Users area): approve or
// decline Task Makers who asked, and remove a badge. Only the decision, who
// and when are kept. English only, like the rest of the admin panel.
export default function AdminVerifiedPartners() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${apiUrl}/partner-verification/admin`, { headers: auth() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not load the list.')
      setData(d)
    } catch (e) { setError(e.message) }
  }, [])
  useEffect(() => { load() }, [load])

  const decide = async (id, decision) => {
    if (decision === 'remove' && !window.confirm('Remove the verified badge from this Task Maker?')) return
    setBusy(id); setError('')
    try {
      const r = await fetch(`${apiUrl}/partner-verification/admin/${encodeURIComponent(id)}`, { method: 'POST', headers: auth(), body: JSON.stringify({ decision }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not save.')
      await load()
    } catch (e) { setError(e.message) } finally { setBusy('') }
  }

  if (!data && !error) return null
  return (
    <Card>
      <h2 className="font-display font-semibold text-lg flex items-center gap-2"><BadgeCheck className="w-5 h-5 text-sky-500" aria-hidden="true" /> Verified partner nonprofits</h2>
      <p className="text-sm text-earth-500 mt-1">Check the organization yourself (website, a phone call), then decide. Only the decision, who made it and when are kept; no documents.</p>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
      {data && (
        <>
          <h3 className="font-semibold mt-4">Waiting ({data.waiting.length})</h3>
          {data.waiting.length === 0 ? <p className="text-sm text-earth-500">Nobody is waiting.</p> : (
            <ul className="divide-y divide-earth-100 dark:divide-white/10">
              {data.waiting.map((p) => (
                <li key={p.id} className="py-2 text-sm flex flex-wrap items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="font-medium">{p.name}</span> · {p.email} · {p.tasks} tasks · asked {day(p.requestedAt)}
                    {p.website && <span className="block break-all">{p.website}</span>}
                    {p.note && <span className="block text-earth-500 break-words">“{p.note}”</span>}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className="btn-primary btn-sm" disabled={busy === p.id} onClick={() => decide(p.id, 'approve')}>Verify</button>
                    <button type="button" className="btn-ghost btn-sm" disabled={busy === p.id} onClick={() => decide(p.id, 'decline')}>Decline</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="font-semibold mt-4">Verified ({data.verified.length})</h3>
          {data.verified.length === 0 ? <p className="text-sm text-earth-500">None yet.</p> : (
            <ul className="divide-y divide-earth-100 dark:divide-white/10">
              {data.verified.map((p) => (
                <li key={p.id} className="py-2 text-sm flex flex-wrap items-center justify-between gap-2">
                  <span><span className="font-medium">{p.name}</span> · {p.email} · verified {day(p.verifiedAt)}{p.verifiedBy ? ` by ${p.verifiedBy}` : ''}</span>
                  <button type="button" className="btn-ghost btn-sm text-red-500" disabled={busy === p.id} onClick={() => decide(p.id, 'remove')}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Card>
  )
}
