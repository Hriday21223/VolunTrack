import { useCallback, useEffect, useState } from 'react'
import { Eye, Trash2, UserPlus } from 'lucide-react'
import Card from '@/components/Card.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import { tr } from '@/lib/i18n.js'
import { userLimitedKind } from '@/lib/limitedAccess.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Read-only and limited logins (#1801, #1833). The server refuses anything a
// limited login may not do (server/limitedAccess.js); these only explain it.

/** What a school helper can do: full, read-only (counselor / teacher) or billing. */
export function HelperAccessSelect({ value, onChange, compact = false }) {
  const select = (
    <select className={compact ? 'input input-sm text-xs py-1 w-auto mr-2' : 'input'} value={value || 'full'} onChange={(e) => onChange(e.target.value)} aria-label={tr('What they can do')} data-testid="helper-access">
      <option value="full">{tr('Full helper')}</option>
      <option value="read_only">{tr('Read-only (counselor or teacher)')}</option>
      <option value="billing">{tr('Billing only')}</option>
    </select>
  )
  if (compact) return select
  return (
    <label className="block text-sm text-earth-500">
      {tr('What they can do')}
      <div className="mt-1">{select}</div>
      <span className="block text-xs mt-1">
        {value === 'read_only'
          ? tr('Sees students’ hours, reports and documents (only their students, if you limit them), but can’t approve, edit, delete, message or change settings.')
          : value === 'billing'
            ? tr('Sees and pays invoices and your plan. No student information.')
            : tr('Reviews hours and documents, manages students and sends announcements.')}
      </span>
    </label>
  )
}

const NOTICE = {
  counselor: () => tr('Your login is read-only: you can view students’ hours, reports and documents, but not approve, edit, delete, message or change settings.'),
  school_billing: () => tr('Your login is for billing only: invoices and your school’s plan.'),
  district_viewer: () => tr('Your login can view district reports only: totals, each school’s numbers and exports. No student contact details, and no changes.'),
  org_billing: () => tr('Your login is for billing only: invoices and your organization’s plan.'),
  alumni: () => tr('You’ve graduated, so your account is read-only. You can still view and share your approved hours and transcript.'),
}

/** A line at the top of a dashboard saying what this login can do. */
export function LimitedAccessNotice({ user, className = '' }) {
  const kind = userLimitedKind(user)
  if (!kind) return null
  return (
    <div role="status" className={`flex items-start gap-2 rounded-xl border border-brand-500/30 bg-brand-500/10 px-4 py-3 text-sm ${className}`} data-testid="limited-access-notice">
      <Eye className="w-4 h-4 mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
      <span>{NOTICE[kind]()}</span>
    </div>
  )
}

/** The organization's main account adds logins for an auditor or a billing admin. */
export function OrgLoginsCard({ className = '' }) {
  const [helpers, setHelpers] = useState(null)
  const [max, setMax] = useState(10)
  const [form, setForm] = useState({ name: '', email: '', password: '', access: 'district_viewer' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetch(`${apiUrl}/organization/helpers`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setHelpers(d.helpers || []); setMax(d.max || 10) } else setHelpers(null) })
      .catch(() => setHelpers(null))
  }, [])
  useEffect(() => { load() }, [load])

  if (!helpers) return null

  const call = async (path, method, body) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/organization/helpers${path}`, {
        method, headers: { ...auth(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save that.'))
      load()
      return true
    } catch (err) { setError(err.message); return false } finally { setBusy(false) }
  }

  const label = (a) => (a === 'billing' ? tr('Billing only') : tr('District reports only'))

  return (
    <Card className={className} data-testid="org-logins">
      <h3 className="font-semibold flex items-center gap-2"><UserPlus className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />{' '}{tr('Other logins')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5 mb-3">{tr('Give an auditor or district viewer read-only access to district reports, or a billing admin access to invoices only. Neither sees student contact details or can change anything else.')}</p>
      {helpers.length > 0 && (
        <ul className="space-y-1 mb-3">
          {helpers.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-earth-100 dark:bg-white/5 px-3 py-1.5">
              <span className="text-sm min-w-0">{h.name} <span className="text-earth-500">· {h.email} · {label(h.access_level)}</span></span>
              <span className="flex items-center gap-1">
                <select className="input input-sm text-xs py-1 w-auto" value={h.access_level} disabled={busy} onChange={(e) => call(`/${encodeURIComponent(h.id)}`, 'PUT', { access: e.target.value })} aria-label={tr('What they can do')}>
                  <option value="district_viewer">{tr('District reports only')}</option>
                  <option value="billing">{tr('Billing only')}</option>
                </select>
                <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm(tr('Remove this login? They will lose access immediately.'))) call(`/${encodeURIComponent(h.id)}`, 'DELETE') }} aria-label={tr('Remove')}>
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {helpers.length < max && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (await call('', 'POST', form)) setForm({ name: '', email: '', password: '', access: form.access })
          }}
        >
          <input type="text" className="input" placeholder={tr('Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <input type="email" className="input" placeholder={tr('Email')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <PasswordInput className="input" placeholder={tr('Temporary password (min 8 chars)')} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required />
          <select className="input" value={form.access} onChange={(e) => setForm({ ...form, access: e.target.value })} aria-label={tr('What they can do')}>
            <option value="district_viewer">{tr('District reports only')}</option>
            <option value="billing">{tr('Billing only')}</option>
          </select>
          <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? tr('Adding…') : tr('Add login')}</button>
        </form>
      )}
      {error && <p className="text-sm text-red-400 mt-2" role="alert">{error}</p>}
    </Card>
  )
}
