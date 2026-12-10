import { useCallback, useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { fmtDate } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// "Pay ahead" (#1273) on a school's Billing tab and an organization's Schools
// tab: pick how many future periods to pay now. Each period becomes its own
// invoice, paid on its own, never one bigger payment.
export default function PayAheadCard({ className = '', onCreated }) {
  const [info, setInfo] = useState(null)
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/invoices/pay-ahead`, { headers: auth() })
      if (res.ok) setInfo(await res.json())
    } catch {}
  }, [])
  useEffect(() => { load() }, [load])

  // Nothing to show when paying ahead doesn't apply (no price yet, a free
  // club, a school its organization pays for); only "too many waiting" is said.
  if (!info || (!info.available && !info.full)) return null
  const yearly = info.period === 'yearly'
  const unit = (n) => (yearly ? tr('{n} year(s)', { n }) : tr('{n} month(s)', { n }))
  const picked = info.available ? info.periods.slice(0, count) : []

  const create = async () => {
    setBusy(true); setError(''); setDone('')
    try {
      const res = await fetch(`${apiUrl}/invoices/pay-ahead`, {
        method: 'POST',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.error || tr('Could not make the invoices.')); return }
      setDone(tr('Done! {n} invoice(s) added below. Pay each one on its own.', { n: data.invoices.length }))
      setOpen(false); setCount(1)
      load()
      onCreated?.()
    } catch { setError(tr('Could not make the invoices.')) } finally { setBusy(false) }
  }

  return (
    <Card className={className} data-testid="pay-ahead">
      <h3 className="font-semibold text-sm flex items-center gap-2"><CalendarClock className="w-4 h-4 text-brand-600" />{' '}{tr('Pay ahead')}</h3>
      <p className="text-xs text-earth-500 mt-1">
        {yearly
          ? tr('Pay for future years now. Each year gets its own invoice, and each one is paid on its own.')
          : tr('Pay for future months now. Each month gets its own invoice, and each one is paid on its own.')}
      </p>
      {done && <p role="status" className="text-sm text-emerald-600 mt-2">{done}</p>}
      {!info.available && <p className="text-sm text-earth-500 mt-2">{tr('You already have the most pay-ahead invoices waiting. Pay or cancel one first.')}</p>}
      {info.available && !open && (
        <button type="button" onClick={() => { setOpen(true); setDone('') }} className="btn-secondary mt-3 text-sm" data-testid="pay-ahead-open">
          {tr('Choose how far ahead')}
        </button>
      )}
      {info.available && open && (
        <div className="mt-3 space-y-3">
          <label className="flex items-center gap-2 text-sm">
            {tr('Pay ahead for')}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-auto py-1" data-testid="pay-ahead-count">
              {Array.from({ length: info.max }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{unit(n)}</option>)}
            </select>
          </label>
          <ul className="space-y-1 text-sm" data-testid="pay-ahead-periods">
            {picked.map((p) => (
              <li key={p.start} className="flex justify-between gap-3 p-2 rounded-lg bg-earth-500/5">
                <span>{fmtDate(p.start)} – {fmtDate(p.end)}</span>
                <span className="text-earth-500">${Number(p.amount).toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-earth-500">
            {tr('This makes {n} separate invoice(s). Each is due when its period starts, and you can cancel an unpaid one before then.', { n: count })}
          </p>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={create} disabled={busy} className="btn-primary text-sm" data-testid="pay-ahead-create">
              {busy ? tr('Making invoices…') : tr('Make {n} invoice(s)', { n: count })}
            </button>
            <button type="button" onClick={() => { setOpen(false); setError('') }} className="btn-secondary text-sm">{tr('Cancel')}</button>
          </div>
        </div>
      )}
    </Card>
  )
}

// Under an invoice in the list: the period it covers, and Cancel for an
// unpaid pay-ahead invoice whose period hasn't started.
export function PayAheadLine({ invoice, canCancel = true, onChanged }) {
  const [busy, setBusy] = useState(false)
  if (!invoice.period_start) return null
  const cancel = async () => {
    if (!window.confirm(tr('Cancel invoice {number}? You can pay ahead again later.', { number: invoice.invoice_number }))) return
    setBusy(true)
    try {
      const res = await fetch(`${apiUrl}/invoices/${invoice.id}/cancel-ahead`, { method: 'POST', headers: auth() })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) window.alert(data.error || tr('Could not cancel the invoice.'))
      onChanged?.()
    } finally { setBusy(false) }
  }
  return (
    <p className="text-xs text-earth-500 mt-0.5" data-testid="pay-ahead-line">
      {tr('For {from} – {to}', { from: fmtDate(invoice.period_start), to: fmtDate(invoice.period_end) })}
      {invoice.cancellable && canCancel && (
        <>
          {' · '}
          <button type="button" onClick={cancel} disabled={busy} className="underline hover:text-red-600" data-testid="pay-ahead-cancel">{tr('Cancel this one')}</button>
        </>
      )}
    </p>
  )
}
