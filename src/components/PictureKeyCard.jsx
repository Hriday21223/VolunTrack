import { useState } from 'react'
import { Images } from 'lucide-react'
import Card from '@/components/Card.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import PictureKeySteps from '@/components/PictureKeySteps.jsx'
import PictureKeySummary from '@/components/PictureKeySummary.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { KEY_LENGTH, newSteps } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Picture key (server/pictureKey.js): one picture in each of 4 steps, to
// unlock with, and a backup for a passkey or authenticator app at sign-in.
// Set-up: pick them, then tap them again (shuffled, as at sign-in) to check.
export default function PictureKeyCard() {
  const { user, refreshUser } = useAuth()
  const [step, setStep] = useState(null) // null | pick | confirm | remove
  const [first, setFirst] = useState([])
  const [again, setAgain] = useState([])
  const [steps, setSteps] = useState(null) // the 9 pictures each step shows
  const [tryN, setTryN] = useState(0)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { text, ok }
  const [saved, setSaved] = useState(null) // the picks just saved, shown once to screenshot
  const has = Boolean(user?.hasPictureKey)
  const needsPassword = user?.hasPassword !== false

  const reset = () => { setStep(null); setFirst([]); setAgain([]); setSteps(null); setPassword('') }
  const start = () => { setMsg(null); setSaved(null); setFirst([]); setAgain([]); setSteps(newSteps()); setStep('pick') }

  const send = async (method, body) => {
    setBusy(true); setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/auth/me/picture-key`, { method, headers: headers(), body: JSON.stringify(body) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save the picture key.'))
      await refreshUser?.()
      if (method === 'PUT') setSaved(first)
      reset()
      setMsg({ text: method === 'PUT' ? tr('Picture key saved.') : tr('Picture key removed.'), ok: true })
    } catch (e) { setMsg({ text: e.message, ok: false }) } finally { setBusy(false) }
  }

  const matches = again.length === KEY_LENGTH && again.every((p, i) => p === first[i])

  return (
    <Card>
      <h3 className="font-semibold flex items-center gap-2"><Images className="w-4 h-4" aria-hidden="true" />{tr('Picture key')}</h3>
      <p className="text-sm text-earth-400 mt-1">{tr('A quick way to unlock VolunTrack after you’ve been away, like a PIN: tap your picture in each of 4 steps. If you have a passkey or authenticator app, it’s also their backup when you sign in. After 10 wrong tries it locks for 15 minutes.')}</p>
      {msg && <p className={`text-sm mt-2 ${msg.ok ? 'text-brand-300' : 'text-red-300'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}

      {saved && <PictureKeySummary picks={saved} onDone={() => { setSaved(null); setMsg(null) }} />}

      {step === null && !saved && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {has && <p className="text-sm text-brand-300 w-full">{tr('Your picture key is on.')}</p>}
          <button type="button" className="btn-secondary" onClick={start}>{has ? tr('Change picture key') : tr('Set up a picture key')}</button>
          {has && <button type="button" className="btn-ghost text-red-300" onClick={() => { setMsg(null); setStep('remove') }}>{tr('Remove')}</button>}
        </div>
      )}

      {step === 'pick' && steps && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-center">{tr('Pick one picture in each step. Remember them.')}</p>
          <PictureKeySteps sets={steps} onDone={(p) => { setFirst(p); setAgain([]); setStep('confirm') }} />
          <div className="flex justify-center">
            <button type="button" className="btn-ghost" onClick={reset}>{tr('Cancel')}</button>
          </div>
        </div>
      )}

      {step === 'confirm' && steps && (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (matches) send('PUT', { picks: first, sets: steps, password }) }}>
          {again.length < KEY_LENGTH ? (
            <>
              <p className="text-sm font-medium text-center">{tr('Now tap the same pictures again.')}</p>
              <PictureKeySteps key={tryN} sets={steps} shuffle onDone={setAgain} />
            </>
          ) : matches ? (
            <p className="text-sm text-brand-300 text-center" role="status">{tr('They match.')}</p>
          ) : (
            <div className="text-center space-y-2">
              <p className="text-sm text-red-300" role="alert">{tr('Those aren’t the same pictures. Try again.')}</p>
              <button type="button" className="btn-secondary btn-sm" onClick={() => { setAgain([]); setTryN((n) => n + 1) }}>{tr('Try again')}</button>
            </div>
          )}
          {matches && needsPassword && (
            <div>
              <label className="label" htmlFor="picture-key-password">{tr('Current password')}</label>
              <PasswordInput id="picture-key-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
          )}
          <div className="flex gap-2 justify-center">
            <button type="button" className="btn-ghost" onClick={reset}>{tr('Cancel')}</button>
            {matches && <button type="submit" className="btn-primary" disabled={busy}>{busy ? tr('Saving…') : tr('Save picture key')}</button>}
          </div>
        </form>
      )}

      {step === 'remove' && (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); send('DELETE', { password }) }}>
          {needsPassword && (
            <div>
              <label className="label" htmlFor="picture-key-remove-password">{tr('Current password')}</label>
              <PasswordInput id="picture-key-remove-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" onClick={reset}>{tr('Cancel')}</button>
            <button type="submit" className="btn-danger" disabled={busy}>{busy ? tr('Removing…') : tr('Remove picture key')}</button>
          </div>
        </form>
      )}
    </Card>
  )
}
