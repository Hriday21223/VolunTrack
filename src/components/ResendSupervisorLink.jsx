import { useState } from 'react'
import { Send } from 'lucide-react'
import { useData } from '@/hooks/useData.jsx'
import { notifySupervisor } from '@/lib/supervisorNotify.js'
import { tr } from '@/lib/i18n.js'

const looksLikeEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim())

// "Send a new link" (#1512) for an entry still waiting for its supervisor:
// the first email may be lost, or the link expired after 60 days (#1508).
// The student can fix the supervisor's email or name first; the entry is
// updated with what they send (`onSent` lets an open form follow). The server
// replaces the old link, so only the new one works, and it gets its own
// weekly reminders.
export default function ResendSupervisorLink({ log, className = '', onSent }) {
  const { editLog } = useData()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [state, setState] = useState('idle') // idle | sending | sent | failed | bad
  const [sentTo, setSentTo] = useState('')
  // A log pulled to another device has no supervisor email (the server keeps
  // only a hash), so the box starts empty there. Not for event entries, which
  // the organizer signs on My Tasks.
  if (!log || log.verificationStatus !== 'pending' || !log.serverId || log.taskId) return null

  const start = () => { setEmail(log.supervisorEmail || ''); setName(log.supervisorName || ''); setState('idle'); setOpen(true) }

  const send = async (e) => {
    e.preventDefault()
    const to = email.trim()
    if (!looksLikeEmail(to)) { setState('bad'); return }
    setState('sending')
    const result = await notifySupervisor({ supervisorEmail: to, supervisorName: name.trim(), hours: log.hours, activity: log.activity, logId: log.serverId })
    if (result?.ok && result.statusToken) {
      const patch = { supervisorEmail: to, supervisorName: name.trim(), verificationStatus: 'pending', verificationToken: result.statusToken, linkExpired: false, wrongPerson: false }
      editLog(log.id, patch)
      onSent?.(patch)
      setSentTo(to)
      setState('sent')
      setOpen(false)
    } else setState('failed')
  }

  if (state === 'sent') {
    return <p className={`text-xs text-brand-700 dark:text-brand-300 font-medium ${className}`}>{tr('New link sent to {email}.', { email: sentTo })}</p>
  }

  return (
    <div className={`text-xs ${className}`}>
      {!open && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {log.wrongPerson
            ? <span className="text-amber-700 dark:text-amber-300">{tr('Your supervisor said this isn’t them. Fix the email and send a new link.')}</span>
            : log.linkExpired && <span className="text-amber-700 dark:text-amber-300">{tr('The link to your supervisor expired.')}</span>}
          <button type="button" className="inline-flex items-center gap-1 font-medium text-brand-700 dark:text-brand-300 hover:underline" onClick={start}>
            <Send className="w-3 h-3" aria-hidden="true" /> {tr('Send a new link')}
          </button>
        </div>
      )}
      {open && (
        <form onSubmit={send} className="mt-1 rounded-xl border border-earth-200 dark:border-[#1f2e25] p-2.5 space-y-2 max-w-md">
          <p className="text-earth-500 dark:text-earth-400">{tr('Check your supervisor’s email. If it changed, fix it here and your entry is updated too.')}</p>
          <input className="input text-sm" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr('Supervisor email')} aria-label={tr('Supervisor email')} required />
          <input className="input text-sm" value={name} onChange={(e) => setName(e.target.value)} placeholder={tr('Supervisor name')} aria-label={tr('Supervisor name')} />
          <div className="flex gap-2">
            <button type="submit" className="btn-primary btn-sm" disabled={state === 'sending'}>{state === 'sending' ? tr('Sending…') : tr('Send a new link')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>{tr('Cancel')}</button>
          </div>
          {state === 'bad' && <p className="text-red-600 dark:text-red-400">{tr('Enter a valid email address.')}</p>}
          {state === 'failed' && <p className="text-red-600 dark:text-red-400">{tr('Couldn’t send it. Check you’re online and try again.')}</p>}
        </form>
      )}
    </div>
  )
}
