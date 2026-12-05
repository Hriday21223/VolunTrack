import { useEffect, useState } from 'react'
import { History, Mail, LogIn, ShieldCheck, LifeBuoy, Flag, UserRound, Baby } from 'lucide-react'
import { fmtDateTime } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

const KIND_ICON = { signin: LogIn, admin: ShieldCheck, help: LifeBuoy, report: Flag, account: UserRound, consent: Baby }

// What each email status means, in plain words, and how it looks.
const EMAIL_STATUS = {
  sent: ['Sent', 'Handed to our email service', 'text-earth-600 dark:text-earth-300'],
  delayed: ['Delayed', 'Their email provider asked us to try again later', 'text-amber-700 dark:text-amber-300'],
  delivered: ['Delivered', 'Reached their inbox (it may be in Spam or Promotions)', 'text-emerald-700 dark:text-emerald-300'],
  opened: ['Opened', 'They opened it', 'text-emerald-700 dark:text-emerald-300'],
  soft_bounce: ['Bounced (temporary)', 'Their mailbox was full or unavailable', 'text-amber-700 dark:text-amber-300'],
  hard_bounce: ['Bounced', 'This address doesn’t exist or refuses our email: check the spelling', 'text-red-600 dark:text-red-300'],
  blocked: ['Blocked', 'Their email provider blocked it', 'text-red-600 dark:text-red-300'],
  spam: ['Marked as spam', 'They marked an email from us as spam', 'text-red-600 dark:text-red-300'],
  unsubscribed: ['Unsubscribed', 'They unsubscribed', 'text-earth-600 dark:text-earth-300'],
  failed: ['Failed', 'Our email service refused it', 'text-red-600 dark:text-red-300'],
  not_sent: ['Not sent', '', 'text-red-600 dark:text-red-300'],
}

// Find a user (#1162): the account's timeline and the emails we tried to send
// it in the last 30 days, for "I never got my code".
export default function AccountHistory({ userId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let live = true
    fetch(`${apiUrl}/admin/users/${encodeURIComponent(userId)}/history`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load their history.'); return d })
      .then((d) => { if (live) setData(d) })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [userId])

  if (error) return <p className="text-sm text-red-600 dark:text-red-300 mt-4">{error}</p>
  if (!data) return <p className="text-xs text-earth-400 mt-4">Loading their history…</p>
  const events = showAll ? data.events : data.events.slice(0, 12)

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <section className="border-t border-earth-100 dark:border-earth-800 pt-4">
        <h4 className="text-sm font-semibold text-earth-800 dark:text-earth-200 flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5" aria-hidden="true" /> Emails to {data.emails.length ? 'this address' : 'them'}
        </h4>
        <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">
          The last 30 days. Codes are hidden.{data.emailEvents ? '' : ' Delivery and bounces show once the Brevo webhook is set up; until then this shows whether we sent it.'}
        </p>
        {data.emails.length === 0 ? (
          <p className="text-sm text-earth-500 dark:text-earth-400">We haven’t emailed this address in the last 30 days.</p>
        ) : (
          <ul className="space-y-2">
            {data.emails.map((e, i) => {
              const [label, hint, color] = EMAIL_STATUS[e.status] || [e.status, '', '']
              return (
                <li key={i} className="text-sm rounded-lg bg-earth-50 dark:bg-earth-800/50 p-2.5">
                  <p className="text-earth-900 dark:text-earth-100 break-words">{e.subject}</p>
                  <p className="text-xs mt-0.5">
                    <span className={`font-semibold ${color}`}>{label}</span>
                    <span className="text-earth-500 dark:text-earth-400"> · {fmtDateTime(e.at)}</span>
                  </p>
                  {(e.detail || hint) && <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">{e.detail || hint}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="border-t border-earth-100 dark:border-earth-800 pt-4">
        <h4 className="text-sm font-semibold text-earth-800 dark:text-earth-200 flex items-center gap-1.5">
          <History className="w-3.5 h-3.5" aria-hidden="true" /> Account history
        </h4>
        <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">Sign-ins on new devices, admins’ changes, help chats and reports. Newest first.</p>
        <ol className="space-y-2">
          {events.map((e, i) => {
            const Icon = KIND_ICON[e.kind] || UserRound
            return (
              <li key={i} className="flex gap-2 text-sm">
                <Icon className="w-3.5 h-3.5 mt-0.5 text-earth-400 shrink-0" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="text-earth-900 dark:text-earth-100">{e.text}</span>
                  <span className="block text-xs text-earth-500 dark:text-earth-400">{fmtDateTime(e.at)}{e.by ? ` · ${e.kind === 'admin' ? `by ${e.by}` : e.by}` : ''}</span>
                </span>
              </li>
            )
          })}
        </ol>
        {data.events.length > 12 && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs text-brand-600 hover:underline mt-2">
            {showAll ? 'Show less' : `Show all ${data.events.length}`}
          </button>
        )}
      </section>
    </div>
  )
}
