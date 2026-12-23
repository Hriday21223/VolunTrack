import { useEffect, useState } from 'react'
import { Ticket, Copy } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { fmtDateTime } from '@/utils/date.js'
import { siteUrl } from '@/lib/appRoles.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Each code is for one kind of account; its link opens that sign-up page.
const TYPES = [
  { id: 'any', label: 'Any account', page: '' },
  { id: 'student', label: 'Students', page: 'student' },
  { id: 'parent', label: 'Parents', page: 'parent' },
  { id: 'volunteer', label: 'Task Makers', page: 'organizer' },
]
const typeOf = (role) => TYPES.find((t) => t.id === (role || 'any'))

async function call(path, init = {}) {
  const res = await fetch(`${apiUrl}/settings/early-access/admin${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || 'Something went wrong.')
  return d
}

// Admin → Site settings → Maintenance (Dec 22, 2026): invite-only early access
// before launch. While it's on, new student, event host and parent accounts
// need a code from here; schools, clubs and organizations sign up as before.
export default function EarlyAccessCard() {
  const [state, setState] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [maxUses, setMaxUses] = useState('50')
  const [forRole, setForRole] = useState('student')
  const [copied, setCopied] = useState('')

  useEffect(() => { call('').then(setState).catch((e) => setError(e.message)) }, [])

  const run = async (fn) => {
    setBusy(true); setError(null)
    try { setState(await fn()) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const make = (e) => {
    e.preventDefault()
    run(async () => {
      const d = await call('/codes', { method: 'POST', body: JSON.stringify({ code, label, forRole, maxUses: Number(maxUses) }) })
      setCode(''); setLabel('')
      return d
    })
  }
  const copyLink = async (c, role) => {
    const page = typeOf(role)?.page
    try {
      await navigator.clipboard.writeText(`${siteUrl()}/register${page ? `/${page}` : ''}?early=${encodeURIComponent(c)}`)
      setCopied(c); setTimeout(() => setCopied(''), 1500)
    } catch { setError('Could not copy.') }
  }

  const open = state?.codes.filter((c) => !c.endedAt) || []
  const used = open.reduce((n, c) => n + c.uses, 0)

  return (
    <Card>
      <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
        <Ticket className="w-4 h-4 text-brand-600" aria-hidden="true" /> Invite-only early access
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        While it’s on, new students, Task Makers and parents need an early-access code to make an account (Google and Apple sign-up too). Pick who each code is for: a student code can’t make a parent account, and an “Any account” code works for students, Task Makers and parents. Schools, clubs and organizations sign up as before, and everyone who already has an account keeps using it. Turn it off on launch day.
      </p>
      {!state ? (
        <p className="text-sm text-earth-400">{error || 'Loading…'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <p className={`text-sm font-semibold ${state.on ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
              {state.on ? 'On: sign-up needs a code' : 'Off: anyone can sign up'}
            </p>
            <button type="button" className={state.on ? 'btn-secondary btn-sm' : 'btn-primary btn-sm'} disabled={busy}
              onClick={() => run(() => call('', { method: 'PUT', body: JSON.stringify({ on: !state.on }) }))}>
              {busy ? 'Working…' : state.on ? 'Turn it off' : 'Turn it on'}
            </button>
            {state.on && open.length === 0 && <p className="text-xs text-red-600 dark:text-red-300" role="alert">No codes yet: nobody new can sign up. Make one below.</p>}
          </div>

          <form onSubmit={make} className="grid gap-2 sm:grid-cols-[9rem_1fr_1fr_6rem_auto] items-end">
            <label className="text-xs font-medium text-earth-600 dark:text-earth-300">Account type
              <select className="input w-full text-sm mt-1" value={forRole} onChange={(e) => setForRole(e.target.value)}>
                {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-earth-600 dark:text-earth-300">Code (empty = random)
              <input className="input w-full text-sm mt-1 uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="DHS-NHS" maxLength={24} />
            </label>
            <label className="text-xs font-medium text-earth-600 dark:text-earth-300">Who it’s for (only you see this)
              <input className="input w-full text-sm mt-1" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Demo High NHS" maxLength={80} />
            </label>
            <label className="text-xs font-medium text-earth-600 dark:text-earth-300">People
              <input className="input w-full text-sm mt-1" type="number" min="1" max="5000" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} required />
            </label>
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>Make code</button>
          </form>

          {state.codes.length > 0 && (
            <>
              <p className="text-xs text-earth-500 dark:text-earth-400 mt-4 mb-1">{used} people joined with the codes still open.</p>
              <ul className="divide-y divide-earth-200/60 dark:divide-earth-700/60">
                {state.codes.map((c) => (
                  <li key={c.id} className={`py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${c.endedAt ? 'opacity-60' : ''}`}>
                    <span className="font-mono font-semibold">{c.code}</span>
                    <span className="text-xs rounded-full px-2 py-0.5 bg-brand-100 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200">{typeOf(c.forRole)?.label}</span>
                    {c.label && <span className="text-earth-500 dark:text-earth-400">{c.label}</span>}
                    <span className="text-earth-600 dark:text-earth-300">{c.uses} of {c.maxUses} used</span>
                    <span className="text-xs text-earth-400">{c.endedAt ? `Ended ${fmtDateTime(c.endedAt)}` : `Made ${fmtDateTime(c.createdAt)}`}</span>
                    {!c.endedAt && (
                      <span className="ml-auto flex gap-2">
                        <button type="button" className="btn-ghost btn-sm" onClick={() => copyLink(c.code, c.forRole)} data-no-success>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" /> {copied === c.code ? 'Copied' : 'Copy sign-up link'}
                        </button>
                        <button type="button" className="btn-ghost btn-sm text-red-600 dark:text-red-300" disabled={busy} onClick={() => run(() => call(`/codes/${encodeURIComponent(c.id)}/end`, { method: 'POST' }))}>End</button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2" role="alert">{error}</p>}
        </>
      )}
    </Card>
  )
}
