import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ScrollText, RefreshCw } from 'lucide-react'
import { AUDIT_LABELS, auditLabel } from '@/lib/auditLabels.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const ROLE = { admin: 'An admin', school: 'A school adviser', school_staff: 'School staff', org: 'An organization', parent: 'A parent', student: 'A student', volunteer: 'A Task Maker', anonymous: 'Someone signed out', api: 'An API key' }
const ACTIONS = Object.entries(AUDIT_LABELS).sort((a, b) => a[1].localeCompare(b[1]))
const PAGE = 100

// Admin → Users → Audit trail (#1223): the audit_events trail (server/audit.js),
// newest first. Who opened students' files, downloaded documents, changed
// settings or was refused. Needs the Users area. Shown only for one person,
// inside Find a user (`userId`): what was done about them or by them.
export default function AuditTrailCard({ userId }) {
  const [action, setAction] = useState('')
  const [outcome, setOutcome] = useState('')
  const [events, setEvents] = useState([])
  const [next, setNext] = useState(null)
  const [days, setDays] = useState(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const seq = useRef(0)

  const load = useCallback(async (before = null) => {
    const n = ++seq.current
    setLoading(true); setErr('')
    const q = new URLSearchParams({ limit: String(PAGE) })
    if (userId) q.set('personId', userId)
    if (action) q.set('action', action)
    if (outcome) q.set('outcome', outcome)
    if (before) q.set('before', before)
    try {
      const res = await fetch(`${apiUrl}/audit?${q}`, { headers: headers() })
      const d = await res.json().catch(() => ({}))
      if (n !== seq.current) return
      if (!res.ok) throw new Error(d.error || 'Couldn’t load the audit trail.')
      setEvents((old) => (before ? [...old, ...(d.events || [])] : d.events || []))
      setNext(d.nextBefore || null)
      setDays(d.retentionDays || null)
    } catch (e) {
      if (n === seq.current) setErr(e.message)
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [action, outcome, userId])

  useEffect(() => { load() }, [load])

  return (
    <div className="mt-6 pt-4 border-t border-earth-200/60 dark:border-earth-800">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h4 className="font-display font-semibold flex items-center gap-2"><ScrollText className="w-4 h-4" aria-hidden="true" /> Audit trail</h4>
        <button type="button" onClick={() => load()} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 inline-flex items-center gap-1">
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </button>
      </div>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        Who opened this person’s files or changed their account, and what they opened or were refused.
      </p>
      <div className="flex flex-wrap gap-2 mb-3">
        <select className="input py-1 text-sm w-auto max-w-full" aria-label="What happened" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Everything</option>
          {ACTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className="input py-1 text-sm w-auto" aria-label="Allowed or refused" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
          <option value="">Allowed and refused</option>
          <option value="denied">Only refused</option>
          <option value="allowed">Only allowed</option>
        </select>
      </div>
      {err && <p role="alert" className="text-sm text-red-500 mb-2">{err}</p>}
      {!err && events.length === 0 ? (
        <p className="text-sm text-earth-400">{loading ? 'Loading…' : 'Nothing here.'}</p>
      ) : (
        <ul className="space-y-1 max-h-[32rem] overflow-y-auto text-sm" data-testid="audit-trail">
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap gap-x-3 py-1 border-b border-earth-200/40 dark:border-earth-800/60">
              <span className="text-earth-500 w-40 shrink-0">{when(e.createdAt)}</span>
              <span className="font-medium w-44 shrink-0 truncate" title={e.actorRef ? `Ref ${e.actorRef}` : undefined}>
                {e.actorName || (e.actorRole && e.actorId === null && e.actorRef ? `${ROLE[e.actorRole] || e.actorRole} (deleted)` : ROLE[e.actorRole] || e.actorRole)}
              </span>
              <span className={e.outcome === 'denied' ? 'text-red-400' : ''}>
                {auditLabel(e.action)}{e.outcome === 'denied' ? ' (refused)' : ''}
                {e.subjectUserId && (
                  <> · <Link className="text-brand-500 hover:underline" to={`/admin/people?user=${encodeURIComponent(e.subjectUserId)}`}>{e.subjectName || 'this person'}</Link></>
                )}
                {!e.subjectUserId && e.meta?.rows != null && <span className="text-earth-500"> · {e.meta.rows} rows</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2 mt-2">
        <p className="text-xs text-earth-500">{days ? `Kept for ${days} days.` : ''}</p>
        {next && <button type="button" className="btn-ghost btn-sm" disabled={loading} onClick={() => load(next)}>Load more</button>}
      </div>
    </div>
  )
}
