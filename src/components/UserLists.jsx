import { useEffect, useState } from 'react'
import { Download, ListChecks, X } from 'lucide-react'
import { fmtDate } from '@/utils/date.js'
import { adminDownload } from '@/lib/adminDownload.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const ROLE_LABELS = { student: 'Student', volunteer: 'Task Maker', parent: 'Parent', school: 'School adviser', school_staff: 'School staff', org: 'Organization' }

// Find a user (#1162): one-click lists of accounts that may need an admin,
// each with a count, the people in it and a CSV. `onOpen(id)` opens a person.
export default function UserLists({ onOpen }) {
  const [lists, setLists] = useState(null)
  const [open, setOpen] = useState(null) // { id, title, kind, rows }
  const [error, setError] = useState(null)

  useEffect(() => {
    fetch(`${apiUrl}/admin/users/lists`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Could not load the lists.'))))
      .then((d) => setLists(d.lists))
      .catch((e) => setError(e.message))
  }, [])

  const show = async (id) => {
    if (open?.id === id) { setOpen(null); return }
    setError(null)
    try {
      const r = await fetch(`${apiUrl}/admin/users/lists/${id}`, { headers: headers() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not load that list.')
      setOpen({ id, ...d })
    } catch (e) { setError(e.message) }
  }

  if (!lists && !error) return null
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <ListChecks className="w-4 h-4 text-earth-400" aria-hidden="true" />
        {(lists || []).map((l) => (
          <button key={l.id} type="button" onClick={() => show(l.id)} aria-pressed={open?.id === l.id}
            className={`text-xs rounded-full px-3 py-1 border ${open?.id === l.id ? 'bg-brand-600 text-white border-brand-600' : 'border-earth-200 dark:border-earth-700 text-earth-700 dark:text-earth-200 hover:bg-earth-50 dark:hover:bg-earth-800'}`}>
            {l.title} <span className={l.count ? 'font-semibold' : 'opacity-60'}>{l.count}</span>
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2">{error}</p>}
      {open && (
        <div className="mt-3 rounded-xl border border-earth-200 dark:border-earth-700 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h4 className="text-sm font-semibold">{open.title} ({open.rows.length})</h4>
            <div className="flex gap-1">
              {open.rows.length > 0 && (
                <button type="button" onClick={() => adminDownload(`/admin/users/lists/${open.id}?format=csv`, `voluntrack-${open.id}.csv`).catch((e) => setError(e.message))} className="btn-ghost btn-sm">
                  <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> CSV
                </button>
              )}
              <button type="button" onClick={() => setOpen(null)} className="btn-ghost btn-sm" aria-label="Close list"><X className="w-3.5 h-3.5" /></button>
            </div>
          </div>
          {open.rows.length === 0 ? (
            <p className="text-sm text-earth-500 dark:text-earth-400">No one right now.</p>
          ) : (
            <ul className="divide-y divide-earth-100 dark:divide-earth-800 max-h-80 overflow-y-auto">
              {open.rows.map((r) => (
                <li key={r.id} className="py-2 text-sm">
                  {open.kind === 'schools' ? (
                    <div className="flex justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block font-medium truncate">{r.name}</span>
                        <span className="block text-xs text-earth-500 dark:text-earth-400 truncate">{r.email || 'No contact email'}{r.accountCode ? ` · ${r.accountCode}` : ''}</span>
                      </span>
                      <span className="text-xs text-earth-500 dark:text-earth-400 text-right shrink-0">{r.plan === 'club' ? 'Free club' : 'School plan'}<br />Signed up {fmtDate(r.createdAt)}</span>
                    </div>
                  ) : (
                    <button type="button" onClick={() => onOpen(r.id)} className="w-full text-left flex justify-between gap-3 hover:bg-earth-50 dark:hover:bg-earth-800/50 rounded-lg px-1">
                      <span className="min-w-0">
                        <span className="block font-medium truncate">{r.name}</span>
                        <span className="block text-xs text-earth-500 dark:text-earth-400 truncate">{r.email}{r.accountCode ? ` · ${r.accountCode}` : ''}</span>
                        {r.why && <span className="block text-xs text-earth-500 dark:text-earth-400 truncate">{r.why}</span>}
                      </span>
                      <span className="text-xs text-earth-500 dark:text-earth-400 text-right shrink-0">{ROLE_LABELS[r.role] || r.role}{r.place ? <><br />{r.place}</> : null}{r.since ? <><br />since {fmtDate(r.since)}</> : null}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
