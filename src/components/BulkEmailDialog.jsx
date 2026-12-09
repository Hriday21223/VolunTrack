import { useEffect, useState } from 'react'
import { Mail, X, Eye, Send } from 'lucide-react'
import EmailPreview from '@/components/EmailPreview.jsx'
import { reloadCrm } from '@/lib/adminCrm.js'

// Bulk email to the schools and organizations ticked on their cards (#1272).
// Each one gets its own email (never a shared thread); the admin must look at
// the preview before Send works. {name} becomes each customer's name.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
async function post(body) {
  const res = await fetch(`${apiUrl}/admin/customers/bulk-email`, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
  const x = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(x.error || 'Something went wrong.')
  return x
}

/** "3 picked · Email them · Clear" bar shown while any card is ticked. */
export function BulkEmailBar({ picked, onOpen, onClear }) {
  if (!picked.length) return null
  return (
    <div className="sticky top-2 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-brand-500/50 bg-brand-500/10 backdrop-blur px-4 py-2 text-sm" data-testid="bulk-bar">
      <span className="font-semibold">{picked.length} picked</span>
      <button type="button" className="btn-primary btn-sm" onClick={onOpen} data-testid="bulk-open"><Mail className="w-4 h-4 inline mr-1" aria-hidden="true" />Email them</button>
      <button type="button" className="btn-ghost btn-sm" onClick={onClear}>Clear</button>
    </div>
  )
}

export default function BulkEmailDialog({ picked, onClose }) {
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [check, setCheck] = useState(null) // dry run answer for this text
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [done, setDone] = useState(null)
  useEffect(() => { setCheck(null) }, [subject, message])
  const targets = picked.map((p) => `${p.kind}:${p.id}`)

  const look = async () => {
    setBusy(true); setMsg(null)
    try {
      const x = await post({ targets, subject, message, dryRun: true })
      setCheck(x)
      if (x.email) setPreview(x.email)
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }
  const send = async () => {
    if (!window.confirm(`Send “${subject}” to ${check.recipients.length} ${check.recipients.length === 1 ? 'customer' : 'customers'}, one email each?`)) return
    setBusy(true); setMsg(null)
    try {
      const x = await post({ targets, subject, message })
      setDone(x)
      setTimeout(reloadCrm, 3000)
    } catch (e) { setMsg(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Email chosen customers" onClick={(e) => { if (e.target === e.currentTarget) onClose(Boolean(done)) }}>
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-earth-900 border border-earth-200 dark:border-earth-700 p-5 space-y-4 my-8" data-testid="bulk-dialog">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Email {picked.length} {picked.length === 1 ? 'customer' : 'customers'}</h2>
            <p className="text-xs text-earth-500">Each one gets their own email at their contact address. Nobody sees who else got it.</p>
          </div>
          <button type="button" onClick={() => onClose(Boolean(done))} aria-label="Close" className="p-1 text-earth-400 hover:text-earth-200"><X className="w-5 h-5" /></button>
        </div>
        {done ? (
          <div className="space-y-2 text-sm" data-testid="bulk-done">
            <p className="font-semibold text-emerald-500">Sending {done.total} {done.total === 1 ? 'email' : 'emails'} now.</p>
            {done.skipped?.length > 0 && <p className="text-earth-500">Skipped: {done.skipped.map((s) => `${s.name} (${s.reason.toLowerCase()})`).join(', ')}.</p>}
            <p className="text-earth-500">A note is added to each one’s notes, so you can see it there.</p>
            <button type="button" className="btn-primary btn-sm" onClick={() => onClose(true)} data-testid="bulk-finish">Done</button>
          </div>
        ) : (
          <>
            <p className="text-xs text-earth-500">To: {picked.map((p) => p.name).join(', ')}</p>
            <label className="block text-sm">Subject
              <input className="input w-full" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. New in VolunTrack this month" data-testid="bulk-subject" />
            </label>
            <label className="block text-sm">Message
              <textarea className="input w-full" rows={8} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write it once. {name} becomes each school or organization’s name." data-testid="bulk-message" />
            </label>
            <p className="text-xs text-earth-500">Each email starts “Hi &lt;their name&gt;,” and ends with the usual VolunTrack sign-off.</p>
            {check && (
              <div className="text-xs rounded-lg border border-earth-200 dark:border-earth-700 p-2 space-y-1" data-testid="bulk-check">
                <p><strong>{check.recipients.length}</strong> will get it.</p>
                {check.skipped.length > 0 && <p className="text-amber-500">Left out: {check.skipped.map((s) => `${s.name} (${s.reason.toLowerCase()})`).join(', ')}</p>}
              </div>
            )}
            {msg && <p role="alert" className="text-sm text-red-500">{msg}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary btn-sm" disabled={busy || !subject.trim() || !message.trim()} onClick={look} data-testid="bulk-preview"><Eye className="w-4 h-4 inline mr-1" aria-hidden="true" />Preview</button>
              <button type="button" className="btn-primary btn-sm" disabled={busy || !check || !check.recipients.length} onClick={send} title={check ? '' : 'Look at the preview first'} data-testid="bulk-send"><Send className="w-4 h-4 inline mr-1" aria-hidden="true" />Send</button>
              {!check && <span className="text-xs text-earth-500">Preview first, then Send.</span>}
            </div>
          </>
        )}
      </div>
      {preview && <EmailPreview email={preview} onClose={() => setPreview(null)} />}
    </div>
  )
}
