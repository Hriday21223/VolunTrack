import { useState } from 'react'
import { Images } from 'lucide-react'
import Card from '@/components/Card.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import PictureKeyPad from '@/components/PictureKeyPad.jsx'
import PictureKeySummary from '@/components/PictureKeySummary.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { KEY_LENGTH } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Picture key (server/pictureKey.js): 4 of 9 pictures in order, a backup
// second step for when the passkey or authenticator app doesn't work.
export default function PictureKeyCard() {
  const { user, refreshUser } = useAuth()
  const [step, setStep] = useState(null) // null | pick | confirm | remove
  const [first, setFirst] = useState([])
  const [again, setAgain] = useState([])
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { text, ok }
  const [saved, setSaved] = useState(null) // the picks just saved, shown once to screenshot
  const has = Boolean(user?.hasPictureKey)
  const needsPassword = user?.hasPassword !== false

  const reset = () => { setStep(null); setFirst([]); setAgain([]); setPassword('') }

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
      <p className="text-sm text-earth-400 mt-1">{tr('A backup for when your passkey or authenticator app doesn’t work: tap 4 of 9 pictures in the same order when you sign in. After 10 wrong tries it locks for 15 minutes.')}</p>
      {msg && <p className={`text-sm mt-2 ${msg.ok ? 'text-brand-300' : 'text-red-300'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}

      {saved && <PictureKeySummary picks={saved} onDone={() => { setSaved(null); setMsg(null) }} />}

      {step === null && !saved && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {has && <p className="text-sm text-brand-300 w-full">{tr('Your picture key is on.')}</p>}
          <button type="button" className="btn-secondary" onClick={() => { setMsg(null); setSaved(null); setStep('pick') }}>{has ? tr('Change picture key') : tr('Set up a picture key')}</button>
          {has && <button type="button" className="btn-ghost text-red-300" onClick={() => { setMsg(null); setStep('remove') }}>{tr('Remove')}</button>}
        </div>
      )}

      {step === 'pick' && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-center">{tr('Pick 4 pictures in order. Remember the order.')}</p>
          <PictureKeyPad picks={first} onChange={setFirst} />
          <div className="flex gap-2 justify-center">
            <button type="button" className="btn-ghost" onClick={reset}>{tr('Cancel')}</button>
            <button type="button" className="btn-primary" disabled={first.length !== KEY_LENGTH} onClick={() => setStep('confirm')}>{tr('Next')}</button>
          </div>
        </div>
      )}

      {step === 'confirm' && (
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (matches) send('PUT', { picks: first, password }) }}>
          <p className="text-sm font-medium text-center">{tr('Tap the same 4 pictures again, in the same order.')}</p>
          <PictureKeyPad picks={again} onChange={setAgain} disabled={busy} />
          {again.length === KEY_LENGTH && !matches && <p className="text-sm text-red-300 text-center" role="alert">{tr('That’s a different order. Start over and try again.')}</p>}
          {needsPassword && (
            <div>
              <label className="label" htmlFor="picture-key-password">{tr('Current password')}</label>
              <PasswordInput id="picture-key-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
          )}
          <div className="flex gap-2 justify-center">
            <button type="button" className="btn-ghost" onClick={reset}>{tr('Cancel')}</button>
            <button type="submit" className="btn-primary" disabled={busy || !matches}>{busy ? tr('Saving…') : tr('Save picture key')}</button>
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
