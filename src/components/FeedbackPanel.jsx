import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bug, Lightbulb, Check, X, ExternalLink, RotateCcw, MessageSquare, Pencil, Sparkles } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

function authHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
}

const FILTERS = [
  ['pending', 'Waiting for approval'],
  ['approved', 'Open'],
  ['fixed', 'Fixed'],
  ['declined', 'Declined'],
  ['all', 'All'],
]

const STATUS_LABEL = { pending: 'Waiting for approval', approved: 'Open · public', fixed: 'Fixed · public', declined: 'Declined' }
const STATUS_STYLE = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  approved: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  fixed: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  declined: 'bg-earth-100 text-earth-600 dark:bg-earth-800 dark:text-earth-300',
}

// A starting title from the sender's message: its first line, trimmed. The
// admin is expected to rewrite it, since it goes on a public page and GitHub.
function suggestTitle(message) {
  const first = String(message || '').split('\n').map((l) => l.trim()).find(Boolean) || ''
  return first.length > 100 ? `${first.slice(0, 97)}…` : first
}

// Admin → Bugs & requests (#1065): Contact messages with the topic "Bug
// report" or "Feature request". Approving one publishes the admin's own title
// and summary on /status/incidents and files a GitHub issue; the sender's
// name, email and words stay here.
export default function FeedbackPanel() {
  const [items, setItems] = useState(null)
  const [issueFiling, setIssueFiling] = useState(true)
  const [aiDraft, setAiDraft] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [filter, setFilter] = useState('pending')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null) // { id, title, summary, mode: 'approve' | 'edit' }
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/contact/admin/feedback`, { headers: authHeaders() })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not load bug reports and requests.')
      setItems(data.items || [])
      setIssueFiling(data.issueFiling !== false)
      setAiDraft(Boolean(data.aiDraft))
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const call = async (id, path, init, done) => {
    setBusy(id)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`${apiUrl}/contact/admin/feedback/${encodeURIComponent(id)}${path}`, { headers: authHeaders(), ...init })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Something went wrong.')
      done?.(data)
      setEditing(null)
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }

  // Fills the form with an AI-written title and summary to check and edit.
  const writeWithAi = async () => {
    const id = editing.id
    setDrafting(true)
    setError('')
    try {
      const res = await fetch(`${apiUrl}/contact/admin/feedback/${encodeURIComponent(id)}/ai-draft`, { method: 'POST', headers: authHeaders() })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Couldn't get an AI draft.")
      setEditing((e) => (e && e.id === id ? { ...e, title: data.title, summary: data.summary, ai: true } : e))
    } catch (e) {
      setError(e.message)
    } finally {
      setDrafting(false)
    }
  }

  const save = () => {
    const body = JSON.stringify({ title: editing.title, summary: editing.summary })
    if (editing.mode === 'approve') {
      call(editing.id, '/approve', { method: 'POST', body }, (d) => {
        setNotice(d.issueFiled
          ? 'Approved. It\'s on the status page and a GitHub issue was filed.'
          : issueFiling
            ? 'Approved and on the status page, but the GitHub issue could not be filed. Check the server log.'
            : 'Approved and on the status page. No GitHub issue: GITHUB_ISSUE_TOKEN and GITHUB_ISSUE_REPO aren\'t set.')
      })
    } else {
      call(editing.id, '', { method: 'PATCH', body })
    }
  }

  if (items === null) {
    return <Card><p className="text-center text-earth-400 py-8">{error || 'Loading…'}</p></Card>
  }

  const counts = Object.fromEntries(FILTERS.map(([f]) => [f, f === 'all' ? items.length : items.filter((i) => i.status === f).length]))
  const shown = filter === 'all' ? items : items.filter((i) => i.status === filter)

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-earth-600 dark:text-earth-300">
          Contact messages with the topic <strong>Bug report</strong> or <strong>Feature request</strong> land here (and in the Inbox, for replies).
          Nothing is public until you approve it. Approving puts <em>your</em> title and summary on the{' '}
          <Link to="/status/incidents" className="text-brand-700 dark:text-brand-300 hover:underline">status page</Link> and files a GitHub issue.
          The sender's name, email and message are never shared. Closing the GitHub issue marks it fixed.
        </p>
        {!issueFiling && (
          <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">GitHub issue filing is off until GITHUB_ISSUE_TOKEN and GITHUB_ISSUE_REPO are set on the server.</p>
        )}
        <div className="flex flex-wrap gap-2 mt-4" role="tablist" aria-label="Filter by status">
          {FILTERS.map(([f, label]) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`}>
              {label} <span className="ml-1 opacity-70">{counts[f]}</span>
            </button>
          ))}
        </div>
      </Card>

      {error && <Card><p role="alert" className="text-sm text-red-600">{error}</p></Card>}
      {notice && <Card><p role="status" className="text-sm text-green-700 dark:text-green-300">{notice}</p></Card>}

      {shown.length === 0 ? (
        <Card>
          <div className="text-center py-10 text-earth-500">
            <Bug className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <p className="font-medium text-earth-900 dark:text-earth-100">Nothing here</p>
            <p className="text-sm mt-1">{filter === 'pending' ? 'No bug reports or feature requests are waiting for approval.' : 'None with this status.'}</p>
          </div>
        </Card>
      ) : shown.map((item) => {
        const isBug = item.kind === 'bug'
        const isEditing = editing?.id === item.id
        return (
          <Card key={item.id}>
            <div className="flex items-start gap-3">
              {isBug ? <Bug className="w-5 h-5 text-red-500 shrink-0 mt-0.5" /> : <Lightbulb className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-earth-900 dark:text-earth-100">{isBug ? 'Bug report' : 'Feature request'}</span>
                  <span className={`text-[0.6875rem] font-semibold px-1.5 py-0.5 rounded ${STATUS_STYLE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
                  <span className="text-xs text-earth-500">{new Date(item.createdAt).toLocaleString()}</span>
                </div>
                <p className="text-xs text-earth-500 mt-1">
                  From {item.name || 'unknown'}{item.email ? ` · ${item.email}` : ''}{' · '}
                  <Link to={`/admin/inbox?thread=${encodeURIComponent(item.threadId)}`} className="text-brand-700 dark:text-brand-300 hover:underline inline-flex items-center gap-0.5">
                    <MessageSquare className="w-3 h-3" /> Open in Inbox
                  </Link>
                </p>
                {item.message ? (
                  <p className="text-sm text-earth-700 dark:text-earth-200 mt-2 whitespace-pre-wrap break-words">{item.message}</p>
                ) : (
                  <p className="text-sm text-earth-400 mt-2 italic">The conversation was deleted from the Inbox.</p>
                )}

                {item.title && !isEditing && (
                  <div className="mt-3 rounded-lg border border-earth-200 dark:border-earth-700 p-3">
                    <p className="text-[0.6875rem] uppercase tracking-wider text-earth-400 font-semibold">Shown publicly</p>
                    <p className="font-medium text-earth-900 dark:text-earth-100">{item.title}</p>
                    {item.summary && <p className="text-sm text-earth-600 dark:text-earth-300 whitespace-pre-wrap">{item.summary}</p>}
                    {item.issueUrl && (
                      <a href={item.issueUrl} target="_blank" rel="noreferrer" className="text-xs text-brand-700 dark:text-brand-300 hover:underline inline-flex items-center gap-1 mt-1">
                        GitHub issue <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}

                {isEditing && (
                  <div className="mt-3 space-y-2">
                    <div>
                      <label className="label" htmlFor={`fb-title-${item.id}`}>Public title</label>
                      <input id={`fb-title-${item.id}`} className="input" maxLength={120} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder={isBug ? 'e.g. Map doesn\'t load on Log Hours' : 'e.g. Dark mode for the flyer'} />
                    </div>
                    <div>
                      <label className="label" htmlFor={`fb-summary-${item.id}`}>Public summary (optional)</label>
                      <textarea id={`fb-summary-${item.id}`} className="input min-h-[80px]" maxLength={1000} value={editing.summary} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} placeholder="A sentence or two in your own words. No names or emails." />
                    </div>
                    {aiDraft && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <button type="button" className="btn-ghost btn-sm" disabled={drafting} onClick={writeWithAi}>
                          <Sparkles className="w-3.5 h-3.5 mr-1" /> {drafting ? 'Writing…' : editing.ai ? 'Write it again with AI' : 'Write it with AI'}
                        </button>
                        {editing.ai && <span className="text-xs text-amber-700 dark:text-amber-300">AI-written. Read it and fix anything wrong before approving.</span>}
                      </div>
                    )}
                    <p className="text-xs text-earth-500">This goes on the public status page{editing.mode === 'approve' && issueFiling ? ' and in a public GitHub issue' : ''}. Don't include the sender's name, email or anything private.</p>
                    <div className="flex gap-2">
                      <button className="btn-primary btn-sm" disabled={busy === item.id || editing.title.trim().length < 3} onClick={save}>
                        <Check className="w-3.5 h-3.5 mr-1" /> {editing.mode === 'approve' ? (issueFiling ? 'Approve & file issue' : 'Approve') : 'Save'}
                      </button>
                      <button className="btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                )}

                {!isEditing && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {(item.status === 'pending' || item.status === 'declined') && (
                      <button className="btn-primary btn-sm" disabled={busy === item.id} onClick={() => setEditing({ id: item.id, mode: 'approve', title: item.title || suggestTitle(item.message), summary: item.summary || '' })}>
                        <Check className="w-3.5 h-3.5 mr-1" /> Approve…
                      </button>
                    )}
                    {item.status === 'pending' && (
                      <button className="btn-ghost btn-sm" disabled={busy === item.id} onClick={() => call(item.id, '/decline', { method: 'POST' })}>
                        <X className="w-3.5 h-3.5 mr-1" /> Decline
                      </button>
                    )}
                    {item.status === 'approved' && (
                      <button className="btn-primary btn-sm" disabled={busy === item.id} onClick={() => call(item.id, '/status', { method: 'POST', body: JSON.stringify({ status: 'fixed' }) })}>
                        <Check className="w-3.5 h-3.5 mr-1" /> Mark fixed
                      </button>
                    )}
                    {item.status === 'fixed' && (
                      <button className="btn-ghost btn-sm" disabled={busy === item.id} onClick={() => call(item.id, '/status', { method: 'POST', body: JSON.stringify({ status: 'approved' }) })}>
                        <RotateCcw className="w-3.5 h-3.5 mr-1" /> Open again
                      </button>
                    )}
                    {(item.status === 'approved' || item.status === 'fixed') && (
                      <button className="btn-ghost btn-sm" disabled={busy === item.id} onClick={() => setEditing({ id: item.id, mode: 'edit', title: item.title || '', summary: item.summary || '' })}>
                        <Pencil className="w-3.5 h-3.5 mr-1" /> Edit public text
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}
