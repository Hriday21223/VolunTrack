import { useSyncExternalStore } from 'react'
import { useSearchParams } from 'react-router-dom'
import { readFilter, isEmptyFilter } from '@/lib/customerFilters.js'

// Stage, last contact and follow-ups for every school and organization
// (#1266), shared by the cards in Admin → Schools and Organizations. One
// request for all the cards; reloadCrm() after a change.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
let state = { school: {}, organization: {}, today: null, stages: {} }
let loading = null
const subs = new Set()

export function reloadCrm() {
  loading = fetch(`${apiUrl}/admin/customers/summary`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d) { state = d; subs.forEach((f) => f()) } })
    .catch(() => {})
  return loading
}

export function useCrm() {
  if (!loading) reloadCrm()
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)
}

export const STAGE_STYLE = {
  interested: 'bg-sky-500/15 text-sky-300',
  trial: 'bg-violet-500/15 text-violet-300',
  paying: 'bg-emerald-500/15 text-emerald-300',
  renewal_due: 'bg-amber-500/15 text-amber-300',
  lost: 'bg-earth-500/15 text-earth-300',
}

export const shortDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }) : '')

// The team to-do list's API (#1267), shared by the Tasks tab and a customer's follow-ups.
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
export async function taskCall(path, opts = {}) {
  const res = await fetch(`${apiUrl}/admin/tasks${path}`, { headers: headers(), ...opts })
  if (res.status === 204) return {}
  const x = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(x.error || 'Something went wrong.')
  return x
}

export const KIND_LABEL = { school: 'School', organization: 'Organization', person: 'Person', thread: 'Inbox' }
export const dueState = (t, today) => (t.doneAt || !t.dueOn ? null : t.dueOn < today ? 'overdue' : t.dueOn === today ? 'today' : null)

/** The cards' CRM state without loading it (the cards' badges load it), for the list filter (#1339). */
export function useCrmSnapshot() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)
}

/** The customer-list filter now in force (#1339): the address plus the search box. */
export function useCustomerFilter(search) {
  const [params] = useSearchParams()
  const crm = useCrmSnapshot()
  const f = readFilter({ ...Object.fromEntries(params), q: search })
  return { filter: f, stageOf: (kind, id) => crm[kind]?.[id]?.stage || null, active: !isEmptyFilter(f) }
}
