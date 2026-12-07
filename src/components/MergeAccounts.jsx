import { useCallback, useEffect, useState } from 'react'
import { Merge, Undo2 } from 'lucide-react'
import { approvalMessage } from '@/lib/ownerApproval.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/users`
const authHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

async function call(path, options = {}) {
  const res = await fetch(`${base}${path}`, { ...options, headers: authHeaders() })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || 'Something went wrong.')
  return d
}

const LABEL = {
  logs: 'hour entries', log_events: 'hour entry history', pdf_uploads: 'uploaded documents', goals: 'goals', public_task_signups: 'task sign-ups',
  saved_tasks: 'saved tasks', task_ratings: 'task ratings', reminders: 'reminders', regular_shifts: 'regular shifts', requirement_completions: 'requirements done',
  reference_requests: 'reference requests', student_notes: 'adviser notes', club_members: 'clubs', parent_child_links: 'linked parents',
  organizer_follows: 'followed organizers', public_tasks: 'tasks they posted', task_cohosts: 'tasks they co-host',
}
const list = (obj) => Object.entries(obj || {}).map(([t, n]) => `${n} ${LABEL[t] || t}`).join(', ')

// Find a user → Merge another account into this one (#1229). The open account
// is kept; the other one's record moves onto it and it's paused. Undo puts
// it all back.
export default function MergeAccounts({ user, onChanged }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState('')
  const [preview, setPreview] = useState(null)
  const [merges, setMerges] = useState([])
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  const loadMerges = useCallback(async () => {
    try { setMerges((await call(`/${encodeURIComponent(user.id)}/merges`)).merges || []) } catch { setMerges([]) }
  }, [user.id])
  useEffect(() => { loadMerges() }, [loadMerges])

  const reset = () => { setOpen(false); setFrom(''); setPreview(null); setError(null) }

  const check = async (e) => {
    e.preventDefault()
    setBusy('check'); setError(null); setNotice(null); setPreview(null)
    try { setPreview(await call(`/${encodeURIComponent(user.id)}/merge/preview`, { method: 'POST', body: JSON.stringify({ from: from.trim() }) })) } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  const merge = async () => {
    setBusy('merge'); setError(null)
    try {
      const d = await call(`/${encodeURIComponent(user.id)}/merge`, { method: 'POST', body: JSON.stringify({ from: preview.from.id }) })
      const waiting = approvalMessage(d)
      if (waiting) { setNotice(waiting); reset(); return }
      const skipped = list(d.skipped)
      setNotice(`Merged. Moved ${list(d.moved) || 'nothing'}.${skipped ? ` Left on the other account because this one already has them: ${skipped}.` : ''} ${preview.from.email} is paused.`)
      reset(); loadMerges(); onChanged?.()
    } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  const undo = async (id) => {
    setBusy(`undo:${id}`); setError(null); setNotice(null)
    try {
      const d = await call(`/merges/${encodeURIComponent(id)}/undo`, { method: 'POST' })
      setNotice(`Undone. Moved back ${list(d.back) || 'nothing'}, and the other account can sign in again.`)
      loadMerges(); onChanged?.()
    } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  const mergeable = user.role === 'student' || user.role === 'volunteer'
  return (
    <div className="mt-4 border-t border-earth-100 dark:border-earth-800 pt-4 text-sm" data-testid="merge-accounts">
      {merges.length > 0 && (
        <ul className="mb-3 space-y-1">
          {merges.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                {m.into.id === user.id ? <>Merged <b>{m.from.email || 'a deleted account'}</b> into this account</> : <>Merged into <b>{m.into.email || 'a deleted account'}</b></>}
                <span className="text-earth-500"> · {when(m.at)}{m.by ? ` by ${m.by}` : ''} · {m.rows} rows</span>
                {m.undoneAt && <span className="text-earth-500"> · undone {when(m.undoneAt)}</span>}
              </span>
              {!m.undoneAt && (
                <button type="button" className="btn-ghost btn-sm" disabled={!!busy} onClick={() => undo(m.id)}>
                  <Undo2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {busy === `undo:${m.id}` ? 'Undoing…' : 'Undo'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {mergeable && !open && (
        <button type="button" className="btn-ghost btn-sm" onClick={() => { setOpen(true); setNotice(null) }} disabled={!!busy || !!user.paused}>
          <Merge className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> Merge a duplicate account into this one
        </button>
      )}
      {open && (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 p-3 space-y-2">
          <form onSubmit={check} className="flex flex-wrap gap-2 items-end">
            <div className="flex-1 min-w-[14rem]">
              <label className="label" htmlFor="merge-from">The other account’s email or account ID</label>
              <input id="merge-from" className="input" maxLength={254} value={from} onChange={(e) => { setFrom(e.target.value); setPreview(null) }} placeholder="name@example.com or VT-USR-…" />
            </div>
            <button type="submit" className="btn-ghost btn-sm" disabled={!from.trim() || !!busy}>{busy === 'check' ? 'Checking…' : 'Check'}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={reset}>Cancel</button>
          </form>
          <p className="text-xs text-earth-600 dark:text-earth-300">This account ({user.email}) is kept. The other one’s hours, documents, sign-ups and the rest move here, and it’s paused (not deleted). You can undo it.</p>
          {preview && (
            <div className="space-y-2">
              <p>
                Move from <b>{preview.from.name}</b> ({preview.from.email}{preview.from.accountCode ? `, ${preview.from.accountCode}` : ''}):{' '}
                {preview.counts.length ? preview.counts.map((c) => `${c.count} ${c.label}`).join(', ') : 'nothing to move'}
                {preview.hours > 0 ? ` (${Math.round(preview.hours * 100) / 100} hours)` : ''}.
                {preview.takesSchool ? ' This account has no school, so it joins the other one’s school.' : ''}
              </p>
              <button type="button" className="btn-primary btn-sm" onClick={merge} disabled={!!busy}>{busy === 'merge' ? 'Merging…' : `Merge into ${user.name || user.email}`}</button>
            </div>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-red-500 mt-2">{error}</p>}
      {notice && <p role="status" className="text-brand-600 dark:text-brand-400 mt-2">{notice}</p>}
    </div>
  )
}
