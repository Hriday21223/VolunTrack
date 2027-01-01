import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, UserPlus } from 'lucide-react'

// "They said yes" on a booked call (server/bookingAccount.js): makes the
// account from what they typed when booking and emails them one link to choose
// a password. English, like the rest of the admin panel.
const apiUrl = import.meta.env.VITE_API_URL || '/api'

export default function BookingAccount({ meetingId, booking, withName, onBooking }) {
  const [asking, setAsking] = useState(false)
  const [plan, setPlan] = useState('school')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const org = booking.kind === 'org'
  const made = booking.account

  const make = async () => {
    setBusy(true); setError(''); setSaid('')
    try {
      const r = await fetch(`${apiUrl}/admin/meetings/${encodeURIComponent(meetingId)}/account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ plan: org ? undefined : plan }),
      })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(x.error || 'Could not make the account.')
      setAsking(false)
      if (x.booking) onBooking(x.booking)
      if (x.emailSent) setSaid(`Link sent to ${booking.email}. It lasts 3 days.`)
      else setError('The account is made, but the email didn’t go out. Press Send a new link.')
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="mt-3 pt-3 border-t border-earth-200 dark:border-white/10" data-testid="booking-account">
      {made ? (
        <>
          <p className="flex items-center gap-1.5 font-medium"><CheckCircle2 className="w-4 h-4 text-brand-600" aria-hidden="true" /> {withName} has an account</p>
          <p className="text-earth-500">{made.ready ? 'They chose their password, so they can sign in.' : 'Waiting for them to choose a password.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link className="btn-secondary btn-sm" to={made.orgId ? `/admin/organizations?crm=${made.orgId}` : `/admin/schools?crm=${made.schoolId}`}>Open their account</Link>
            {!made.ready && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={make}>{busy ? 'Sending…' : 'Send a new link'}</button>}
          </div>
        </>
      ) : !asking ? (
        <button type="button" className="btn-primary btn-sm" onClick={() => { setError(''); setAsking(true) }}><UserPlus className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> They said yes: make their account</button>
      ) : (
        <div className="space-y-2">
          <p>This makes an account for <strong>{withName}</strong> and emails <strong className="break-all">{booking.email}</strong> a link to choose a password. The link lasts 3 days.</p>
          {!org && (
            <fieldset className="space-y-1">
              <legend className="font-medium">Plan</legend>
              <label className="flex items-center gap-2"><input type="radio" name="account-plan" checked={plan === 'school'} onChange={() => setPlan('school')} /> School plan (opens once it’s marked paid)</label>
              <label className="flex items-center gap-2"><input type="radio" name="account-plan" checked={plan === 'club'} onChange={() => setPlan('club')} /> Free club (up to 50 students, opens right away)</label>
            </fieldset>
          )}
          {org && <p className="text-earth-500">The organization opens, and can add its schools, once it’s marked paid.</p>}
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={make}>{busy ? 'Making the account…' : 'Make the account'}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setAsking(false); setError('') }}>Not now</button>
          </div>
        </div>
      )}
      {said && <p role="status" className="mt-2 text-brand-700 dark:text-brand-300">{said}</p>}
      {error && <p role="alert" className="mt-2 text-red-600">{error}</p>}
    </div>
  )
}
