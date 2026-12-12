import { useState } from 'react'
import { LifeBuoy } from 'lucide-react'
import { Link } from 'react-router-dom'
import PasswordInput from '@/components/PasswordInput.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}`, 'Content-Type': 'application/json' })

async function post(path, body) {
  const res = await fetch(`${apiUrl}${path}`, { method: 'POST', headers: auth(), body: JSON.stringify(body || {}) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || tr('Something went wrong. Try again.')), data)
  return data
}

// Family dashboard (#1370): when a child is locked out, a linked parent can
// set a new password for them or remove their unlock PIN. The parent first
// passes their own two-step check (authenticator, passkey or emailed code).
export default function ChildAccountHelp({ child }) {
  const [step, setStep] = useState('idle') // idle | verify | act | done
  const [check, setCheck] = useState(null) // { methods, tempToken, child, emailSent }
  const [stepUp, setStepUp] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  const [needsTwoStep, setNeedsTwoStep] = useState(false)
  const [busy, setBusy] = useState(false)
  const first = String(child.name || '').split(/\s+/)[0] || tr('your child')
  const base = `/parent/children/${encodeURIComponent(child.id)}/help`

  const run = async (fn) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) {
      if (e.stepUpExpired) { setStep('idle'); setStepUp('') }
      setError(e.message)
    } finally { setBusy(false) }
  }

  const start = () => run(async () => {
    setNeedsTwoStep(false)
    try {
      const d = await post(`${base}/start`)
      setCheck(d); setCode(''); setStep('verify')
    } catch (e) {
      if (e.needsTwoStep) setNeedsTwoStep(true)
      throw e
    }
  })

  const verified = (d) => {
    if (!d.stepUpToken) throw new Error(tr('Something went wrong. Try again.'))
    setStepUp(d.stepUpToken); setStep('act')
  }
  const submitCode = (e) => {
    e.preventDefault()
    run(async () => {
      const path = check.emailSent ? '/auth/email-otp/challenge' : '/auth/totp/challenge'
      verified(await post(path, { tempToken: check.tempToken, code: code.trim() }))
    })
  }
  const tryPasskey = () => run(async () => {
    const { signInWithPasskey } = await import('@/lib/passkey.js')
    verified(await signInWithPasskey(check.tempToken))
  })
  const emailCode = () => run(async () => {
    await post('/auth/email-otp/send', { tempToken: check.tempToken })
    setCheck((c) => ({ ...c, emailSent: true })); setCode('')
  })

  const setNewPassword = (e) => {
    e.preventDefault()
    if (password !== confirm) { setError(tr('The two passwords don’t match.')); return }
    run(async () => {
      await post(`${base}/password`, { stepUpToken: stepUp, password })
      setPassword(''); setConfirm('')
      setDone(tr('Done. Give {name} the new password. They can change it in Settings.', { name: first })); setStep('done')
    })
  }
  const removePin = () => run(async () => {
    await post(`${base}/remove-pin`, { stepUpToken: stepUp })
    setDone(tr('Done. {name} can unlock with their password now.', { name: first })); setStep('done')
  })

  const methods = check?.methods || []
  return (
    <div className="mb-4 rounded-xl border border-white/10 p-3 text-sm">
      <p className="font-medium flex items-center gap-1.5"><LifeBuoy className="w-4 h-4 text-brand-600" aria-hidden="true" />{' '}{tr('Locked out?')}</p>
      <p className="text-xs text-earth-500 mt-0.5">{tr('If {name} forgot their password or unlock PIN, you can reset it. You’ll confirm it’s you with two-step sign-in first.', { name: first })}</p>

      {step === 'idle' && (
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={start} disabled={busy}>
          {busy ? tr('Checking…') : tr('Help {name} get back in', { name: first })}
        </button>
      )}

      {step === 'verify' && (
        <div className="mt-3 space-y-2">
          {(methods.includes('totp') || check.emailSent) && (
            <form onSubmit={submitCode} className="space-y-2">
              <label htmlFor={`help-code-${child.id}`} className="label">
                {check.emailSent ? tr('We emailed you a 6-digit code') : tr('Enter the 6-digit code from your authenticator app')}
              </label>
              <input id={`help-code-${child.id}`} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input !w-40 tracking-widest" autoFocus />
              <button type="submit" className="btn-primary btn-sm ml-2" disabled={busy || code.trim().length !== 6}>{busy ? tr('Checking…') : tr('Verify')}</button>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            {methods.includes('passkey') && (
              <button type="button" className="btn-secondary btn-sm" onClick={tryPasskey} disabled={busy}>{tr('Use a passkey')}</button>
            )}
            {methods.includes('email') && (
              <button type="button" className="btn-ghost btn-sm" onClick={emailCode} disabled={busy}>{check.emailSent ? tr('Send a new code') : tr('Email me a code')}</button>
            )}
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setStep('idle'); setError('') }} disabled={busy}>{tr('Cancel')}</button>
          </div>
        </div>
      )}

      {step === 'act' && (
        <div className="mt-3 space-y-3">
          {check?.child?.canSetPassword ? (
            <form onSubmit={setNewPassword} className="space-y-2">
              <p className="font-medium">{tr('Set a new password for {name}', { name: first })}</p>
              <label htmlFor={`help-pw-${child.id}`} className="label">{tr('New password')}</label>
              <PasswordInput id={`help-pw-${child.id}`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="input" minLength={8} />
              <label htmlFor={`help-pw2-${child.id}`} className="label">{tr('Type it again')}</label>
              <PasswordInput id={`help-pw2-${child.id}`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" className="input" minLength={8} />
              <p className="text-xs text-earth-500">{tr('At least 8 characters. {name} will be signed out on their other devices.', { name: first })}</p>
              <button type="submit" className="btn-primary btn-sm" disabled={busy || password.length < 8 || !confirm}>{busy ? tr('Saving…') : tr('Set new password')}</button>
            </form>
          ) : (
            <p className="text-xs text-earth-500">{tr('Your child signs in with their school account, so their school can help with the password.')}</p>
          )}
          {check?.child?.hasUnlockPin && (
            <div className="pt-3 border-t border-white/10">
              <p className="font-medium">{tr('Forgot their unlock PIN?')}</p>
              <button type="button" className="btn-ghost btn-sm mt-1" onClick={removePin} disabled={busy}>{tr('Remove {name}’s unlock PIN', { name: first })}</button>
            </div>
          )}
        </div>
      )}

      {step === 'done' && (
        <div className="mt-2">
          <p className="text-brand-600" role="status">{done}</p>
          <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => { setStep('idle'); setStepUp(''); setDone('') }}>{tr('Close')}</button>
        </div>
      )}

      {error && <p className="text-sm text-red-400 mt-2" role="alert">{error}</p>}
      {needsTwoStep && <Link to="/settings?section=security" className="btn-ghost btn-sm mt-1 inline-block">{tr('Open Settings')}</Link>}
    </div>
  )
}
