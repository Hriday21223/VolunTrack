import { useEffect, useState } from 'react'
import { KeyRound, Copy, Check, Trash2, AlertTriangle } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { fmtDate, fmtDateTime } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

const SCOPE_LABELS = {
  'students:read': () => tr('Students (name, email, grade)'),
  'hours:read': () => tr('Hours logged'),
  'progress:read': () => tr('Progress toward the requirement'),
  'reports:read': () => tr('Impact report numbers'),
  'events:read': () => tr('Your events, sign-ups and attendance'),
  'hours:write': () => tr('Approve, send back and add hours'),
}

async function call(path = '', opts = {}) {
  let token = null
  try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* storage blocked */ }
  const res = await fetch(`${apiUrl}/api-keys${path}`, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || tr('Something went wrong.'))
  return body
}

// 30 days of requests as small bars (#1857), plain SVG. Red where errors were.
function UsageBars({ days }) {
  const max = Math.max(1, ...days.map((d) => d.total))
  const w = 4
  const gap = 1
  const h = 28
  return (
    <svg width={days.length * (w + gap)} height={h} className="block" role="img" aria-label={tr('Requests per day, last 30 days')}>
      {days.map((d, i) => {
        const bh = d.total ? Math.max(2, Math.round((d.total / max) * h)) : 1
        const eh = d.total ? Math.round((d.errors / d.total) * bh) : 0
        return (
          <g key={d.date}>
            <title>{tr('{date}: {n} requests, {errors} errors', { date: fmtDate(d.date), n: d.total, errors: d.errors })}</title>
            <rect x={i * (w + gap)} y={h - bh} width={w} height={bh} rx="1" className={d.total ? 'fill-brand-500' : 'fill-earth-300 dark:fill-white/15'} />
            {eh > 0 && <rect x={i * (w + gap)} y={h - eh} width={w} height={eh} rx="1" className="fill-red-500" />}
          </g>
        )
      })}
    </svg>
  )
}

function KeyUsage({ usage }) {
  if (!usage) return null
  const { limit } = usage
  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-end gap-3">
        <UsageBars days={usage.days} />
        <p className="text-xs text-earth-500">
          {usage.total ? tr('{n} requests in the last 30 days', { n: usage.total.toLocaleString() }) : tr('No requests in the last 30 days')}
        </p>
      </div>
      {limit?.nearLimit && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs" role="status">
          <p className="font-medium flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {limit.rateLimited > 0
              ? tr('This key went over its limit of {limit} requests per {minutes} minutes {n} times in the last two days.', { limit: limit.limit, minutes: limit.windowMinutes, n: limit.rateLimited })
              : tr('This key is near its limit: its busiest {minutes} minutes used {percent}% of {limit} requests.', { minutes: limit.windowMinutes, percent: limit.percent, limit: limit.limit })}
          </p>
          <p className="mt-1">{tr('An unexpected spike can mean the key has leaked. If you don’t recognise it, press Revoke on this key and make a new one for your system.')}</p>
        </div>
      )}
      {usage.errors?.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-earth-500">{tr('Recent errors ({n})', { n: usage.errors.length })}</summary>
          <ul className="mt-1 space-y-0.5 font-mono">
            {usage.errors.map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className={e.status >= 500 ? 'text-red-500' : 'text-amber-500'}>{e.status}</span>
                <span>{e.method} {e.path}</span>
                <span className="text-earth-500 ml-auto shrink-0">{fmtDateTime(e.at)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-earth-500">{tr('Only the status code, method and address pattern are kept, never what was sent or returned.')}</p>
        </details>
      )}
    </div>
  )
}

// Settings → API keys (#622): keys (read, plus hours:write since #1382) for a school's, an organization's
// or an organizer's own systems. The key is shown once, right after it's made.
export default function ApiKeysCard() {
  const [state, setState] = useState(null)
  const [name, setName] = useState('')
  const [scopes, setScopes] = useState([])
  const [mode, setMode] = useState('live')
  const [fresh, setFresh] = useState(null) // the new key, shown once
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState({})

  const load = () => {
    call().then(setState).catch(() => setState(false))
    call('/usage').then((b) => setUsage(b.usage || {})).catch(() => {})
  }
  useEffect(() => { load() }, [])
  if (!state) return null

  const create = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const out = await call('', { method: 'POST', body: JSON.stringify({ name, scopes, mode }) })
      setFresh(out.key)
      setName('')
      setScopes([])
      load()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const revoke = async (k) => {
    if (!window.confirm(tr('Revoke “{name}”? Anything using it stops working at once.', { name: k.name }))) return
    try { await call(`/${encodeURIComponent(k.id)}`, { method: 'DELETE' }); load() } catch (err) { setError(err.message) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(fresh); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* shown on screen */ }
  }
  const toggle = (s) => setScopes((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]))
  const active = state.keys.filter((k) => !k.revokedAt)

  return (
    <Card>
      <h3 className="font-display font-semibold mb-1 flex items-center gap-2"><KeyRound className="w-4 h-4 text-brand-600" />{' '}{tr('API keys')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('Let your own systems (a student information system, a spreadsheet, a dashboard) read your VolunTrack data, and approve or add hours if you allow it. Treat a key like a password: anyone who has it can do what it allows.')}
      </p>

      {fresh && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
          <p className="text-sm font-medium">{tr('Copy your new key now. It won’t be shown again.')}</p>
          <div className="mt-2 flex gap-2">
            <code className="flex-1 min-w-0 break-all rounded bg-black/20 px-2 py-1 text-xs">{fresh}</code>
            <button type="button" className="btn-ghost btn-sm shrink-0" onClick={copy}>{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</button>
          </div>
          <button type="button" className="text-xs underline mt-2" onClick={() => setFresh(null)}>{tr('I’ve saved it')}</button>
        </div>
      )}

      {active.length > 0 && (
        <ul className="mb-3 divide-y divide-earth-100 dark:divide-white/10">
          {active.map((k) => (
            <li key={k.id} className="py-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{k.name}{k.mode === 'test' && <span className="chip ml-2 text-xs">{tr('Test')}</span>}</p>
                <p className="text-xs text-earth-500 font-mono">{k.prefix}_…</p>
                <p className="text-xs text-earth-500">
                  {k.scopes.map((s) => SCOPE_LABELS[s]?.() || s).join(' · ')}
                  {' · '}{k.lastUsedAt ? tr('last used {date}', { date: fmtDateTime(k.lastUsedAt) }) : tr('never used')}
                </p>
                <KeyUsage usage={usage[k.id]} />
              </div>
              <button type="button" className="btn-ghost btn-sm text-red-400 shrink-0" onClick={() => revoke(k)}><Trash2 className="w-3.5 h-3.5 mr-1" />{tr('Revoke')}</button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={create} className="space-y-2">
        <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={tr('Key name, like “PowerSchool sync”')} required />
        <fieldset className="space-y-1">
          <legend className="text-xs font-medium text-earth-500 uppercase tracking-wide mb-1">{tr('What it can do')}</legend>
          {state.scopes.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={scopes.includes(s)} onChange={() => toggle(s)} /> {SCOPE_LABELS[s]?.() || s}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mode === 'test'} onChange={(e) => setMode(e.target.checked ? 'test' : 'live')} /> {tr('Test key (returns sample data only)')}
        </label>
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !name.trim() || scopes.length === 0}>{busy ? tr('Creating…') : tr('Create key')}</button>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </form>
    </Card>
  )
}
