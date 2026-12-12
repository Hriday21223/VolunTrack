import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /parent-approval?token= (#1376): the page a parent opens from the under-13
// approval email. Opening it changes nothing; Approve or Decline does.
export default function ParentApproval() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [child, setChild] = useState(null) // { name, email, status }
  const [state, setState] = useState('loading') // loading | ask | approved | declined | gone | error
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!/^[a-f0-9]{64}$/.test(token)) { setState('gone'); return }
    fetch(`${apiUrl}/auth/parent-consent/info/${token}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (r.status === 404 || r.status === 400) { setState('gone'); return }
        if (!r.ok) throw new Error()
        setChild(d)
        setState(d.status === 'approved' ? 'approved' : 'ask')
      })
      .catch(() => { setState('error'); setError(tr('Something went wrong. Please try again later.')) })
  }, [token])

  const decide = async (choice) => {
    if (choice === 'decline' && !window.confirm(tr('Decline and delete {name}’s account? This can’t be undone.', { name: child?.name || '' }))) return
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/auth/parent-consent/${token}/${choice}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const d = await r.json().catch(() => ({}))
      if (d.gone) { setState('gone'); return }
      if (!r.ok) throw new Error()
      setState(choice === 'approve' ? 'approved' : 'declined')
    } catch { setError(tr('Something went wrong. Please try again later.')) } finally { setBusy(false) }
  }

  const name = child?.name || ''
  return (
    <div className="min-h-screen page-shell flex items-center justify-center p-4">
      <Card className="w-full max-w-md text-center">
        <BrandMark />
        {state === 'loading' && <p className="text-sm text-earth-400">{tr('Opening your link…')}</p>}

        {state === 'ask' && (
          <>
            <h1 className="font-display text-xl font-semibold mb-3 flex items-center justify-center gap-2"><ShieldCheck className="w-5 h-5 text-brand-600" aria-hidden="true" /> {tr('Approve a VolunTrack account?')}</h1>
            <div className="space-y-3 text-sm text-left text-earth-500 dark:text-earth-300">
              <p>{tr('{name} ({email}) signed up for VolunTrack and told us they are under 13. They named you as their parent or guardian.', { name, email: child.email })}</p>
              <p>{tr('If you approve, your child can sign in and log volunteer hours. VolunTrack stores the name, email, grade and hours they enter, and shares those hours with their school if they link one. No ads, and nothing is sold.')}</p>
              <p>{tr('If you decline, the account and everything in it is deleted now.')}</p>
              <p><Link to="/privacy?for=parent" className="text-brand-600 hover:underline">{tr('Read our Privacy Policy')}</Link></p>
            </div>
            <div className="mt-5 flex flex-col sm:flex-row gap-2">
              <button type="button" className="btn-primary flex-1" onClick={() => decide('approve')} disabled={busy}>{busy ? tr('Saving…') : tr('Approve')}</button>
              <button type="button" className="btn-ghost flex-1" onClick={() => decide('decline')} disabled={busy}>{tr('Decline and delete')}</button>
            </div>
          </>
        )}

        {state === 'approved' && (
          <>
            <h1 className="font-display text-xl font-semibold mb-2">{tr('Thank you')}</h1>
            <p className="text-sm text-earth-400">{tr('{name} can now sign in to VolunTrack. We’ve emailed you a link to your parent account, which is linked to theirs.', { name })}</p>
          </>
        )}
        {state === 'declined' && (
          <>
            <h1 className="font-display text-xl font-semibold mb-2">{tr('Request declined')}</h1>
            <p className="text-sm text-earth-400">{tr('The request was declined and the account has been deleted.')}</p>
          </>
        )}
        {state === 'gone' && (
          <p className="text-sm text-earth-400">{tr('This link is invalid or has expired. If the request was declined or left unanswered for 14 days, the account was deleted.')}</p>
        )}
        {error && <p className="text-sm text-red-500 mt-3" role="alert">{error}</p>}
        <Link to="/" className="inline-block mt-5 text-sm text-earth-400 hover:underline">{tr('Go to VolunTrack')}</Link>
      </Card>
    </div>
  )
}
