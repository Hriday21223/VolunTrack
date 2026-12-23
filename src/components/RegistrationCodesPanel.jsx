import { useCallback, useEffect, useState } from 'react'
import { Building2, Check, Copy, KeyRound, Mail, Plus, School } from 'lucide-react'
import Card from '@/components/Card.jsx'
import useEscapeKey from '@/hooks/useEscapeKey.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Admin Invites tab: one-time codes a school or organization types on its
// register page (#287). The full code exists only in the create response,
// so this is the one place it's ever shown. The list holds only codes that
// can still be used — a used, revoked or expired code drops off it.
export default function RegistrationCodesPanel() {
  const [codes, setCodes] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [form, setForm] = useState(null) // { kind, label, days } while the create dialog is open
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null) // { code, kind, label, expiresAt } — the one-time reveal
  useEscapeKey(() => setForm(null), Boolean(form))
  const [copied, setCopied] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(null)
  // Email the code straight to the school or organization (Dec 23, 2026).
  const [sendTo, setSendTo] = useState('')
  const [mail, setMail] = useState(null) // null | 'sending' | { sentTo } | { error }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/registration-codes/admin`, { headers: authHeaders() })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not load codes.')
      setCodes(data.codes || [])
      setErr('')
    } catch (e) {
      setErr(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const create = async () => {
    setBusy(true)
    setErr('')
    try {
      const res = await fetch(`${apiUrl}/registration-codes/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ kind: form.kind, label: form.label.trim(), expiresInDays: Number(form.days), trialDays: Number(form.trial) || null }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not create a code.')
      setForm(null)
      setCopied(false)
      setSendTo('')
      setMail(null)
      setCreated(data)
      load()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id) => {
    setConfirmRevoke(null)
    const res = await fetch(`${apiUrl}/registration-codes/admin/${id}/revoke`, { method: 'POST', headers: authHeaders() })
    if (res.ok) {
      setCodes((prev) => prev.filter((c) => c.id !== id))
    } else {
      const data = await res.json().catch(() => ({}))
      setErr(data.error || 'Could not revoke the code.')
    }
    load()
  }

  const emailIt = async (e) => {
    e.preventDefault()
    const to = sendTo.trim()
    if (!to) return
    setMail('sending')
    try {
      const res = await fetch(`${apiUrl}/registration-codes/admin/${encodeURIComponent(created.id)}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ code: created.code, email: to }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send the email.')
      setMail({ sentTo: to })
    } catch (err) {
      setMail({ error: err.message })
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.code)
      setCopied(true)
    } catch { /* clipboard blocked — the code is selectable on screen */ }
  }

  return (
    <Card padded={false} className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-brand-400" /> Registration codes</h2>
          <p className="text-sm text-earth-400 mt-0.5">
            A school or organization needs one of these (or an invite link) to register. Each works once, and leaves this list when it's used, revoked or expired.
          </p>
        </div>
        <button onClick={() => setForm({ kind: 'school', label: '', days: 14, trial: 0 })} className="btn-sm btn-primary">
          <Plus className="w-3.5 h-3.5 mr-1" /> New code
        </button>
      </div>

      {err && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg mb-3">{err}</div>}

      {loading ? (
        <p className="text-sm text-earth-400 py-4 text-center">Loading codes…</p>
      ) : codes.length === 0 ? (
        <p className="text-sm text-earth-400 py-4 text-center">No unused codes.</p>
      ) : (
        <ul className="divide-y divide-earth-200 dark:divide-earth-800">
          {codes.map((c) => (
            <li key={c.id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
              {c.kind === 'organization'
                ? <Building2 className="w-5 h-5 text-brand-600 shrink-0" />
                : <School className="w-5 h-5 text-brand-600 shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  <span className="font-mono text-earth-400">••••-••••-••••-{c.hint}</span>
                  {c.label && <span className="ml-2">{c.label}</span>}
                </p>
                <p className="text-xs text-earth-500">
                  {c.kind === 'organization' ? 'Organization' : 'School'}
                  {' · '}
                  {`Expires ${new Date(c.expiresAt).toLocaleDateString()}`}
                  {c.trialDays ? ` · ${c.trialDays}-day free trial` : ''}
                </p>
              </div>
              {confirmRevoke === c.id ? (
                <span className="flex gap-1">
                  <button onClick={() => revoke(c.id)} className="btn-sm bg-red-600 text-white hover:bg-red-700">Revoke</button>
                  <button onClick={() => setConfirmRevoke(null)} className="btn-sm btn-ghost">Keep</button>
                </span>
              ) : (
                <button onClick={() => setConfirmRevoke(c.id)} className="text-xs text-red-400 hover:text-red-300">Revoke</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setForm(null)}>
          <Card className="w-full max-w-sm" role="dialog" aria-modal="true" aria-labelledby="rc-new-title" onClick={(e) => e.stopPropagation()}>
            <h3 id="rc-new-title" className="font-semibold mb-2">New registration code</h3>
            <p className="text-sm text-earth-400 mb-4">Give it to the customer however you like — text, email, or on a call. It works once.</p>
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="rc-kind">For</label>
                <select id="rc-kind" className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  <option value="school">A school</option>
                  <option value="organization">An organization</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="rc-label">Note <span className="text-earth-400 font-normal">(optional)</span></label>
                <input id="rc-label" className="input" maxLength={120} placeholder="e.g. Lincoln High — Ms. Ortiz" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="rc-days">Expires after</label>
                <select id="rc-days" className="input" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })}>
                  <option value={3}>3 days</option>
                  <option value={7}>7 days</option>
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={90}>90 days</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="rc-trial">Free trial</label>
                <select id="rc-trial" className="input" value={form.trial} onChange={(e) => setForm({ ...form, trial: e.target.value })}>
                  <option value={0}>No free trial</option>
                  <option value={14}>14 days</option>
                  <option value={30}>1 month (30 days)</option>
                  <option value={60}>2 months (60 days)</option>
                  <option value={90}>3 months (90 days)</option>
                </select>
                <p className="text-xs text-earth-400 mt-1">With a free trial the account counts as paid until it ends, then turns unpaid on its own.</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setForm(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={create} className="btn-primary flex-1" disabled={busy}>{busy ? 'Creating…' : 'Create code'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {created && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="w-full max-w-sm" role="dialog" aria-modal="true" aria-labelledby="rc-reveal-title">
            <h3 id="rc-reveal-title" className="font-semibold mb-1">
              {created.kind === 'organization' ? 'Organization' : 'School'} registration code
            </h3>
            <p className="text-sm text-earth-400 mb-4">
              Copy it now — <strong>you won&apos;t be able to see it again</strong>. It expires {new Date(created.expiresAt).toLocaleDateString()}.
              {created.trialDays ? ` It comes with a ${created.trialDays}-day free trial.` : ''}
            </p>
            <div className="rounded-xl bg-earth-100 dark:bg-earth-900 px-4 py-3 text-center font-mono text-lg tracking-wider select-all break-all">
              {created.code}
            </div>
            <p className="text-xs text-earth-400 mt-2">
              They enter it at <span className="font-mono">/{created.kind === 'organization' ? 'organization' : 'school'}/register</span>.
            </p>
            <form onSubmit={emailIt} className="mt-4">
              <label htmlFor="rc-email" className="text-xs font-medium text-earth-600 dark:text-earth-300">Email it to them</label>
              <div className="flex gap-2 mt-1">
                <input id="rc-email" type="email" className="input flex-1 text-sm" placeholder={created.kind === 'organization' ? 'director@district.org' : 'adviser@school.edu'} value={sendTo} onChange={(e) => { setSendTo(e.target.value); if (mail && mail !== 'sending') setMail(null) }} required />
                <button type="submit" className="btn-secondary" disabled={mail === 'sending'} data-no-success>
                  <Mail className="w-4 h-4" aria-hidden="true" /> {mail === 'sending' ? 'Sending…' : 'Send'}
                </button>
              </div>
              {mail?.sentTo && <p className="text-xs text-emerald-700 dark:text-emerald-300 mt-1" role="status">Sent to {mail.sentTo}, with a link that fills the code in for them.</p>}
              {mail?.error && <p className="text-xs text-red-600 dark:text-red-300 mt-1" role="alert">{mail.error}</p>}
            </form>
            <div className="flex gap-2 mt-4">
              <button onClick={copy} className="btn-ghost flex-1">
                {copied ? <><Check className="w-4 h-4" /> Copied</> : <><Copy className="w-4 h-4" /> Copy</>}
              </button>
              <button onClick={() => setCreated(null)} className="btn-primary flex-1">Done</button>
            </div>
          </Card>
        </div>
      )}
    </Card>
  )
}
