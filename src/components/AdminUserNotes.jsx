import { useState } from 'react'
import { StickyNote, Trash2 } from 'lucide-react'
import { fmtDateTime } from '@/utils/date.js'

const MAX_NOTE = 1000
const authHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Admins' private notes about one account (#1158), on Find a user and next to
// a Help desk chat. `base` is the notes address (…/notes); each call returns
// the new list. Only admins ever see these.
export default function AdminUserNotes({ base, notes, me, isMain, onChange }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const call = async (url, options) => {
    setBusy(true); setError(null)
    try {
      const res = await fetch(url, { ...options, headers: authHeaders() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Something went wrong.')
      onChange(d.notes || [])
      return true
    } catch (err) { setError(err.message); return false } finally { setBusy(false) }
  }

  const add = async (e) => {
    e.preventDefault()
    if (await call(base, { method: 'POST', body: JSON.stringify({ body: text }) })) setText('')
  }

  return (
    <div>
      <h4 className="text-sm font-semibold text-earth-800 dark:text-earth-200 flex items-center gap-1.5">
        <StickyNote className="w-3.5 h-3.5" aria-hidden="true" /> Admin notes
      </h4>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">Only admins see these, never the person.</p>
      <form onSubmit={add} className="space-y-2">
        <label htmlFor={`note-${base}`} className="sr-only">New note</label>
        <textarea id={`note-${base}`} className="input w-full text-sm" rows={2} maxLength={MAX_NOTE} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: asked about NHS hours; sent the reset code" />
        <button type="submit" disabled={busy || !text.trim()} className="btn-primary btn-sm">{busy ? 'Saving…' : 'Add note'}</button>
      </form>
      {error && <p className="text-xs text-red-600 dark:text-red-300 mt-2" role="alert">{error}</p>}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg bg-amber-50 dark:bg-amber-900/20 p-2.5 text-sm">
              <p className="whitespace-pre-wrap break-words text-earth-800 dark:text-earth-100">{n.body}</p>
              <div className="flex items-center justify-between gap-2 mt-1">
                <span className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{n.by} · {fmtDateTime(n.at)}</span>
                {(isMain || n.byId === me) && (
                  <button type="button" onClick={() => call(`${base}/${encodeURIComponent(n.id)}`, { method: 'DELETE' })} disabled={busy} className="text-earth-400 hover:text-red-600 p-1" aria-label="Delete note" title="Delete note">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
