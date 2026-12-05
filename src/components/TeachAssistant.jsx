import { useCallback, useEffect, useRef, useState } from 'react'
import { Bot, Pencil, Trash2, Plus, Send } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// Teaching the help assistant (#1178), for our team (Admin → Help desk →
// Help answers) and for a school (its own students' assistant). Three ways:
//  - Try it: ask the assistant like a student would and see its answer. If
//    it's wrong or it doesn't know, teach it the right one there and then.
//  - Teach a new answer: a question and its answer, no chat needed.
//  - Edit or delete what it already learned.
// `base` is the API path after /api/help-desk: '/admin/answers' or
// '/school/answers'. `extra` = answers it also knows (our team's, for a
// school), used only for Try it.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const MAX_Q = 200
const MAX_A = 2000

async function call(path, options = {}) {
  const headers = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
  if (options.body) headers['Content-Type'] = 'application/json'
  const r = await fetch(`${apiUrl}/help-desk${path}`, { ...options, headers })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || tr('Something went wrong. Please try again.'))
  return d
}

function AnswerForm({ initial, onSave, onCancel, saveLabel }) {
  const [q, setQ] = useState(initial?.question || '')
  const [a, setA] = useState(initial?.answer || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { await onSave({ question: q.trim(), answer: a.trim() }) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="space-y-2 rounded-lg border border-brand-500/30 p-3">
      <label className="block text-xs font-medium">{tr('Question')}
        <input className="input w-full mt-1" value={q} maxLength={MAX_Q} onChange={(e) => setQ(e.target.value)} required placeholder={tr('For example: How do I log hours?')} />
      </label>
      <label className="block text-xs font-medium">{tr('Answer')}
        <textarea className="input w-full mt-1" rows={4} value={a} maxLength={MAX_A} onChange={(e) => setA(e.target.value)} required />
      </label>
      <p className="text-xs text-gray-500 dark:text-gray-400">{tr('The assistant gives this answer to anyone who asks something like the question. Write it for everyone: no names, emails or account details.')}</p>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      <div className="flex gap-2 justify-end">
        {onCancel && <button type="button" className="btn-ghost btn-sm" onClick={onCancel}>{tr('Cancel')}</button>}
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !q.trim() || !a.trim()}>{saveLabel}</button>
      </div>
    </form>
  )
}

export default function TeachAssistant({ base, extra = [], intro }) {
  const [answers, setAnswers] = useState(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(null) // null | { question, answer }
  const [editing, setEditing] = useState(null) // answer id
  const [notice, setNotice] = useState('')
  const [tryQ, setTryQ] = useState('')
  const [tried, setTried] = useState(null) // { question, result }
  const engineRef = useRef(null)

  const load = useCallback(() => call(base).then((d) => { setAnswers(d.answers); engineRef.current = null }).catch((e) => setError(e.message)), [base])
  useEffect(() => { load() }, [load])

  const engine = async () => {
    if (engineRef.current) return engineRef.current
    const [faq, search] = await Promise.all([import('@/lib/faqItems.js'), import('@/lib/helpAssistant.js')])
    const mine = (answers || []).map((x) => ({ q: x.question, a: x.answer }))
    engineRef.current = { index: search.buildIndex([...faq.FAQ_ITEMS, ...extra, ...mine]), ask: search.ask }
    return engineRef.current
  }

  const tryIt = async (e) => {
    e.preventDefault()
    const question = tryQ.trim()
    if (!question) return
    const en = await engine()
    setTried({ question, result: en.ask(en.index, question, { role: 'student' }) })
  }

  const add = async (f) => {
    await call(base, { method: 'POST', body: JSON.stringify(f) })
    setAdding(null); setTried(null); setTryQ('')
    setNotice(tr('Saved. The assistant gives this answer from now on.'))
    load()
  }
  const save = async (id, f) => {
    await call(`${base}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(f) })
    setEditing(null); setNotice(tr('Saved.')); load()
  }
  const remove = async (id) => {
    if (!window.confirm(tr('Delete this help answer? The assistant will stop giving it.'))) return
    try { await call(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() } catch (e) { setError(e.message) }
  }

  const top = tried?.result?.kind === 'answers' ? tried.result.answers[0] : null

  return (
    <div className="space-y-4">
      {intro && <p className="text-sm text-gray-600 dark:text-gray-400">{intro}</p>}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {notice && <p className="text-sm text-green-700 dark:text-green-400" role="status">{notice}</p>}

      <section className="rounded-lg bg-gray-50 dark:bg-white/5 p-3">
        <h4 className="text-sm font-semibold flex items-center gap-2 mb-2"><Bot className="w-4 h-4 text-brand-600" aria-hidden="true" />{tr('Try it: ask the assistant')}</h4>
        <form onSubmit={tryIt} className="flex gap-2">
          <label className="sr-only" htmlFor="teach-try">{tr('Ask a question')}</label>
          <input id="teach-try" className="input flex-1" value={tryQ} maxLength={MAX_Q} onChange={(e) => { setTryQ(e.target.value); setTried(null) }} placeholder={tr('Ask what a student would ask…')} />
          <button type="submit" className="btn-primary btn-sm" disabled={!tryQ.trim()} aria-label={tr('Ask')}><Send className="w-4 h-4" aria-hidden="true" /></button>
        </form>
        {tried && (
          <div className="mt-3 space-y-2 text-sm">
            {top ? (
              <div className="rounded-lg bg-white dark:bg-white/10 p-3">
                <p className="text-xs text-gray-500 mb-1">{tr('It would answer:')}</p>
                <p className="font-medium">{top.q}</p>
                <p className="whitespace-pre-line text-gray-700 dark:text-gray-200">{top.a}</p>
              </div>
            ) : (
              <p className="rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-900 dark:text-amber-100 p-3">{tr('It doesn’t know this yet.')}</p>
            )}
            <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding({ question: tried.question, answer: '' })}>
              <Plus className="w-4 h-4" aria-hidden="true" /> {top ? tr('Not right? Teach it a better answer') : tr('Teach it the answer')}
            </button>
          </div>
        )}
      </section>

      {adding ? (
        <AnswerForm key={adding.question} initial={adding} onSave={add} onCancel={() => setAdding(null)} saveLabel={tr('Teach the assistant')} />
      ) : (
        <button type="button" className="btn-primary btn-sm" onClick={() => { setAdding({ question: '', answer: '' }); setNotice('') }}>
          <Plus className="w-4 h-4" aria-hidden="true" /> {tr('Teach a new answer')}
        </button>
      )}

      {answers?.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{tr('Nothing taught yet. Ask it a question above, or teach a new answer.')}</p>}
      <ul className="space-y-2">
        {(answers || []).map((a) => (
          <li key={a.id} className="rounded-lg border border-gray-200 dark:border-white/10 p-3 text-sm">
            {editing === a.id ? (
              <AnswerForm initial={a} onSave={(f) => save(a.id, f)} onCancel={() => setEditing(null)} saveLabel={tr('Save')} />
            ) : (
              <>
                <div className="flex gap-1">
                  <p className="font-semibold flex-1">{a.question}</p>
                  <button type="button" onClick={() => setEditing(a.id)} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/10" aria-label={tr('Edit')}><Pencil className="w-4 h-4" aria-hidden="true" /></button>
                  <button type="button" onClick={() => remove(a.id)} className="p-1 rounded hover:bg-gray-100 dark:hover:bg-white/10" aria-label={tr('Delete')}><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                </div>
                <p className="whitespace-pre-line text-gray-700 dark:text-gray-200">{a.answer}</p>
                <p className="text-xs text-gray-500 mt-1">
                  {a.chat_id ? tr('Learned from a chat') : tr('Taught by hand')}
                  {a.created_by_name ? ` · ${a.created_by_name}` : ''}
                  {' · '}{new Date(a.updated_at || a.created_at).toLocaleDateString()}
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
