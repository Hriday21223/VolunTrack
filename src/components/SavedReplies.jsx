import { useEffect, useState } from 'react'
import { BookmarkPlus, Pencil, Trash2, X } from 'lucide-react'
import { fillReply } from '@/lib/inboxDraft.js'

// Saved replies in the Inbox (#1236): answers the team reuses, kept on the
// server and shared by every admin with the Inbox area. "{name}" in a reply
// becomes the sender's first name (or "there").
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/contact/admin/saved-replies`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// One list for every open conversation; reloaded after a change.
let cache = null
const listeners = new Set()
async function loadReplies(force = false) {
  if (!cache || force) {
    cache = fetch(base, { headers: headers() })
      .then((r) => (r.ok ? r.json() : { replies: [] }))
      .then((d) => d.replies || [])
      .catch(() => [])
    const list = await cache
    listeners.forEach((fn) => fn(list))
  }
  return cache
}

export default function SavedReplies({ draft, senderName, onUse }) {
  const [replies, setReplies] = useState([])
  const [mode, setMode] = useState(null) // null | 'save' | 'manage' | { edit: reply }
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listeners.add(setReplies)
    loadReplies().then(setReplies)
    return () => { listeners.delete(setReplies) }
  }, [])

  const call = async (url, method, payload) => {
    setBusy(true); setErr('')
    try {
      const res = await fetch(url, { method, headers: headers(), body: payload ? JSON.stringify(payload) : undefined })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not save.')
      await loadReplies(true)
      return true
    } catch (e) { setErr(e.message); return false } finally { setBusy(false) }
  }

  const startSave = () => { setMode('save'); setTitle(''); setBody(draft || ''); setErr('') }
  const saveNew = async () => { if (await call(base, 'POST', { title, body })) setMode(null) }
  const saveEdit = async () => { if (await call(`${base}/${encodeURIComponent(mode.edit.id)}`, 'PUT', { title, body })) setMode('manage') }
  const remove = (r) => { if (confirm(`Delete the saved reply "${r.title}" for the whole team?`)) call(`${base}/${encodeURIComponent(r.id)}`, 'DELETE') }

  return (
    <div className="mt-2 text-xs" data-testid="saved-replies">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Use a saved reply"
          className="rounded-md border border-brand-200 dark:border-brand-800 bg-transparent px-1 py-0.5 text-xs max-w-[16rem]"
          value=""
          onChange={(e) => {
            const r = replies.find((x) => x.id === e.target.value)
            if (r && (!draft?.trim() || confirm('Replace the text in the box with this saved reply?'))) onUse(fillReply(r.body, senderName))
          }}
        >
          <option value="">{replies.length ? 'Use a saved reply…' : 'No saved replies yet'}</option>
          {replies.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
        </select>
        <button type="button" onClick={startSave} disabled={!draft?.trim()} className="inline-flex items-center gap-1 font-medium text-brand-700 dark:text-brand-300 hover:underline disabled:opacity-50">
          <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" /> Save this as a reply
        </button>
        {replies.length > 0 && (
          <button type="button" onClick={() => setMode(mode === 'manage' ? null : 'manage')} className="text-earth-500 hover:underline">
            {mode === 'manage' ? 'Done' : 'Manage'}
          </button>
        )}
      </div>

      {(mode === 'save' || mode?.edit) && (
        <div className="mt-2 p-2 rounded-lg border border-brand-200 dark:border-brand-800 space-y-2">
          <input className="input text-xs py-1" maxLength={80} placeholder="Name, e.g. Pricing for one school" aria-label="Saved reply name" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="input text-xs min-h-[100px]" maxLength={4000} aria-label="Saved reply text" value={body} onChange={(e) => setBody(e.target.value)} />
          <p className="text-earth-500">Write <code>{'{name}'}</code> where their first name should go. Everyone on the team with the Inbox can use and change it.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={busy || !title.trim() || !body.trim()} onClick={mode === 'save' ? saveNew : saveEdit}>
              {busy ? 'Saving…' : mode === 'save' ? 'Save reply' : 'Save changes'}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setMode(mode === 'save' ? null : 'manage')}><X className="w-3.5 h-3.5" aria-hidden="true" /> Cancel</button>
          </div>
        </div>
      )}

      {mode === 'manage' && (
        <ul className="mt-2 divide-y divide-earth-200 dark:divide-earth-800 border border-earth-200 dark:border-earth-800 rounded-lg">
          {replies.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-2 py-1.5">
              <span className="flex-1 min-w-0 truncate"><b>{r.title}</b> <span className="text-earth-500">{r.updatedBy ? `· ${r.updatedBy}` : ''}</span></span>
              <button type="button" aria-label={`Edit ${r.title}`} onClick={() => { setMode({ edit: r }); setTitle(r.title); setBody(r.body); setErr('') }} className="p-1 text-earth-500 hover:text-brand-600"><Pencil className="w-3.5 h-3.5" /></button>
              <button type="button" aria-label={`Delete ${r.title}`} onClick={() => remove(r)} className="p-1 text-earth-500 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="mt-1 text-red-500">{err}</p>}
    </div>
  )
}
