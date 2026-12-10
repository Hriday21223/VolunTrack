import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bookmark, X, Filter } from 'lucide-react'
import { readFilter, filterParams, describeFilter, isEmptyFilter, PAY_OPTIONS, STAGE_IDS, MAX_FILTER_NAME } from '@/lib/customerFilters.js'
import { useCrmSnapshot } from '@/lib/adminCrm.js'

// Filters for Admin → Schools / Organizations and the team's saved filters
// (#1339). The filter lives in the address (?pay=&stage=&due=&claims=&risk=),
// the search box is the page's own; a saved filter keeps both.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const KEYS = ['pay', 'stage', 'due', 'claims', 'risk']

// Shared between the two tabs, so one load serves both.
let cache = null
const listeners = new Set()
async function loadSaved() {
  const r = await fetch(`${apiUrl}/admin/customers/filters`, { headers: headers() })
  const d = r.ok ? await r.json() : null
  if (d) { cache = d.filters; listeners.forEach((f) => f(cache)) }
}

export default function CustomerFilterBar({ kind, search, setSearch, shown, total, isMain, userId }) {
  const [params, setParams] = useSearchParams()
  const crm = useCrmSnapshot()
  const stageLabels = crm.stages || {}
  const current = readFilter({ ...Object.fromEntries(params), q: search })
  const [saved, setSaved] = useState(cache)
  const [naming, setNaming] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listeners.add(setSaved)
    if (!cache) loadSaved().catch(() => {})
    return () => listeners.delete(setSaved)
  }, [])

  const setParam = useCallback((k, v) => {
    const n = new URLSearchParams(params)
    if (v) n.set(k, v); else n.delete(k)
    setParams(n, { replace: true })
  }, [params, setParams])

  const apply = (f) => {
    const n = new URLSearchParams(params)
    KEYS.forEach((k) => n.delete(k))
    Object.entries(filterParams(f)).forEach(([k, v]) => n.set(k, v))
    setParams(n, { replace: true })
    setSearch(f.q || '')
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/admin/customers/filters`, { method: 'POST', headers: headers(), body: JSON.stringify({ kind, name: naming, filter: current }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not save the filter.')
      setNaming(null)
      await loadSaved()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const remove = async (f) => {
    if (!window.confirm(`Delete the saved filter “${f.name}” for the whole team?`)) return
    setError('')
    const r = await fetch(`${apiUrl}/admin/customers/filters/${encodeURIComponent(f.id)}`, { method: 'DELETE', headers: headers() })
    if (!r.ok) { const d = await r.json().catch(() => ({})); setError(d.error || 'Could not delete it.'); return }
    await loadSaved()
  }

  const mine = (saved || []).filter((f) => f.kind === kind)
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const toggle = (k, on, v) => (
    <label className="inline-flex items-center gap-1.5 text-xs text-earth-600 dark:text-earth-300 cursor-pointer">
      <input type="checkbox" checked={!!current[k]} onChange={(e) => setParam(k, e.target.checked ? v : '')} data-testid={`filter-${k}`} />
      {on}
    </label>
  )
  const plural = kind === 'school' ? 'schools' : 'organizations'

  return (
    <div className="space-y-2" data-testid="customer-filter-bar">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Filter className="w-4 h-4 text-earth-400 shrink-0" />
        <select className="input !w-auto !py-1 text-xs" value={current.pay || ''} onChange={(e) => setParam('pay', e.target.value)} aria-label="Payment" data-testid="filter-pay">
          <option value="">Any payment</option>
          {Object.entries(PAY_OPTIONS).filter(([v]) => kind === 'school' || v !== 'club').map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className="input !w-auto !py-1 text-xs" value={current.stage || ''} onChange={(e) => setParam('stage', e.target.value)} aria-label="Stage" data-testid="filter-stage">
          <option value="">Any stage</option>
          {STAGE_IDS.map((s) => <option key={s} value={s}>{s === 'none' ? 'No stage set' : stageLabels[s] || s}</option>)}
        </select>
        {toggle('due', 'Due this month', 'month')}
        {toggle('claims', 'Says paid', '1')}
        {toggle('risk', 'At risk', '1')}
        {!isEmptyFilter(current) && (
          <>
            <span className="text-xs text-earth-500" data-testid="filter-count">{shown} of {total} {plural}</span>
            <button type="button" className="text-xs text-brand-400 hover:underline" onClick={() => apply({})}>Show all</button>
            {naming == null && (
              <button type="button" className="text-xs text-brand-400 hover:underline inline-flex items-center gap-1" onClick={() => { setNaming(''); setError('') }} data-testid="filter-save">
                <Bookmark className="w-3 h-3" /> Save this filter
              </button>
            )}
          </>
        )}
      </div>
      {naming != null && (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-earth-500">{describeFilter(current, stageLabels)}</span>
          <input className="input !w-56 !py-1 text-xs" autoFocus maxLength={MAX_FILTER_NAME} placeholder="Name it, e.g. Trials to call" value={naming} onChange={(e) => setNaming(e.target.value)} data-testid="filter-name" />
          <button className="btn-sm btn-primary" disabled={busy || !naming.trim()}>Save for the team</button>
          <button type="button" className="btn-sm btn-ghost" onClick={() => setNaming(null)}>Cancel</button>
        </form>
      )}
      {mine.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" data-testid="saved-filters">
          <span className="text-xs text-earth-500">Saved:</span>
          {mine.map((f) => {
            const on = same(f.filter, current)
            return (
              <span key={f.id} className={`inline-flex items-center rounded-full text-xs border ${on ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-earth-300 dark:border-earth-700 text-earth-600 dark:text-earth-300'}`}>
                <button type="button" className="pl-2.5 pr-1 py-0.5" title={`${describeFilter(f.filter, stageLabels)}${f.createdByName ? ` · saved by ${f.createdByName}` : ''}`} onClick={() => apply(on ? {} : f.filter)} data-testid="saved-filter">
                  {f.name}
                </button>
                {(isMain || f.createdBy === userId) && (
                  <button type="button" className="pr-2 pl-0.5 py-0.5 opacity-60 hover:opacity-100" aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            )
          })}
        </div>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
