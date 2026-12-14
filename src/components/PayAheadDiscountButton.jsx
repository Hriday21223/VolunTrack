import { useEffect, useState } from 'react'
import { Gift, X } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// "Pay-ahead discount" button on the admin Schools and Organizations tabs
// (#1273): the main admin's surprise discount for paying ahead. One setting
// for every customer, whichever tab it's changed from. Customers never see it
// offered; it only shows on the invoices paying ahead makes. Hidden from other
// admins (the routes answer 403).
export default function PayAheadDiscountButton({ className = '' }) {
  const [saved, setSaved] = useState(null)
  const [open, setOpen] = useState(false)
  const [percent, setPercent] = useState('')
  const [minPeriods, setMinPeriods] = useState('1')
  const [appliesTo, setAppliesTo] = useState('each')
  const [once, setOnce] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  const take = (d) => {
    setSaved(d); setPercent(d.percent ? String(d.percent) : ''); setMinPeriods(String(d.minPeriods || 1))
    setAppliesTo(d.appliesTo || 'each'); setOnce(Boolean(d.oncePerCustomer))
  }
  useEffect(() => {
    fetch(`${apiUrl}/invoices/admin/pay-ahead-discount`, { headers: auth() })
      .then(async (r) => { if (r.ok) take((await r.json()).discount) })
      .catch(() => {})
  }, [])
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!saved) return null

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null); setDone(false)
    try {
      const res = await fetch(`${apiUrl}/invoices/admin/pay-ahead-discount`, {
        method: 'PUT',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ percent: Number(percent || 0), minPeriods: Number(minPeriods || 1), appliesTo, oncePerCustomer: once }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not save it.')
      take(d.discount); setDone(true)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const label = saved.percent ? `Pay-ahead discount: ${saved.percent}%${saved.appliesTo === 'last' ? ' (last invoice)' : ''}${saved.oncePerCustomer ? ', once' : ''}` : 'Pay-ahead discount: off'

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setDone(false); setError(null) }} className={`btn-sm btn-ghost ${className}`} data-testid="pay-ahead-discount-open">
        <Gift className="w-3.5 h-3.5 mr-1" /> {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(false)}>
          <Card className="w-full max-w-lg" role="dialog" aria-modal="true" aria-label="Pay-ahead surprise discount" onClick={(e) => e.stopPropagation()} data-testid="pay-ahead-discount">
            <div className="flex items-start justify-between gap-3 mb-1">
              <h3 className="font-display font-semibold text-base flex items-center gap-2">
                <Gift className="w-4 h-4 text-brand-600" /> Pay-ahead surprise discount
              </h3>
              <button type="button" onClick={() => setOpen(false)} className="p-1 text-earth-400 hover:text-earth-300" aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              One setting for every school and organization. When one pays ahead, the invoices it makes can come with a small thank-you discount:
              on every invoice of the order, or only on the last one, so the months before it are paid in full first.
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
              <label className="text-sm">
                <span className="block text-xs text-earth-500 mb-1">Discount on</span>
                <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value)} className="input w-auto" data-testid="pay-ahead-applies">
                  <option value="each">Every invoice in the order</option>
                  <option value="last">Only the last invoice (the rest at full price)</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm basis-full">
                <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} data-testid="pay-ahead-once" />
                One time only: each school or organization gets it on one order, ever
              </label>
              <button type="submit" disabled={busy} className="btn-primary btn-sm" data-testid="pay-ahead-save">{busy ? 'Saving…' : 'Save'}</button>
            </form>
            <p className="text-xs text-earth-500 mt-3">If a customer cancels one invoice from a discounted order, the order’s other unpaid invoices go back to the full price.</p>
            {done && <p className="text-sm text-emerald-600 mt-2">Saved. {saved.percent ? `${saved.percent}% off ${saved.appliesTo === 'last' ? 'the last invoice' : 'each invoice'} of a pay-ahead order${saved.minPeriods > 1 ? ` of ${saved.minPeriods}+ periods` : ''}${saved.oncePerCustomer ? ', once per customer' : ''}.` : 'No discount.'} Invoices already made keep theirs.</p>}
            {error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}
          </Card>
        </div>
      )}
    </>
  )
}
