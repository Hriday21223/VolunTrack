import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Images } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import PictureKeySteps from '@/components/PictureKeySteps.jsx'
import PictureKeySummary from '@/components/PictureKeySummary.jsx'
import { KEY_LENGTH, newSteps } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /picture-key-reset?token= : the one-time link our team sends after the
// person read out the PIN we emailed (server/pictureKeyReset.js). Pick a new
// picture key twice, type the password, done.
export default function PictureKeyReset() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [info, setInfo] = useState(null) // { name, needsPassword }
  const [error, setError] = useState('')
  const [first, setFirst] = useState([])
  const [again, setAgain] = useState([])
  const [step, setStep] = useState('pick') // pick | confirm | done
  const [steps, setSteps] = useState(() => newSteps())
  const [tryN, setTryN] = useState(0)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    fetch(`${apiUrl}/auth/picture-key/reset/${encodeURIComponent(token)}`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!live) return; if (r.ok) setInfo(d); else setError(d.error || tr('This link has expired or was already used. Ask us for a new one.')) })
      .catch(() => live && setError(tr('Something went wrong. Please try again.')))
    return () => { live = false }
  }, [token])

  const matches = again.length === KEY_LENGTH && again.every((p, i) => p === first[i])
  const save = async (e) => {
    e.preventDefault()
    if (!matches) return
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/auth/picture-key/reset`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, picks: first, sets: steps, password }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Could not save the picture key.'))
      setStep('done')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen page-shell flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <BrandMark className="mb-4" />
        <h1 className="font-display text-xl font-semibold mb-2 flex items-center gap-2"><Images className="w-5 h-5" aria-hidden="true" /> {tr('Pick a new picture key')}</h1>
        {!info ? (
          <p className={`text-sm ${error ? 'text-red-500' : 'text-earth-400'}`} role={error ? 'alert' : undefined}>{error || tr('Opening your link…')}</p>
        ) : step === 'done' ? (
          <>
            <p className="text-sm text-earth-400">{tr('Your new picture key is saved. Use it the next time you sign in.')}</p>
            {first.length > 0 && <PictureKeySummary picks={first} onDone={() => setFirst([])} />}
            <Link to="/login" className="btn-secondary w-full mt-4">{tr('Sign in')}</Link>
          </>
        ) : step === 'pick' ? (
          <div className="space-y-3">
            <p className="text-sm font-medium text-center">{tr('Pick one picture in each step. Remember them.')}</p>
            <PictureKeySteps sets={steps} onDone={(p) => { setFirst(p); setAgain([]); setStep('confirm') }} />
          </div>
        ) : (
          <form onSubmit={save} className="space-y-3">
            {again.length < KEY_LENGTH ? (
              <>
                <p className="text-sm font-medium text-center">{tr('Now tap the same pictures again.')}</p>
                <PictureKeySteps key={tryN} sets={steps} shuffle onDone={setAgain} disabled={busy} />
              </>
            ) : matches ? (
              <p className="text-sm text-brand-600 dark:text-brand-300 text-center" role="status">{tr('They match.')}</p>
            ) : (
              <div className="text-center space-y-2">
                <p className="text-sm text-red-500" role="alert">{tr('Those aren’t the same pictures. Try again.')}</p>
                <button type="button" className="btn-secondary btn-sm" onClick={() => { setAgain([]); setTryN((n) => n + 1) }}>{tr('Try again')}</button>
              </div>
            )}
            {matches && info.needsPassword && (
              <div>
                <label className="label" htmlFor="pk-reset-password">{tr('Current password')}</label>
                <PasswordInput id="pk-reset-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            <div className="flex gap-2">
              <button type="button" className="btn-ghost" onClick={() => { setStep('pick'); setFirst([]); setAgain([]); setSteps(newSteps()) }}>{tr('Start over')}</button>
              {matches && <button type="submit" className="btn-primary flex-1" disabled={busy}>{busy ? tr('Saving…') : tr('Save picture key')}</button>}
            </div>
          </form>
        )}
      </Card>
    </div>
  )
}
