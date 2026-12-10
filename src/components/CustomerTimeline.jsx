import { useEffect, useState } from 'react'
import { History, FileText, Wallet, MessageSquareText, Mail, Undo2, ListChecks, Settings2, Ticket, BadgeCheck } from 'lucide-react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

const TYPES = {
  invoice: { label: 'Invoices', icon: FileText, cls: 'text-sky-400' },
  payment: { label: 'Payments', icon: Wallet, cls: 'text-emerald-400' },
  claim: { label: 'Says paid', icon: BadgeCheck, cls: 'text-amber-400' },
  refund: { label: 'Refunds', icon: Undo2, cls: 'text-red-400' },
  email: { label: 'Emails', icon: Mail, cls: 'text-violet-400' },
  note: { label: 'Notes', icon: MessageSquareText, cls: 'text-brand-400' },
  task: { label: 'Follow-ups', icon: ListChecks, cls: 'text-earth-300' },
  change: { label: 'Changes', icon: Settings2, cls: 'text-orange-400' },
  coupon: { label: 'Coupons', icon: Ticket, cls: 'text-pink-400' },
}

// One timeline per customer (#1337), in the Notes dialog. Admin-only, English.
// `version` changes when the dialog saves something, so a new note shows up.
export default function CustomerTimeline({ kind, id, version = 0 }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [only, setOnly] = useState(null)

  useEffect(() => {
    if (!open) return undefined
    let live = true
    fetch(`${apiUrl}/admin/customers/${kind}/${encodeURIComponent(id)}/timeline`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load the timeline.'); return d })
      .then((d) => { if (live) { setItems(d.items); setError('') } })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [open, kind, id, version])

  const counts = (items || []).reduce((m, x) => ({ ...m, [x.type]: (m[x.type] || 0) + 1 }), {})
  const shown = (items || []).filter((x) => !only || x.type === only)

  return (
    <section data-testid="crm-timeline">
      <button type="button" onClick={() => setOpen((v) => !v)} className="font-semibold text-sm flex items-center gap-1.5 hover:underline" data-testid="crm-timeline-toggle" aria-expanded={open}>
        <History className="w-4 h-4" aria-hidden="true" /> {open ? 'Hide timeline' : 'Show timeline'}
      </button>
      {open && (
        <div className="mt-2">
          {error && <p className="text-xs text-red-500">{error}</p>}
          {!items && !error && <p className="text-xs text-earth-500">Loading…</p>}
          {items && (
            <>
              <div className="flex flex-wrap gap-1 mb-2">
                <button type="button" onClick={() => setOnly(null)} className={`text-xs px-2 py-0.5 rounded-full ${!only ? 'bg-brand-500/20 text-brand-300' : 'bg-earth-500/10 text-earth-400'}`}>All ({items.length})</button>
                {Object.entries(TYPES).filter(([t]) => counts[t]).map(([t, v]) => (
                  <button key={t} type="button" onClick={() => setOnly(only === t ? null : t)} className={`text-xs px-2 py-0.5 rounded-full ${only === t ? 'bg-brand-500/20 text-brand-300' : 'bg-earth-500/10 text-earth-400'}`}>{v.label} ({counts[t]})</button>
                ))}
              </div>
              {shown.length === 0 ? <p className="text-xs text-earth-500">Nothing yet.</p> : (
                <div className="max-h-96 overflow-y-auto pl-3 pr-1 pt-1"><ol className="relative border-l border-earth-200 dark:border-earth-700 space-y-2" data-testid="crm-timeline-items">
                  {shown.map((x, i) => {
                    const t = TYPES[x.type] || TYPES.change
                    const Icon = t.icon
                    return (
                      <li key={`${x.at}-${i}`} className="ml-4 text-sm">
                        <span className={`absolute -left-2 mt-0.5 w-4 h-4 rounded-full bg-white dark:bg-earth-900 flex items-center justify-center ${t.cls}`}><Icon className="w-3 h-3" aria-hidden="true" /></span>
                        <p><span className="font-medium">{x.title}</span>{x.by && <span className="text-xs text-earth-500"> · {x.by}</span>}</p>
                        <p className="text-xs text-earth-500">{new Date(x.at).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
                        {x.detail && <p className="text-xs text-earth-400 whitespace-pre-wrap break-words">{x.detail}</p>}
                      </li>
                    )
                  })}
                </ol></div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
