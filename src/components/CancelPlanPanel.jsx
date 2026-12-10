import { useEffect, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { todayLocal } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const money = (n) => `$${Number(n || 0).toFixed(2)}`
const day = (d) => (d ? new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '')

const STATUS = {
  pending: { label: 'Waiting for them to confirm', cls: 'text-amber-500' },
  confirmed: { label: 'Confirmed: send the refund', cls: 'text-red-400' },
  refunded: { label: 'Refund sent', cls: 'text-emerald-400' },
  withdrawn: { label: 'Withdrawn', cls: 'text-earth-400' },
}

// Payment history → Cancel plan & refund (#1331). Admin panel: English only.
// The customer's contact is emailed to confirm; confirming locks the account
// and emails them their paid invoices and the refund statement as PDFs.
export default function CancelPlanPanel({ entityType, entityId, refunds = [], onChange }) {
  const [open, setOpen] = useState(false)
  const [cancelOn, setCancelOn] = useState(todayLocal())
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let live = true
    setError('')
    fetch(`${apiUrl}/invoices/admin/${entityType}/${entityId}/refund-plan?cancelOn=${encodeURIComponent(cancelOn)}`, { headers: auth() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not work out the refund.'); return d })
      .then((d) => { if (live) setPlan(d) })
      .catch((e) => { if (live) { setPlan(null); setError(e.message) } })
    return () => { live = false }
  }, [open, cancelOn, entityType, entityId])

  const post = async (path, body) => {
    setBusy(true)
    setError('')
    try {
      const r = await fetch(`${apiUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(body || {}) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Something went wrong.')
      return d
    } catch (e) { setError(e.message); return null } finally { setBusy(false) }
  }

  const start = async () => {
    if (!plan) return
    if (!window.confirm(`Email ${plan.contactEmail} to confirm cancelling their plan${plan.total > 0 ? ` with a refund of ${money(plan.total)}` : ''}? Nothing changes until they confirm.`)) return
    const d = await post(`/invoices/admin/${entityType}/${entityId}/cancel`, { cancelOn })
    if (d) { setOpen(false); onChange?.(`${d.refundNumber}: emailed ${d.sentTo} to confirm`) }
  }

  const markSent = async (r) => {
    const d = await post(`/invoices/admin/refunds/${r.id}/sent`, { note })
    if (d) { setNote(''); onChange?.(`${r.refund_number} marked sent`) }
  }

  const withdraw = async (r) => {
    if (!window.confirm(`Withdraw ${r.refund_number}? Their confirm link stops working.`)) return
    const d = await post(`/invoices/admin/refunds/${r.id}/withdraw`)
    if (d) onChange?.(`${r.refund_number} withdrawn`)
  }

  const waiting = refunds.some((r) => r.status === 'pending')

  return (
    <div className="mb-4 p-2.5 rounded-lg border border-earth-500/20 text-sm" data-testid="cancel-plan">
      {refunds.filter((r) => r.status !== 'withdrawn').map((r) => {
        const s = STATUS[r.status]
        return (
          <div key={r.id} className="mb-2 pb-2 border-b border-earth-500/10" data-testid="refund-row">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{r.refund_number} · {money(r.amount)}</span>
              <span className={`text-xs ${s.cls}`}>{s.label}</span>
            </div>
            <p className="text-xs text-earth-400">
              Asked to cancel {day(`${r.cancel_on}T12:00:00`)} · emailed {day(r.created_at)}
              {r.status === 'pending' && ` · link works until ${day(r.expires_at)}`}
              {r.confirmed_at && ` · confirmed ${day(r.confirmed_at)}`}
              {r.refunded_at && ` · sent ${day(r.refunded_at)}`}{r.refund_note && ` · ${r.refund_note}`}
            </p>
            {r.status === 'confirmed' && (
              <div className="flex gap-1 mt-1.5">
                <input className="input flex-1 text-xs" placeholder="Note (e.g. bank transfer ref)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                <button type="button" disabled={busy} onClick={() => markSent(r)} className="btn-sm btn-primary" data-testid="refund-sent">Refund sent</button>
              </div>
            )}
            {r.status === 'pending' && (
              <button type="button" disabled={busy} onClick={() => withdraw(r)} className="btn-sm btn-ghost text-xs mt-1">
                <Undo2 className="w-3.5 h-3.5 mr-1" /> Withdraw
              </button>
            )}
          </div>
        )
      })}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-sm btn-ghost text-red-400" data-testid="cancel-plan-open">
          {waiting ? 'Start again (replaces the waiting one)' : 'Cancel plan & refund'}
        </button>
      ) : (
        <div className="space-y-2" data-testid="cancel-plan-form">
          <label className="block text-xs">
            <span className="text-earth-400">They asked to cancel on</span>
            <input type="date" className="input mt-0.5 w-full" value={cancelOn} onChange={(e) => setCancelOn(e.target.value)} />
          </label>
          {plan && (
            <div className="text-xs space-y-0.5" data-testid="cancel-plan-preview">
              {plan.lineTexts.length ? plan.lineTexts.map((t) => <p key={t}>{t}</p>) : <p className="text-earth-400">Nothing is due back (the sign-up fee and used periods aren’t refunded).</p>}
              <p className="text-sm font-semibold pt-1">Refund: {money(plan.total)}</p>
              <p className="text-earth-400">
                We email {plan.contactEmail || 'nobody (no contact email)'} a link to confirm. When they confirm, their account locks, unpaid invoices are voided, and they get every paid invoice and the refund statement as PDFs, with “please wait 24–48 hours for your refund”.
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" disabled={busy || !plan?.contactEmail} onClick={start} className="btn-sm btn-primary" data-testid="cancel-plan-send">Email them to confirm</button>
            <button type="button" onClick={() => setOpen(false)} className="btn-sm btn-ghost">Close</button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
    </div>
  )
}
