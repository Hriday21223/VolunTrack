import { useState } from 'react'
import { CheckCircle2, Clock } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'

// "I've paid" on an invoice (#1312, server/invoiceClaims.js): the customer
// sends the bank confirmation / reference number, and the invoice waits for
// our team to match the payment and mark it paid.

const apiUrl = import.meta.env.VITE_API_URL || '/api'

async function sendClaim(invoiceIds, reference, paidOn, paidTime) {
  const res = await fetch(`${apiUrl}/invoices/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
    body: JSON.stringify({ invoiceIds, reference, paidOn, paidTime }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Could not send your confirmation number.'))
  return data
}

const claimState = (inv) => (!inv?.claimed_at || inv.status !== 'sent' ? null : inv.claim_rejected_at ? 'rejected' : 'waiting')
const money = (n) => `$${Number(n).toFixed(2)}`

function ReferenceForm({ invoiceIds, onSent, onCancel, label }) {
  const [reference, setReference] = useState('')
  // When they paid (#1320): the day (today to start with) and the time.
  const [paidOn, setPaidOn] = useState(() => todayLocal())
  const [paidTime, setPaidTime] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = reference.trim() && paidOn && paidTime
  async function submit(e) {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true); setError('')
    try { await sendClaim(invoiceIds, reference.trim(), paidOn, paidTime); onSent?.() } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const id = `claim-ref-${invoiceIds.join('-')}`
  return (
    <form onSubmit={submit} className="mt-2 space-y-2" data-testid="claim-form">
      <label htmlFor={id} className="block text-xs text-earth-500">{label || tr('Bank confirmation or reference number')}</label>
      <input id={id} className="input w-full py-1.5 text-sm" value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} autoFocus />
      <div className="flex flex-wrap gap-2">
        <label className="flex-1 min-w-[9rem] text-xs text-earth-500">
          {tr('Day you paid')}
          <input type="date" className="input w-full py-1.5 text-sm mt-1" value={paidOn} max={todayLocal()} onChange={(e) => setPaidOn(e.target.value)} required data-testid="claim-paid-on" />
        </label>
        <label className="flex-1 min-w-[7rem] text-xs text-earth-500">
          {tr('Time you paid')}
          <input type="time" className="input w-full py-1.5 text-sm mt-1" value={paidTime} onChange={(e) => setPaidTime(e.target.value)} required data-testid="claim-paid-time" />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={!ready || busy}>{tr('Send')}</button>
        {onCancel && <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>{tr('Cancel')}</button>}
      </div>
      {error && <p className="text-xs text-red-500" role="alert">{error}</p>}
    </form>
  )
}

/** Under one invoice: "I've paid", or where its confirmation number stands. */
export function PaidClaimLine({ invoice, canClaim = true, onChanged }) {
  const [open, setOpen] = useState(false)
  const state = claimState(invoice)
  if (invoice.status !== 'sent') return null
  if (state === 'waiting') {
    return (
      <p className="text-xs text-brand-600 dark:text-brand-400 mt-1 flex items-start gap-1" data-testid="claim-waiting">
        <CheckCircle2 className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
        <span>{invoice.payment_pending_at ? tr('Your payment ({ref}) shows as pending at the bank. Your account keeps working while it clears, and we’ll mark this invoice paid once it does.', { ref: invoice.claim_ref }) : tr('We have your confirmation number ({ref}). We’ll check the payment and mark this invoice paid.', { ref: invoice.claim_ref })}</span>
      </p>
    )
  }
  // Pay ahead's time limit (#1320): the server sends when it runs out.
  const deadline = invoice.claim_deadline ? new Date(invoice.claim_deadline).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : null
  return (
    <div className="mt-1">
      {deadline && (
        <p className="text-xs text-amber-600 dark:text-amber-400 flex items-start gap-1" data-testid="claim-deadline">
          <Clock className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden="true" />
          <span>{tr('Send the confirmation number by {date}. If we don’t have it by then, this invoice is cancelled. Your account is paused only if your current period isn’t paid.', { date: deadline })}</span>
        </p>
      )}
      {state === 'rejected' && (
        <p className="text-xs text-red-500" data-testid="claim-rejected">
          {tr('We couldn’t match your payment with the number {ref}.', { ref: invoice.claim_ref })}{invoice.claim_reject_note ? ` ${invoice.claim_reject_note}` : ''} {tr('Check the number and send it again.')}
        </p>
      )}
      {canClaim && !open && (
        <button type="button" className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline mt-0.5" onClick={() => setOpen(true)} data-testid="claim-open">
          {state === 'rejected' ? tr('Send the number again') : tr('I’ve paid this')}
        </button>
      )}
      {canClaim && open && <ReferenceForm invoiceIds={[invoice.id]} onCancel={() => setOpen(false)} onSent={() => { setOpen(false); onChanged?.() }} />}
    </div>
  )
}

/**
 * Paying several open invoices with one payment — shown only when our team
 * allowed it for this account (payTogether from /invoices/mine).
 */
export function PayTogetherCard({ invoices, allowed, canClaim = true, onChanged, className = '' }) {
  const open = (invoices || []).filter((inv) => inv.status === 'sent' && claimState(inv) !== 'waiting')
  const [picked, setPicked] = useState([])
  const [show, setShow] = useState(false)
  if (!allowed || !canClaim || open.length < 2) return null
  const chosen = open.filter((inv) => picked.includes(inv.id))
  const total = chosen.reduce((n, inv) => n + Number(inv.amount), 0)
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  return (
    <Card className={className} data-testid="pay-together">
      <h3 className="font-semibold text-sm">{tr('Paid several invoices in one payment?')}</h3>
      {!show ? (
        <>
          <p className="text-sm text-earth-500 mt-1">{tr('Tick the invoices your payment covered and send its confirmation number once.')}</p>
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => { setShow(true); setPicked(open.map((inv) => inv.id)) }}>{tr('Pick invoices')}</button>
        </>
      ) : (
        <>
          <ul className="mt-2 space-y-1">
            {open.map((inv) => (
              <li key={inv.id}>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input type="checkbox" checked={picked.includes(inv.id)} onChange={() => toggle(inv.id)} />
                  <span className="flex-1">{inv.invoice_number}</span>
                  <span className="text-earth-500">{money(inv.amount)}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="text-sm font-medium mt-2">{tr('Total: {amount}', { amount: money(total) })}</p>
          {chosen.length > 0 && (
            <ReferenceForm
              invoiceIds={chosen.map((inv) => inv.id)}
              label={tr('Confirmation number for this one payment')}
              onCancel={() => setShow(false)}
              onSent={() => { setShow(false); setPicked([]); onChanged?.() }}
            />
          )}
        </>
      )}
    </Card>
  )
}
