import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const day = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '')

// Data retention (#1842, part of #1805), Setup → Requirements: how long the
// school keeps its notes and messages about students who left or graduated.
// The default keeps everything. Nothing is ever deleted by itself: the main
// account looks at the list and presses Delete, which only removes what that
// list showed as due. Students keep their own account and hours.
// Switch: data_retention.
export default function DataRetentionCard() {
  const on = useFeature('data_retention')
  const [setting, setSetting] = useState(null)
  const [years, setYears] = useState('keep')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!on) return
    fetch(`${apiUrl}/safety/retention`, { headers: auth() })
      .then((r) => r.json())
      .then((d) => { setSetting(d); setYears(d.years ? String(d.years) : 'keep') })
      .catch(() => {})
  }, [on])

  const call = async (path, opts = {}) => {
    const res = await fetch(`${apiUrl}/safety/${path}`, { ...opts, headers: { 'Content-Type': 'application/json', ...auth() } })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { const e = new Error(d.error || tr('Something went wrong.')); e.changed = d.changed; throw e }
    return d
  }

  const save = async () => {
    setBusy(true); setMsg(''); setErr(''); setPreview(null)
    try {
      const d = await call('retention', { method: 'PUT', body: JSON.stringify({ years: years === 'keep' ? null : Number(years) }) })
      setSetting((s) => ({ ...s, years: d.years }))
      setMsg(tr('Saved. Nothing is deleted until you check the list and press Delete.'))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const look = async () => {
    setBusy(true); setMsg(''); setErr('')
    try { setPreview(await call('retention/preview')) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const run = async () => {
    if (!preview) return
    setBusy(true); setMsg(''); setErr('')
    try {
      const d = await call('retention/run', { method: 'POST', body: JSON.stringify({ token: preview.token }) })
      setMsg(tr('Deleted the data about {n} students.', { n: d.deleted }))
      setPreview(null)
    } catch (e) {
      setErr(e.message)
      if (e.changed) setPreview(null)
    } finally { setBusy(false) }
  }

  if (!on || !setting) return null
  const canEdit = setting.canEdit
  return (
    <Card className="mt-4" data-testid="data-retention">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Trash2 className="w-4 h-4 text-brand-600" aria-hidden="true" /> {tr('Delete old student data')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('How long to keep your notes and messages about students after they leave your school or graduate. Graduates are also taken off your list. Students keep their own account and hours. Nothing is deleted until you press Delete.')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={years} onChange={(e) => setYears(e.target.value)} disabled={!canEdit || busy} aria-label={tr('How long to keep it')}>
          <option value="keep">{tr('Keep everything')}</option>
          {Array.from({ length: (setting.max || 7) - (setting.min || 1) + 1 }, (_, i) => (setting.min || 1) + i).map((n) => (
            <option key={n} value={String(n)}>{n === 1 ? tr('1 year after they leave') : tr('{n} years after they leave', { n })}</option>
          ))}
        </select>
        {canEdit && <button type="button" className="btn-primary btn-sm" onClick={save} disabled={busy}>{busy ? tr('Saving…') : tr('Save')}</button>}
        {canEdit && setting.years && <button type="button" className="btn-ghost btn-sm" onClick={look} disabled={busy} data-no-success>{tr('See what would be deleted')}</button>}
      </div>
      {!canEdit && <p className="text-sm text-slate-500 mt-2">{tr('Only your school’s main account can change this.')}</p>}
      {preview && (
        <div className="mt-4">
          {preview.items.length === 0 ? (
            <p className="text-sm text-slate-500">{tr('Nothing to delete now or later.')}</p>
          ) : (
            <ul className="space-y-1 text-sm max-h-72 overflow-auto">
              {preview.items.map((i) => (
                <li key={i.studentId} className={i.due ? 'text-red-700 dark:text-red-300' : ''}>
                  {i.name} · {i.reason === 'graduated' ? tr('graduated') : tr('left')} {day(i.since)} · {tr('{notes} notes, {chats} message threads', { notes: i.notes, chats: i.chats })} · {i.due ? tr('can be deleted now') : tr('deleted from {date}', { date: day(i.deleteOn) })}
                </li>
              ))}
            </ul>
          )}
          {preview.dueCount > 0 && (
            <button type="button" className="btn-danger btn-sm mt-3" onClick={run} disabled={busy}>
              {busy ? tr('Deleting…') : tr('Delete the data about {n} students now', { n: preview.dueCount })}
            </button>
          )}
        </div>
      )}
      {msg && <p className="text-sm text-emerald-600 mt-2">{msg}</p>}
      {err && <p role="alert" className="text-sm text-red-600 mt-2">{err}</p>}
    </Card>
  )
}
