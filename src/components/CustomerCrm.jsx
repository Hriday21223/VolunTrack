import { useCallback, useEffect, useState } from 'react'
import { NotebookPen, X, Trash2, Plus, PhoneCall } from 'lucide-react'
import { useCrm, reloadCrm, STAGE_STYLE, shortDay, dueState } from '@/lib/adminCrm.js'
import { TaskForm, TaskRow } from '@/components/AdminTasksPanel.jsx'
import CustomerTimeline from '@/components/CustomerTimeline.jsx'

// Notes, follow-ups and stage for one school or organization (#1266), on its
// card in Admin → Customers. The badge reads the shared summary; the dialog
// loads the customer's own notes and follow-ups.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
async function call(path, opts = {}) {
  const res = await fetch(`${apiUrl}/admin/customers${path}`, { headers: headers(), ...opts })
  if (res.status === 204) return {}
  const x = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(x.error || 'Something went wrong.')
  return x
}

/** Small badges on a card: stage, open follow-ups (red when overdue), last contact. */
export function CrmBadge({ kind, id }) {
  const crm = useCrm()
  const c = crm[kind]?.[id]
  if (!c) return null
  const overdue = c.nextDue && crm.today && c.nextDue < crm.today
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-[0.65rem]" data-testid="crm-badge">
      {c.stage && <span className={`rounded-full px-2 py-0.5 font-semibold ${STAGE_STYLE[c.stage] || ''}`}>{crm.stages?.[c.stage] || c.stage}</span>}
      {c.openFollowUps > 0 && <span className={`rounded-full px-2 py-0.5 ${overdue ? 'bg-red-500/15 text-red-400 font-semibold' : 'bg-earth-500/15 text-earth-300'}`}>{c.openFollowUps} follow-up{c.openFollowUps === 1 ? '' : 's'}{overdue ? ' · overdue' : c.nextDue ? ` · ${shortDay(c.nextDue)}` : ''}</span>}
      {c.lastContactOn && <span className="text-earth-500">Last contact {shortDay(c.lastContactOn)}</span>}
    </span>
  )
}

export function CrmButton({ onClick, kind, id }) {
  const crm = useCrm()
  const has = crm[kind]?.[id]?.notes > 0
  return (
    <button type="button" onClick={onClick} className={`p-2 ${has ? 'text-brand-400 hover:text-brand-300' : 'text-earth-400 hover:text-earth-300'}`} title="Notes, follow-ups and stage" data-testid="crm-open">
      <NotebookPen className="w-4 h-4" />
    </button>
  )
}

export function CrmDialog({ kind, id, onClose }) {
  const [d, setD] = useState(null)
  const [note, setNote] = useState('')
  const [contacted, setContacted] = useState(true)
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState(null)
  const load = useCallback(() => {
    call(`/${kind}/${encodeURIComponent(id)}`).then(setD).catch((e) => setMsg(e.message))
  }, [kind, id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const [version, setVersion] = useState(0)
  const changed = () => { load(); reloadCrm(); setVersion((v) => v + 1) }
  const run = async (fn) => { setMsg(null); try { await fn(); changed() } catch (e) { setMsg(e.message) } }
  const save = (patch) => run(() => call(`/${kind}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }))
  const addNote = (e) => {
    e.preventDefault()
    run(async () => { await call(`/${kind}/${encodeURIComponent(id)}/notes`, { method: 'POST', body: JSON.stringify({ body: note, contacted }) }); setNote('') })
  }
  const open = d ? d.followUps.filter((t) => !t.doneAt) : []
  const done = d ? d.followUps.filter((t) => t.doneAt) : []
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Customer notes" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-earth-900 border border-earth-200 dark:border-earth-700 p-5 space-y-5 my-8" data-testid="crm-dialog">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{d?.name || 'Loading…'}</h2>
            <p className="text-xs text-earth-500">{kind === 'school' ? 'School' : 'Organization'} · only admins see this</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-earth-400 hover:text-earth-200"><X className="w-5 h-5" /></button>
        </div>
        {msg && <p role="alert" className="text-sm text-red-500">{msg}</p>}
        {d && (
          <>
            <section className="flex flex-wrap items-end gap-3">
              <label className="text-xs">Stage
                <select className="input py-1 text-sm block" value={d.info.stage || ''} onChange={(e) => save({ stage: e.target.value || null })} data-testid="crm-stage">
                  <option value="">Not set</option>
                  {Object.entries(d.stages).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>
              <label className="text-xs">Last contact
                <input type="date" className="input py-1 text-sm block" max={d.today} value={d.info.lastContactOn || ''} onChange={(e) => save({ lastContactOn: e.target.value || null })} data-testid="crm-last-contact" />
              </label>
              <button type="button" className="btn-secondary btn-sm" onClick={() => save({ lastContactOn: d.today })} data-testid="crm-contacted-today"><PhoneCall className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Contacted today</button>
              <label className="text-xs inline-flex items-center gap-1.5" title="Emails 3 days before an unpaid invoice is due, on the day, and 7 days after">
                <input type="checkbox" checked={d.invoiceReminders} onChange={(e) => save({ invoiceReminders: e.target.checked })} data-testid="crm-invoice-reminders" />
                Email invoice reminders
              </label>
              {d.info.updatedBy && <span className="text-xs text-earth-500">Changed by {d.info.updatedBy} {shortDay(String(d.info.updatedAt).slice(0, 10))}</span>}
            </section>

            <section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-sm">Follow-ups{open.length ? ` (${open.length})` : ''}</h3>
                {!adding && <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(true)} data-testid="crm-add-followup"><Plus className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Add a follow-up</button>}
              </div>
              {adding && <div className="mb-2"><TaskForm admins={d.admins} me={d.me} fixedLink={{ kind, id }} onDone={() => { setAdding(false); changed() }} onCancel={() => setAdding(false)} /></div>}
              {open.length === 0 && !adding ? <p className="text-xs text-earth-500">Nothing planned. Add one, like “Call about renewal”, with a date and who does it.</p> : (
                <ul className="divide-y divide-earth-200 dark:divide-earth-800 rounded-xl border border-earth-200 dark:border-earth-700">
                  {open.map((t) => <TaskRow key={t.id} t={t} today={d.today} me={d.me} isMain={d.isMain} admins={d.admins} onChange={changed} showLink={false} />)}
                </ul>
              )}
              {done.length > 0 && <p className="text-xs text-earth-500 mt-1">{done.length} done recently: {done.slice(0, 3).map((t) => t.title).join(', ')}</p>}
              {open.some((t) => dueState(t, d.today) === 'overdue') && <p className="text-xs text-red-500 mt-1">Something here is overdue.</p>}
            </section>

            <section>
              <h3 className="font-semibold text-sm mb-2">Notes</h3>
              <form onSubmit={addNote} className="space-y-2 mb-3">
                <textarea className="input w-full text-sm" rows={3} maxLength={1000} required placeholder="What happened? (a call, an email, what they asked for…)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="New note" data-testid="crm-note" />
                <div className="flex items-center gap-3">
                  <button type="submit" className="btn-primary btn-sm" data-testid="crm-note-add">Add note</button>
                  <label className="text-xs inline-flex items-center gap-1"><input type="checkbox" checked={contacted} onChange={(e) => setContacted(e.target.checked)} />We talked today (sets last contact)</label>
                </div>
              </form>
              {d.notes.length === 0 ? <p className="text-xs text-earth-500">No notes yet.</p> : (
                <ul className="space-y-2" data-testid="crm-notes">
                  {d.notes.map((n) => (
                    <li key={n.id} className="rounded-lg border border-earth-200 dark:border-earth-700 p-2 text-sm">
                      <div className="flex items-center justify-between text-xs text-earth-500 mb-1">
                        <span>{n.author || 'Someone'} · {new Date(n.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                        {(d.isMain || n.authorId === d.me) && (
                          <button type="button" className="text-earth-400 hover:text-red-500" aria-label="Delete note" onClick={() => { if (window.confirm('Delete this note?')) run(() => call(`/notes/${n.id}`, { method: 'DELETE' })) }}><Trash2 className="w-3.5 h-3.5" /></button>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap">{n.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <CustomerTimeline kind={kind} id={id} version={version} />
          </>
        )}
      </div>
    </div>
  )
}
