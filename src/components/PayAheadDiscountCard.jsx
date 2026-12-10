import { useEffect, useState } from 'react'
import { Gift } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Admin → Site settings (#1273): the main admin's surprise discount for
// paying ahead. Customers never see it offered; it only shows on the invoices
// paying ahead makes. Hidden from other admins (the routes answer 403).
export default function PayAheadDiscountCard() {
  const [saved, setSaved] = useState(null)
  const [percent, setPercent] = useState('')
  const [minPeriods, setMinPeriods] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  const take = (d) => { setSaved(d); setPercent(d.percent ? String(d.percent) : ''); setMinPeriods(String(d.minPeriods || 1)) }
  useEffect(() => {
    fetch(`${apiUrl}/invoices/admin/pay-ahead-discount`, { headers: auth() })
      .then(async (r) => { if (r.ok) take((await r.json()).discount) })
      .catch(() => {})
  }, [])
  if (!saved) return null

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null); setDone(false)
    try {
      const res = await fetch(`${apiUrl}/invoices/admin/pay-ahead-discount`, {
        method: 'PUT',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ percent: Number(percent || 0), minPeriods: Number(minPeriods || 1) }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not save it.')
      take(d.discount); setDone(true)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <Card data-testid="pay-ahead-discount">
      <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
        <Gift className="w-4 h-4 text-brand-600" /> Pay-ahead surprise discount
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
        When a school or organization pays ahead, each invoice it makes can come with a small thank-you discount.
        It isn’t advertised: they see the normal price while choosing, and the discount appears on the invoices
        (“Thank you for paying ahead — N% off”). Blank or 0 = no discount. Only you see this.
      </p>
      <form onSubmit={save} className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="block text-xs text-earth-500 mb-1">Discount (%)</span>
          <input type="number" min="0" max="50" step="0.5" value={percent} onChange={(e) => setPercent(e.target.value)} className="input w-28" placeholder="0" data-testid="pay-ahead-percent" />
        </label>
        <label className="text-sm">
          <span className="block text-xs text-earth-500 mb-1">Only when paying at least</span>
          <select value={minPeriods} onChange={(e) => setMinPeriods(e.target.value)} className="input w-auto" data-testid="pay-ahead-min">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} period{n === 1 ? '' : 's'} ahead</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy} className="btn-primary btn-sm" data-testid="pay-ahead-save">{busy ? 'Saving…' : 'Save'}</button>
      </form>
      {done && <p className="text-sm text-emerald-600 mt-2">Saved. {saved.percent ? `${saved.percent}% off each pay-ahead invoice${saved.minPeriods > 1 ? ` when paying ${saved.minPeriods}+ periods ahead` : ''}.` : 'No discount.'} Invoices already made keep theirs.</p>}
      {error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}
    </Card>
  )
}
