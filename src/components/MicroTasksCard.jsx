import { useCallback, useEffect, useState } from 'react'
import { Timer } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi } from '@/lib/extrasApi.js'
import { tr } from '@/lib/i18n.js'

// Short online tasks (#1837, switch `micro_tasks`). A Task Maker gives an
// online task a time estimate and approves the proof volunteers send; the
// hours are logged as approved. Volunteers see their short tasks and send proof.
export default function MicroTasksCard() {
  const { user } = useAuth()
  return (
    <>
      {user?.role === 'volunteer' && <OrganizerSide />}
      {(user?.role === 'student' || user?.role === 'volunteer') && <JoinedSide />}
    </>
  )
}

function OrganizerSide() {
  const on = useFeature('micro_tasks')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => { const r = await extrasApi('/micro/organizer'); if (r.ok) setData(r.data) }, [])
  useEffect(() => { if (on) load() }, [on, load])
  if (!on || !data || (data.tasks.length === 0 && data.proofs.length === 0)) return null

  const setMinutes = async (id, minutes) => {
    setError('')
    const r = await extrasApi(`/micro/tasks/${encodeURIComponent(id)}`, { method: 'PUT', body: { minutes: minutes === '' ? null : Number(minutes) } })
    if (!r.ok) setError(r.data.error || tr('Could not save that.'))
    load()
  }
  const decide = async (id, approve) => {
    await extrasApi(`/micro/proofs/${encodeURIComponent(id)}/decide`, { method: 'POST', body: { approve } })
    load()
  }

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Timer className="w-4 h-4 text-brand-600" />{' '}{tr('Short online tasks')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Give an online task a time estimate. Volunteers send proof, and approving it logs their hours.')}</p>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
      <ul className="mt-3 space-y-2">
        {data.tasks.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{t.title} · {t.date}</span>
            <select className="input w-36 py-1 text-sm" aria-label={tr('Time estimate')} value={t.minutes ?? ''} onChange={(e) => setMinutes(t.id, e.target.value)}>
              <option value="">{tr('Not a short task')}</option>
              {[10, 15, 20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{tr('{n} minutes', { n: m })}</option>)}
            </select>
          </li>
        ))}
      </ul>
      {data.proofs.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold">{tr('Proof to check')}</p>
          {data.proofs.map((p) => (
            <div key={p.id} className="rounded-xl border border-earth-200 dark:border-earth-700 p-3 text-sm">
              <p className="font-medium">{p.volunteer} · {p.taskTitle}</p>
              <p className="whitespace-pre-line mt-1">{p.note}</p>
              {p.link && <a href={p.link} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-500 hover:underline break-all text-xs">{p.link}</a>}
              <div className="flex gap-2 mt-2">
                <button type="button" className="btn-primary btn-sm" onClick={() => decide(p.id, true)}>{tr('Approve hours')}</button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => decide(p.id, false)}>{tr('Send back')}</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function JoinedSide() {
  const [tasks, setTasks] = useState([])
  const load = useCallback(async () => { const r = await extrasApi('/micro/joined'); if (r.ok) setTasks(r.data.tasks || []) }, [])
  useEffect(() => { load() }, [load])
  if (tasks.length === 0) return null
  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Timer className="w-4 h-4 text-brand-600" />{' '}{tr('Your short online tasks')}</h3>
      <div className="mt-3 space-y-3">
        {tasks.map((t) => <ProofForm key={t.id} task={t} onSent={load} />)}
      </div>
    </Card>
  )
}

function ProofForm({ task, onSent }) {
  const [note, setNote] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await extrasApi(`/micro/tasks/${encodeURIComponent(task.id)}/proof`, { method: 'POST', body: { note, link } })
    setBusy(false)
    if (!r.ok) { setError(r.data.error || tr('Could not send your proof.')); return }
    setNote(''); setLink(''); onSent()
  }
  const status = task.proofStatus
  return (
    <div className="rounded-xl border border-earth-200 dark:border-earth-700 p-3 text-sm">
      <p className="font-medium">{task.title}</p>
      <p className="text-xs text-earth-500">{tr('About {n} minutes', { n: task.minutes })}{task.by ? ` · ${task.by}` : ''}</p>
      {status === 'approved' && <p className="text-emerald-500 mt-1">{tr('Approved. The hours are in your log.')}</p>}
      {status === 'pending' && <p className="text-earth-500 mt-1">{tr('Proof sent. Waiting for the Task Maker.')}</p>}
      {(status == null || status === 'rejected') && (
        <form onSubmit={send} className="mt-2 space-y-2">
          {status === 'rejected' && <p className="text-amber-500">{tr('Your proof was sent back. You can send it again.')}</p>}
          <textarea className="input" rows={2} maxLength={1000} placeholder={tr('What did you do?')} value={note} onChange={(e) => setNote(e.target.value)} required />
          <input className="input" type="url" maxLength={500} placeholder={tr('Link to your work (optional, https://)')} value={link} onChange={(e) => setLink(e.target.value)} />
          {error && <p role="alert" className="text-red-500">{error}</p>}
          <button className="btn-primary btn-sm" disabled={busy}>{busy ? tr('Sending…') : tr('Send proof')}</button>
        </form>
      )}
    </div>
  )
}
