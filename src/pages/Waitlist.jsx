import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Mail, MailX } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { waitlistOpen } from '@/lib/waitlist.js'
import { useSeo } from '@/hooks/useSeo.js'
import { tr, language } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /waitlist (#1805, feature email_waitlist): no Instagram? Leave an email for
// VolunTrack launch news. /waitlist?leave=<id>&t=<sig> removes it (the button
// does, so a mail scanner can't). We never send anything from here.
export default function Waitlist() {
  useSeo({ title: 'Launch news by email', description: 'No Instagram? Get VolunTrack launch news by email.', path: '/waitlist' })
  const [params] = useSearchParams()
  const leave = { id: params.get('leave') || '', t: params.get('t') || '' }
  const [open, setOpen] = useState(null)
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // { leavePath } | 'left'

  useEffect(() => { waitlistOpen().then(setOpen) }, [])

  const post = async (path, body) => {
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/waitlist${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Could not save that. Please try again.'))
      return d
    } catch (e) {
      setError(e.message)
      return null
    } finally {
      setBusy(false)
    }
  }

  const join = async (e) => {
    e.preventDefault()
    const d = await post('', { email, language, turnstileToken: token })
    if (d) setDone({ leavePath: d.leavePath })
  }
  const remove = async () => { if (await post('/leave', leave)) setDone('left') }

  let body
  if (leave.id) {
    body = done === 'left'
      ? <p className="text-sm">{tr('Done. Your email is off the list and deleted.')}</p>
      : (
        <>
          <MailX className="w-8 h-8 mx-auto text-earth-400" aria-hidden="true" />
          <h1 className="mt-2 font-display font-semibold text-lg">{tr('Leave the launch news list?')}</h1>
          <p className="mt-2 text-sm text-earth-600 dark:text-earth-300">{tr('We’ll delete your email and won’t write to you.')}</p>
          {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
          <button type="button" disabled={busy} onClick={remove} className="btn-primary mt-5 w-full" data-no-success>{busy ? tr('Removing…') : tr('Remove my email')}</button>
        </>
      )
  } else if (open === null) {
    body = <p className="text-sm text-earth-500">{tr('Loading…')}</p>
  } else if (!open) {
    body = <p className="text-sm">{tr('The launch news list is closed right now.')} <Link to="/" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('Go to the home page')}</Link></p>
  } else if (done) {
    body = (
      <>
        <Mail className="w-8 h-8 mx-auto text-brand-600" aria-hidden="true" />
        <h1 className="mt-2 font-display font-semibold text-lg">{tr('You’re on the list')}</h1>
        <p className="mt-2 text-sm text-earth-600 dark:text-earth-300">{tr('We’ll email you when VolunTrack launches. Every email has a link to leave the list.')}</p>
        {done.leavePath && <p className="mt-3 text-xs text-earth-500">{tr('Changed your mind?')} <Link to={done.leavePath} className="underline">{tr('Remove my email')}</Link></p>}
      </>
    )
  } else {
    body = (
      <form onSubmit={join} className="text-left">
        <Mail className="w-8 h-8 mx-auto text-brand-600" aria-hidden="true" />
        <h1 className="mt-2 text-center font-display font-semibold text-lg">{tr('No Instagram? Get launch news by email')}</h1>
        <p className="mt-2 text-center text-sm text-earth-600 dark:text-earth-300">{tr('Leave your email and we’ll tell you when VolunTrack launches. Just your email, nothing else, and you can leave any time.')}</p>
        <label htmlFor="waitlist-email" className="label mt-4">{tr('Email')}</label>
        <input id="waitlist-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input w-full" />
        <Turnstile onVerify={setToken} action="waitlist" className="mt-3" />
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy || !email || (turnstileEnabled && !token)} className="btn-primary mt-4 w-full" data-no-success>{busy ? tr('Adding…') : tr('Tell me when it launches')}</button>
        <p className="hint mt-3">{tr('See our Privacy Policy for how we keep your email.')} <Link to="/privacy" className="underline">{tr('Privacy Policy')}</Link></p>
      </form>
    )
  }

  return (
    <div className="min-h-screen grid place-items-center p-4 bg-earth-50 dark:bg-[#08110c]">
      <Card className="w-full max-w-md text-center">
        <div className="flex justify-center mb-4"><BrandMark /></div>
        {body}
      </Card>
    </div>
  )
}
