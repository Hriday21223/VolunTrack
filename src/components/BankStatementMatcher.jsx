import { useRef, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { ownerOkNeeded } from '@/lib/ownerApproval.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const money = (n) => `$${Number(n).toFixed(2)}`

const STRENGTH = {
  strong: { label: 'Strong match', cls: 'bg-emerald-500/15 text-emerald-400' },
  'check-amount': { label: 'Check the amount', cls: 'bg-amber-500/15 text-amber-500' },
  'amount-only': { label: 'Amount only', cls: 'bg-earth-500/15 text-earth-400' },
}

// Admin → Schools / Organizations (#1327): upload the bank's CSV export and
// see which open invoices its money-in lines pay. Nothing happens until the
// admin presses a button on a match. Admin panel: English only.
export default function BankStatementMatcher({ onPaid }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [fileName, setFileName] = useState('')
  const [done, setDone] = useState({}) // invoiceId → message
  const [acting, setActing] = useState(null)
  const fileRef = useRef(null)
  // Reload the lists only when the dialog closes: reloading them now would
  // swap the tab for its loading state and lose this dialog.
  const paidAny = useRef(false)
  const close = () => {
    setOpen(false)
    if (paidAny.current) { paidAny.current = false; onPaid?.() }
  }

  const reset = () => { setResult(null); setError(''); setDone({}); setFileName('') }

  const readFile = async (file) => {
    if (!file) return
    setFileName(file.name)
    setError('')
    setResult(null)
    setDone({})
    if (file.size > 500_000) { setError('That file is too big. Export a shorter date range.'); return }
    setBusy(true)
    try {
      const csv = await file.text()
      const res = await fetch(`${apiUrl}/invoices/admin/match-statement`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ csv }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not read the statement.')
      setResult(data)
    } catch (e) { setError(e.message) } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const markPaid = async (m) => {
    setActing(m.invoiceId)
    try {
      const res = m.claimed
        ? await fetch(`${apiUrl}/invoices/admin/${m.invoiceId}/confirm-claim`, { method: 'POST', headers: auth() })
        : await fetch(`${apiUrl}/invoices/admin/${m.invoiceId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...auth() },
          body: JSON.stringify({ status: 'paid' }),
        })
      const waiting = await ownerOkNeeded(res)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not update the invoice.')
      setDone((d) => ({ ...d, [m.invoiceId]: waiting || (m.claimed ? `Paid: ${(data.paid || [m.invoiceNumber]).join(', ')}. They’ve been emailed.` : 'Marked paid.') }))
      paidAny.current = true
    } catch (e) {
      setDone((d) => ({ ...d, [m.invoiceId]: `⚠ ${e.message}` }))
    } finally { setActing(null) }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-sm btn-ghost" data-testid="statement-open" title="Upload your bank's CSV and match its payments to open invoices">
        <FileSpreadsheet className="w-3.5 h-3.5 mr-1" /> Match bank statement
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={close}>
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-semibold flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-earth-400" /> Match a bank statement</h3>
              <button type="button" onClick={close} className="text-earth-400 hover:text-earth-300" aria-label="Close"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-earth-400 mb-3">
              Download your bank&apos;s transactions as a CSV file and pick it here. Each payment that came in is matched to an open invoice by the confirmation number the customer sent, the invoice number or account ID written on the transfer, and the amount. Nothing is marked paid until you press the button. The file isn&apos;t saved.
            </p>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => readFile(e.target.files?.[0])} data-testid="statement-file" />
            <div className="flex items-center gap-2 mb-3">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} className="btn-primary btn-sm">
                <Upload className="w-3.5 h-3.5 mr-1" /> {busy ? 'Reading…' : result ? 'Pick another file' : 'Pick a CSV file'}
              </button>
              {fileName && <span className="text-xs text-earth-400 truncate">{fileName}</span>}
              {result && <button type="button" onClick={reset} className="btn-sm btn-ghost ml-auto">Clear</button>}
            </div>
            {error && <p className="text-sm text-red-400 mb-3">{error}</p>}
            {result && (
              <div data-testid="statement-result">
                <p className="text-sm mb-3">
                  {result.lines} payment{result.lines === 1 ? '' : 's'} in · <strong>{result.matches.length}</strong> matched to {result.openInvoices} open invoice{result.openInvoices === 1 ? '' : 's'}
                  {result.unmatchedCount > 0 && ` · ${result.unmatchedCount} not matched`}
                </p>
                <div className="space-y-2">
                  {result.matches.map((m) => {
                    const s = STRENGTH[m.strength]
                    const note = done[m.invoiceId]
                    return (
                      <div key={`${m.line.line}-${m.invoiceId}`} className="p-2.5 rounded-lg bg-earth-500/5 text-sm" data-testid="statement-match">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">{m.entityName || 'Unknown'} · {m.invoiceNumber} <span className="text-earth-400 font-normal">({money(m.invoiceAmount)})</span></p>
                            <p className="text-xs text-earth-400 mt-0.5 break-words">Line {m.line.line}{m.line.date && ` · ${m.line.date}`} · <strong>{money(m.line.amount)}</strong>{m.line.text && ` · ${m.line.text}`}</p>
                            <p className="text-xs mt-1">
                              <span className={`px-1.5 py-0.5 rounded-full ${s.cls}`}>{s.label}</span>
                              <span className="text-earth-400"> by {m.reasons.join(', ')}</span>
                              {m.claimed && m.claimRef && <span className="text-earth-400"> · they sent <span className="font-mono">{m.claimRef}</span></span>}
                            </p>
                          </div>
                          {note ? (
                            <span className={`text-xs shrink-0 max-w-[12rem] text-right ${note.startsWith('⚠') ? 'text-red-400' : 'text-emerald-400'}`} data-testid="statement-done">{note}</span>
                          ) : (
                            <button type="button" onClick={() => markPaid(m)} disabled={acting === m.invoiceId} className="btn-sm btn-primary shrink-0" data-testid="statement-paid">
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> {m.claimed ? 'Yes, it’s paid' : 'Mark paid'}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
                {result.unmatchedCount > 0 && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer text-earth-400">Payments not matched ({result.unmatchedCount})</summary>
                    <ul className="mt-2 space-y-1 text-xs text-earth-400">
                      {result.unmatched.map((l) => (
                        <li key={l.line}>Line {l.line}{l.date && ` · ${l.date}`} · {money(l.amount)}{l.text && ` · ${l.text}`}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
