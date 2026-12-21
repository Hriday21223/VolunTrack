import { useCallback, useEffect, useState } from 'react'
import { Smartphone, Copy, Check } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const day = (d) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// Students tab → Add (#1645): a one-time code for one student. They type it in
// the app (or the school step after signing up) and their new account joins
// this school. Shown once; works once, for 14 days.
export default function StudentAppCodesCard() {
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState(null)
  const [copied, setCopied] = useState(false)
  const [codes, setCodes] = useState([])

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/school/app-codes`, { headers: auth() })
      const data = await res.json().catch(() => ({}))
      if (res.ok) setCodes(data.codes || [])
    } catch { /* the list is optional */ }
  }, [])
  useEffect(() => { load() }, [load])

  const make = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setCopied(false)
    try {
      const res = await fetch(`${apiUrl}/school/app-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ label }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not make the code.'))
      setMade(data)
      setLabel('')
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const cancel = async (id) => {
    setError('')
    const res = await fetch(`${apiUrl}/school/app-codes/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth() })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) setError(data.error || tr('Could not cancel the code.'))
    if (made?.id === id) setMade(null)
    load()
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(made.code); setCopied(true) } catch { /* select it by hand */ }
  }

  const statusText = (c) => (c.status === 'used'
    ? tr('Used by {name} on {date}', { name: c.usedBy, date: day(c.usedAt) })
    : c.status === 'cancelled' ? tr('Cancelled')
      : c.status === 'expired' ? tr('Ran out')
        : tr('Not used yet'))

  return (
    <Card className="mb-4">
      <h3 className="font-semibold mb-1 flex items-center gap-2"><Smartphone className="w-4 h-4 text-brand-600" />{' '}{tr('App code for one student')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('Make a code for one student. They type it in the VolunTrack app under “Have a school code?”, or at the school step after signing up, and their account joins your school. A code doesn’t run out, and only the first student to use it can use it again (for example on a new phone). Cancel it any time to stop it working.')}
      </p>
      <form onSubmit={make} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="app-code-label" className="sr-only">{tr('Student’s name (only you see it)')}</label>
        <input id="app-code-label" className="input flex-1" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder={tr('Student’s name (only you see it)')} />
        <button type="submit" className="btn-primary shrink-0" disabled={busy}>{busy ? tr('Making…') : tr('Make a code')}</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-rose-500">{error}</p>}

      {made && (
        <div className="mt-3 rounded-xl border border-brand-500/40 bg-brand-500/10 p-3">
          <p className="text-sm">{made.label ? tr('Code for {name}:', { name: made.label }) : tr('Your new code:')}</p>
          <div className="mt-1 flex items-center gap-2">
            <code className="flex-1 font-mono text-2xl font-bold tracking-widest">{made.code}</code>
            <button type="button" onClick={copy} className="btn-sm btn-ghost shrink-0" title={tr('Copy code')} data-no-success>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
          <p className="mt-1 text-xs text-earth-500 dark:text-earth-400">{tr('Write it down or copy it now: it won’t be shown again.')}</p>
        </div>
      )}

      {codes.length > 0 && (
        <ul className="mt-4 divide-y divide-earth-200 dark:divide-earth-800 text-sm">
          {codes.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{c.label || tr('No name')} <span className="font-mono text-xs text-earth-500">····{c.hint}</span></p>
                <p className="text-xs text-earth-500 dark:text-earth-400">{statusText(c)}</p>
              </div>
              {(c.status === 'open' || c.status === 'used') && <button type="button" onClick={() => cancel(c.id)} className="btn-sm btn-ghost shrink-0" data-no-success>{tr('Cancel')}</button>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
