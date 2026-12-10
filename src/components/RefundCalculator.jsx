import { useState } from 'react'
import { Calculator } from 'lucide-react'
import { refundQuote } from '@/lib/refundCalc.js'
import { todayLocal } from '@/utils/date.js'

const money = (n) => `$${Number(n).toFixed(2)}`

// Admin-only (English) refund calculator under a paid invoice in Payment
// history (#1325). Nothing is saved or sent: it only does the math from the
// refund policy so the admin knows how much to send back.
export default function RefundCalculator({ invoice }) {
  const [open, setOpen] = useState(false)
  const paidDay = invoice.paid_at ? new Date(invoice.paid_at).toLocaleDateString('en-CA') : ''
  const [start, setStart] = useState(invoice.period_start || paidDay)
  const [cancelOn, setCancelOn] = useState(todayLocal())

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-sm btn-ghost" data-testid="refund-calc-open" title="Work out a refund under the refund policy">
        <Calculator className="w-3.5 h-3.5 mr-1" /> Refund
      </button>
    )
  }

  const q = refundQuote({
    paid: invoice.invoice_amount ?? invoice.amount,
    billingPeriod: invoice.billing_period,
    periodStart: start,
    periodEnd: invoice.period_end,
    cancelOn,
    charges: invoice.charges,
  })

  return (
    <div className="w-full mt-2 p-2.5 rounded-lg border border-earth-500/20 text-xs space-y-2" data-testid="refund-calc">
      <div className="flex items-center justify-between">
        <span className="font-medium flex items-center gap-1"><Calculator className="w-3.5 h-3.5" /> Refund calculator</span>
        <button type="button" onClick={() => setOpen(false)} className="text-earth-400 hover:text-earth-300">Close</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-earth-400">Period started</span>
          <input type="date" className="input mt-0.5 w-full" value={start} onChange={(e) => setStart(e.target.value)} disabled={Boolean(invoice.period_start)} />
        </label>
        <label className="block">
          <span className="text-earth-400">They asked to cancel</span>
          <input type="date" className="input mt-0.5 w-full" value={cancelOn} onChange={(e) => setCancelOn(e.target.value)} data-testid="refund-calc-cancel" />
        </label>
      </div>
      {!q.ok ? (
        <p className="text-amber-500">{q.reason}</p>
      ) : (
        <div className="space-y-1" data-testid="refund-calc-result">
          {q.fees > 0 && <p className="text-earth-400">Sign-up and other fees, not refundable (with their tax): {money(q.fees)} · counted: {money(q.base)}</p>}
          {q.notStarted ? (
            <p>This period hadn&apos;t started yet, so it all comes back.</p>
          ) : (
            <p>
              {money(q.base)} ÷ {q.months} month{q.months === 1 ? '' : 's'} = {money(q.perMonth)} a month × {q.unused} month{q.unused === 1 ? '' : 's'} not used
              <span className="text-earth-400"> ({q.used} used, counting the month they cancelled in)</span>
            </p>
          )}
          <p className="text-sm font-semibold">Refund: {money(q.refund)}</p>
          <p className="text-earth-400">Send it back the same way they paid, within 30 days.</p>
        </div>
      )}
    </div>
  )
}
