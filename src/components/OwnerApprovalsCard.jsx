import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert, Check, X } from 'lucide-react'
import { fmtDateTime } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const STATUS = {
  pending: ['Waiting for the owner', 'text-amber-700 dark:text-amber-300'],
  running: ['Running', 'text-amber-700 dark:text-amber-300'],
  approved: ['Approved and done', 'text-emerald-700 dark:text-emerald-300'],
  declined: ['Declined', 'text-red-600 dark:text-red-300'],
  cancelled: ['Cancelled', 'text-earth-500'],
  expired: ['Expired', 'text-earth-500'],
}

// Top of the admin panel (#1166). The main admin sees co-admins' risky
// requests and approves (runs it now, as them) or declines each; a co-admin
// sees their own requests from the last two weeks and can cancel one still
// waiting. Hidden when there's nothing to show.
export default function OwnerApprovalsCard() {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [madeCode, setMadeCode] = useState(null) // a coupon code made by an approval, shown once

  const load = useCallback(() => {
    if (document.hidden) return
    fetch(`${apiUrl}/admin/approvals`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setData(d) }).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    window.addEventListener('voluntrack:approvals-changed', load)
    return () => { clearInterval(t); window.removeEventListener('voluntrack:approvals-changed', load) }
  }, [load])

  const approve = async (a) => {
    setBusy(a.id); setError(null)
    try {
      const { method, path, body } = a.request
      const res = await fetch(`${apiUrl}${path.replace(/^\/api/, '')}`, {
        method,
        headers: { ...auth(), 'Content-Type': 'application/json', 'x-approval-id': a.id },
        body: JSON.stringify(body || {}),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'It didn’t go through.')
      if (d.code) setMadeCode({ code: d.code, description: a.description })
      window.dispatchEvent(new Event('voluntrack:approved-action'))
    } catch (e) { setError(e.message) } finally { setBusy(null); load() }
  }

  const post = async (a, what) => {
    setBusy(a.id); setError(null)
    try {
      const res = await fetch(`${apiUrl}/admin/approvals/${encodeURIComponent(a.id)}/${what}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: '{}' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Something went wrong.')
      window.dispatchEvent(new Event('voluntrack:approvals-changed'))
    } catch (e) { setError(e.message) } finally { setBusy(null); load() }
  }

  const codeNote = madeCode && (
    <div className="mb-4 rounded-xl border border-emerald-400/40 bg-emerald-500/5 p-4 text-sm" role="status">
      <p className="font-semibold">Approved: {madeCode.description}</p>
      <p className="mt-1">The coupon code is <code className="font-mono font-semibold select-all">{madeCode.code}</code>. Copy it now and send it to them; it isn’t shown again.</p>
      <button type="button" onClick={() => setMadeCode(null)} className="btn-ghost btn-sm mt-2">I copied it</button>
    </div>
  )
  if (!data) return codeNote || null
  const shown = data.isMain ? data.approvals.filter((a) => a.status === 'pending') : data.approvals
  if (!shown.length) return codeNote || null
  return (
    <>
    {codeNote}
    <div className="mb-4 rounded-xl border border-red-400/40 bg-red-500/5 p-4" aria-live="polite">
      <h3 className="font-semibold text-sm flex items-center gap-1.5 mb-1">
        <ShieldAlert className="w-4 h-4 text-red-600" aria-hidden="true" />
        {data.isMain ? 'Co-admins are waiting for your OK' : 'Waiting for the owner’s OK'}
      </h3>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-3">
        {data.isMain
          ? 'These only happen once you approve them. Approving does it right away, as you.'
          : 'These happen once the main admin approves them. Which actions wait is listed in System → Site settings.'}
      </p>
      <ul className="space-y-2">
        {shown.map((a) => {
          const [label, color] = STATUS[a.status] || [a.status, '']
          return (
            <li key={a.id} className="rounded-lg bg-white/60 dark:bg-earth-900/40 border border-earth-200 dark:border-earth-700 p-3 text-sm">
              <p className="font-medium text-earth-900 dark:text-earth-100">{a.description}</p>
              <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
                {data.isMain ? `${a.requestedBy} asked` : 'You asked'} {fmtDateTime(a.createdAt)}
                {a.reason ? ` · “${a.reason}”` : ''}
                {!data.isMain && <> · <span className={`font-semibold ${color}`}>{label}</span>{a.decidedBy && a.status !== 'cancelled' ? ` by ${a.decidedBy}` : ''}</>}
              </p>
              {a.result && <p className="text-xs text-earth-600 dark:text-earth-300 mt-0.5">{a.result}</p>}
              {a.status === 'pending' && (
                <div className="flex gap-2 mt-2">
                  {data.isMain ? (
                    <>
                      <button type="button" onClick={() => approve(a)} disabled={!!busy} className="btn-primary btn-sm"><Check className="w-3.5 h-3.5 mr-1" aria-hidden="true" />{busy === a.id ? 'Working…' : 'Approve and do it'}</button>
                      <button type="button" onClick={() => post(a, 'decline')} disabled={!!busy} className="btn-ghost btn-sm"><X className="w-3.5 h-3.5 mr-1" aria-hidden="true" />Decline</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => post(a, 'cancel')} disabled={!!busy} className="btn-ghost btn-sm">Cancel my request</button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2" role="alert">{error}</p>}
    </div>
    </>
  )
}
