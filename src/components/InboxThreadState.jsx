import { useState } from 'react'
import { UserCheck } from 'lucide-react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

const THREAD_STATES = [
  ['open', 'Needs us'],
  ['waiting', 'Waiting on them'],
  ['done', 'Done'],
]
const CHIP = {
  open: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  waiting: 'bg-brand-500/10 text-brand-700 dark:text-brand-300',
  done: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
}

// On each Inbox conversation (#1164): who has it and where it stands. Any
// admin with the Inbox area can assign it (to themselves or another admin)
// and mark it; replying does both by itself. `onChange(patch)` updates the
// list without reloading it.
export default function InboxThreadState({ thread, admins, me, onChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const save = async (patch) => {
    setBusy(true); setError(null)
    try {
      const res = await fetch(`${apiUrl}/contact/admin/threads/${encodeURIComponent(thread.thread_id)}/state`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify(patch),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not update it.')
      onChange({
        assigned_to: d.assignedTo,
        assigned_name: admins.find((a) => a.id === d.assignedTo)?.name || null,
        state: d.status,
        state_at: d.updatedAt,
      })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const state = thread.state || 'open'
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <span className={`px-2 py-0.5 rounded-full font-semibold ${CHIP[state]}`}>{THREAD_STATES.find(([k]) => k === state)?.[1]}</span>
      <label className="inline-flex items-center gap-1 text-earth-500">
        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="sr-only">Assigned to</span>
        <select
          value={thread.assigned_to || ''}
          disabled={busy}
          onChange={(e) => save({ assignedTo: e.target.value || null })}
          className="bg-transparent border border-earth-200 dark:border-earth-700 rounded-lg px-1.5 py-0.5 text-earth-700 dark:text-earth-200"
        >
          <option value="">Nobody</option>
          {thread.assigned_to && !admins.some((a) => a.id === thread.assigned_to) && <option value={thread.assigned_to}>{thread.assigned_name || 'Someone else'}</option>}
          {admins.map((a) => (
            <option key={a.id} value={a.id} disabled={a.away && a.id !== me && a.id !== thread.assigned_to}>
              {a.id === me ? `Me (${a.name})` : a.name}{a.away ? ' (away)' : ''}
            </option>
          ))}
        </select>
      </label>
      {!thread.assigned_to && (
        <button type="button" disabled={busy} onClick={() => save({ assignedTo: me })} className="text-brand-700 dark:text-brand-300 hover:underline">Take it</button>
      )}
      {THREAD_STATES.filter(([k]) => k !== state).map(([k, label]) => (
        <button key={k} type="button" disabled={busy} onClick={() => save({ status: k })} className="px-2 py-0.5 rounded-full border border-earth-200 dark:border-earth-700 text-earth-600 dark:text-earth-300 hover:bg-earth-50 dark:hover:bg-earth-800">
          Mark {label.toLowerCase()}
        </button>
      ))}
      {error && <span className="text-red-600 dark:text-red-300" role="alert">{error}</span>}
    </div>
  )
}
