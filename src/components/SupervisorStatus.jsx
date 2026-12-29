import { CheckCircle2, Clock, AlertTriangle, Eye } from 'lucide-react'
import { fmtHours } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// Whether VolunTrack's email reached the supervisor (#1795). The server
// reads its email log and Brevo's delivery reports for the entry's status
// handle; useData keeps the answer on the entry (supervisorEmailState,
// supervisorSentTo = the address masked, for entries pulled to another
// device, which have no supervisor email). Nothing shows when the server
// doesn't know (a link the student sent themselves, or an old request).
export function SupervisorEmailStatus({ log, className = '' }) {
  const state = log?.supervisorEmailState
  if (!log || log.verificationStatus !== 'pending' || !state) return null
  const email = log.supervisorEmail || log.supervisorSentTo || tr('your supervisor')
  const look = {
    delivered: { Icon: CheckCircle2, cls: 'text-brand-700 dark:text-brand-300', text: tr('Email delivered to {email}. Now it’s up to them to open it.', { email }) },
    sent: { Icon: Clock, cls: 'text-earth-500 dark:text-earth-400', text: tr('Email sent to {email}. We’ll show here when their inbox confirms it arrived.', { email }) },
    delayed: { Icon: Clock, cls: 'text-amber-700 dark:text-amber-300', text: tr('Their email server hasn’t taken it yet. It keeps trying for a while. If nothing changes in a day, check the address.') },
    bounced: { Icon: AlertTriangle, cls: 'text-red-600 dark:text-red-400', text: tr('The email to {email} bounced: that address didn’t accept it. It may have a typo. Fix it and send a new link.', { email }) },
    spam: { Icon: AlertTriangle, cls: 'text-amber-700 dark:text-amber-300', text: tr('It reached {email}, but it was marked as spam. Ask them to look in their spam folder, or send a new link.', { email }) },
    not_sent: { Icon: AlertTriangle, cls: 'text-amber-700 dark:text-amber-300', text: tr('The email wasn’t sent. Send a new link.') },
  }[state]
  if (!look) return null
  const { Icon, cls, text } = look
  return (
    <p role={state === 'bounced' ? 'alert' : 'status'} className={`text-xs flex items-start gap-1.5 ${cls} ${className}`}>
      <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}

// What the supervisor gets (#1795): the email server.js sends from
// /api/notify-supervisor, drawn here so the student can check the name,
// hours and activity before saving. The email itself is in English.
export function SupervisorPreview({ studentName, supervisorName, hours, activity, className = '' }) {
  const hoursText = Number(hours) > 0 ? String(Math.round(Number(hours) * 100) / 100) : '…'
  return (
    <details className={`group rounded-xl border border-earth-200 dark:border-[#1f2e25] ${className}`}>
      <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium text-brand-700 dark:text-brand-300 flex items-center gap-1.5">
        <Eye className="w-4 h-4" aria-hidden="true" /> {tr('See what your supervisor gets')}
      </summary>
      <div className="px-3 pb-3 space-y-2">
        <div className="rounded-lg bg-white text-earth-800 p-3 text-sm shadow-sm" lang="en">
          <p className="text-xs text-earth-500 mb-2"><span className="font-semibold">{tr('Subject')}:</span> You were listed as a supervisor on VolunTrack</p>
          <p>{supervisorName?.trim() ? `Hi ${supervisorName.trim()},` : 'Hi,'}</p>
          <p className="mt-2">
            <strong>{studentName || tr('Your name')}</strong> logged <strong>{hoursText}</strong> hour(s) for “{activity?.trim() || '…'}” and listed you as their supervisor on VolunTrack.
          </p>
          <span className="inline-block mt-3 rounded-lg bg-[#3f8344] px-4 py-2 text-white font-semibold">Review these hours</span>
        </div>
        <p className="text-xs text-earth-500 dark:text-earth-400">
          {tr('The link opens your entry ({hours}). To approve, they type their name, tick a box and sign. They can also say no, or tell us it isn’t them. The email is in English.', { hours: Number(hours) > 0 ? fmtHours(Number(hours)) : '…' })}
        </p>
      </div>
    </details>
  )
}
