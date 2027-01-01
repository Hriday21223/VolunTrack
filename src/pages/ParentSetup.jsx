import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { KeyRound } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /parent-setup?token= (#1099): the one-time link emailed when a parent
// approves their under-13 child's account. The parent account already exists
// and is linked to the child; this sets its password. The Terms and Privacy
// come at the first sign-in (LegalUpdateGate). /account-setup is the same page
// for a school or organization account made after a call (bookingAccount.js).
export default function ParentSetup() {
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const token = params.get('token') || ''
  const [email, setEmail] = useState('')
  const [parent, setParent] = useState(pathname === '/parent-setup')
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    if (!token) { setError(tr('This link is missing its code.')); return }
    fetch(`${apiUrl}/auth/parent-consent/setup/${encodeURIComponent(token)}`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error ? tr(d.error) : tr('Could not open the link.')); setEmail(d.email); setParent(d.parent !== false) })
      .catch((e) => setError(e.message))
  }, [token])

  const submit = async (e) => {
    e.preventDefault()
    if (password !== again) { setError(tr("The two passwords don't match.")); return }
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/auth/parent-consent/setup/${encodeURIComponent(token)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error ? tr(d.error) : tr('Could not set your password.'))
      setDone(true)
    } catch (e2) { setError(e2.message) } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen page-shell flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <BrandMark />
        <h1 className="font-display text-xl font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-5 h-5" aria-hidden="true" /> {parent ? tr('Set up your parent account') : tr('Set up your account')}</h1>
        {done ? (
          <>
            <p className="text-sm text-earth-400 mb-4">{tr('Your password is set. Sign in with {email}. The first time, you’ll review our Terms and Privacy Policy.').replace('{email}', email)}</p>
            <Link to="/login" className="btn-primary w-full">{tr('Sign in')}</Link>
          </>
        ) : email ? (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-sm text-earth-400">{tr('Choose a password for {email}. Use at least 8 characters.').replace('{email}', email)}</p>
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tr('New password')} autoComplete="new-password" aria-label={tr('New password')} />
            <PasswordInput value={again} onChange={(e) => setAgain(e.target.value)} placeholder={tr('Type it again')} autoComplete="new-password" aria-label={tr('Type it again')} />
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            <button type="submit" disabled={busy || password.length < 8 || !again} className="btn-primary w-full">{busy ? tr('Saving…') : tr('Save password')}</button>
          </form>
        ) : (
          <p className={`text-sm ${error ? 'text-red-500' : 'text-earth-400'}`} role={error ? 'alert' : undefined}>{error || tr('Opening your link…')}</p>
        )}
      </Card>
    </div>
  )
}
