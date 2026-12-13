import { useState } from 'react'
import { HeartHandshake, Check } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { fmtDate } from '@/utils/date.js'
import { volunteerWithUrl } from '@/lib/volunteerWith.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// The student's personal invite code (#493), fetched once per page load.
let codePromise = null
function myInviteCode() {
  if (!codePromise) {
    const token = localStorage.getItem('voluntrack:auth_token')
    codePromise = fetch(`${apiUrl}/invites/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok || !d.code) throw new Error(d.error || tr('Something went wrong. Try again.'))
        return d.code
      })
      .catch((e) => { codePromise = null; throw e })
  }
  return codePromise
}

// "Volunteer with me" (#1445) on a task the student is going to: their own
// link to it, sent with the phone's share sheet or copied. Friends who open
// it see the student's first name and the task and can sign up for it; the
// organizer sees they came together. Not for under-13s (no invite link).
export default function VolunteerWithMe({ task, className = '' }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const share = async (e) => {
    e.stopPropagation()
    setBusy(true)
    setNote('')
    setError('')
    try {
      const url = volunteerWithUrl(await myInviteCode(), task.id)
      const text = tr("I'm volunteering at {title} on {date}. Come with me!", { title: task.title, date: fmtDate(String(task.date).slice(0, 10)) })
      if (navigator.share) {
        try {
          await navigator.share({ title: task.title, text, url })
          return
        } catch (err) {
          if (err?.name === 'AbortError') return
          // No share sheet here after all: copy instead.
        }
      }
      try {
        await navigator.clipboard.writeText(`${text} ${url}`)
        setNote(tr('Link copied. Send it to a friend!'))
      } catch {
        setNote(tr('Could not copy. Here is the link: {url}', { url }))
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className} onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={share} disabled={busy} className="btn-secondary btn-sm">
        <HeartHandshake className="w-4 h-4" aria-hidden="true" />{' '}{busy ? tr('Loading…') : tr('Volunteer with me link')}
      </button>
      {note && <p className="text-xs text-emerald-500 mt-1 flex items-center gap-1 break-all" role="status"><Check className="w-3.5 h-3.5 shrink-0" />{note}</p>}
      {error && <p className="text-xs text-red-400 mt-1" role="alert">{error}</p>}
    </div>
  )
}
