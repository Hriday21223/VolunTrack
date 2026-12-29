import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { Mail, Lock, ArrowRight, Building2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { useSeo } from '@/hooks/useSeo.js'
import { useAuth } from '@/hooks/useAuth.jsx'
import RegistrationCodeField from '@/components/RegistrationCodeField.jsx'
import { isCompleteRegistrationCode } from '@/lib/registrationCode.js'

import LegalSummary from '@/components/LegalSummary.jsx'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import { tr } from '@/lib/i18n.js'
import PasswordInput from '@/components/PasswordInput.jsx'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'
import useResendWait from '@/hooks/useResendWait'
const apiUrl = import.meta.env.VITE_API_URL || '/api'

export default function OrganizationRegister() {
  useSeo({
    title: 'Register Your Organization',
    description: 'VolunTrack organization accounts, for managing multiple schools under one login, are set up with an invite or a one-time code from us — contact us to get started.',
    path: '/organization/register',
    image: '/og/organization.png',
  })

  const nav = useNavigate()
  const { refreshUser } = useAuth()
  const [searchParams] = useSearchParams()
  const inviteToken = searchParams.get('token')
  // A code emailed from the admin (Dec 23, 2026) arrives in the link.
  const [form, setForm] = useState(() => ({ name: '', email: inviteToken ? '' : (searchParams.get('email') || '').slice(0, 254), password: '', registrationCode: inviteToken ? '' : (searchParams.get('code') || '').slice(0, 24) }))
  // Typed twice so a typo doesn't lock them out (#831). Never sent.
  const [confirmPw, setConfirmPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState(false)
  const [inviteLoaded, setInviteLoaded] = useState(!inviteToken)
  const [agreed, setAgreed] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  // Without an invite link, the email is confirmed with a 6-digit code first
  // (#1692), like a school's.
  const needsCode = !inviteToken
  const [codeSent, setCodeSent] = useState(false)
  const [emailCode, setEmailCode] = useState('')
  const [codeSentAt, setCodeSentAt] = useState(0)
  const [resent, setResent] = useState(false)
  const resendLeft = useResendWait(codeSent ? codeSentAt : 0)

  useEffect(() => {
    if (!inviteToken) return
    (async () => {
      try {
        const res = await fetch(`${apiUrl}/organization/invite/${inviteToken}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || tr('Invite link is invalid.'))
        setForm((f) => ({ ...f, name: data.name, email: data.email }))
      } catch (e) {
        setErr(e.message)
      } finally {
        setInviteLoaded(true)
      }
    })()
  }, [inviteToken])

  const onChange = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const onSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    if (form.password.length < 8) { setErr(tr('Password must be at least 8 characters.')); return }
    if (form.password !== confirmPw) { setErr(tr("Passwords don't match.")); return }
    if (!inviteToken && !isCompleteRegistrationCode(form.registrationCode)) { setErr(tr('Enter the 16-character registration code we gave you.')); return }
    if (!agreed) { setErr(tr('Please agree to the Terms of Service and Privacy Policy.')); return }
    if (turnstileEnabled && !captchaToken) { setErr(tr('Please complete the CAPTCHA below.')); return }
    setBusy(true)
    try {
      if (needsCode) { await sendCode(); return }
      await createAccount()
    } catch (e) {
      setErr(e.message)
      setCaptchaToken('')
      setCaptchaKey((k) => k + 1)
    } finally {
      setBusy(false)
    }
  }

  const body = () => ({ ...form, inviteToken: inviteToken || undefined, registrationCode: inviteToken ? undefined : form.registrationCode, turnstileToken: captchaToken })

  const sendCode = async () => {
    const res = await fetch(`${apiUrl}/organization/register/send-code`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body()) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || tr('Could not send the verification code.'))
    setCodeSent(true); setEmailCode(''); setCodeSentAt(Date.now())
    // The CAPTCHA answer was spent on this send; a new code needs a fresh one.
    setCaptchaToken(''); setCaptchaKey((k) => k + 1)
  }

  const resendCode = async () => {
    setErr('')
    if (turnstileEnabled && !captchaToken) { setErr(tr('Please complete the CAPTCHA below.')); return }
    setBusy(true)
    try { await sendCode(); setResent(true) } catch (e) { setErr(e.message) } finally {
      setCaptchaToken(''); setCaptchaKey((k) => k + 1); setBusy(false)
    }
  }

  const onConfirmCode = async (e) => {
    e.preventDefault()
    setErr('')
    if (!/^\d{6}$/.test(emailCode.trim())) { setErr(tr('Enter the 6-digit code we emailed you.')); return }
    setBusy(true)
    try { await createAccount(emailCode.trim()) } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  const createAccount = async (code) => {
    // With a code, its own route: the CAPTCHA was on send-code.
    const res = await fetch(`${apiUrl}/organization/register${needsCode ? '/code' : ''}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body(), emailCode: code }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || tr('Registration failed'))
    localStorage.setItem('voluntrack:auth_token', data.token)
    await refreshUser()
    setToast(true)
    setTimeout(() => nav('/organization/dashboard', { replace: true }), 600)
  }

  return (
    <div className="min-h-screen grid place-items-center px-4 py-8 page-shell">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-6">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">VolunTrack</span>
        </Link>

        <Card padded={false} className="p-7">
          <h1 className="text-2xl font-bold mb-1">{inviteToken ? tr('Finish setting up your district') : tr('Register your district')}</h1>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-6">
            {inviteToken
              ? tr('You were invited by a VolunTrack admin. Just set your password.')
              : tr('Manage multiple schools under one account, using the registration code we sent you.')}
          </p>
          {!inviteToken && (
            <p className="text-sm text-earth-500 dark:text-earth-400 -mt-4 mb-6">{tr('For districts and groups of schools. Nonprofits that host events should sign up as a Volunteer Task Maker.')}</p>
          )}

          {!inviteLoaded ? (
            <p className="text-sm text-earth-500 py-4">{tr('Loading invite…')}</p>
          ) : codeSent ? (
            <form onSubmit={onConfirmCode} className="space-y-4">
              <div className="rounded-xl bg-brand-500/10 px-4 py-3 text-sm">
                <p className="font-medium">{tr('Check your email')}</p>
                <p className="text-earth-500 dark:text-earth-400 mt-0.5">{tr('We sent a 6-digit code to {email}. It works for 10 minutes.', { email: form.email })}</p>
              </div>
              <div>
                <label className="label" htmlFor="org-email-code">{tr('Code')}</label>
                <input id="org-email-code" className="input tracking-[0.3em] text-lg" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ''))} autoFocus required />
              </div>
              {err && <div role="alert" className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{err}</div>}
              <button type="submit" className="btn-primary w-full" disabled={busy || emailCode.length !== 6}>
                {busy ? tr('Registering…') : <>{tr('Register district')} <ArrowRight className="w-4 h-4" /></>}
              </button>
              {resent && !err && <p className="text-sm text-brand-700 dark:text-brand-300">{tr('We sent a new code. Only the newest one works.')}</p>}
              {resendLeft === 0 && <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="organization-register" />}
              <ResendCodeButton sentAt={codeSentAt} onClick={resendCode} busy={busy} disabled={turnstileEnabled && !captchaToken} />
              <button type="button" className="btn-ghost w-full" onClick={() => { setCodeSent(false); setResent(false); setErr(''); setCaptchaToken(''); setCaptchaKey((k) => k + 1) }}>
                {tr('Wrong email or no code? Go back')}
              </button>
            </form>
          ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            {!inviteToken && (
              <RegistrationCodeField kind="organization" value={form.registrationCode} onChange={(v) => setForm((f) => ({ ...f, registrationCode: v }))} />
            )}
            <div>
              <label className="label">{tr('District or group name')}</label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400" />
                <input type="text" className="input pl-9 disabled:opacity-60" placeholder="Lincoln School District" value={form.name} onChange={onChange('name')} disabled={!!inviteToken} required />
              </div>
            </div>
            <div>
              <label className="label">{tr('Contact email')}</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400" />
                <input type="email" className="input pl-9 disabled:opacity-60" placeholder="admin@district.edu" value={form.email} onChange={onChange('email')} autoComplete="email" disabled={!!inviteToken} required />
              </div>
            </div>
            <div>
              <label className="label">{tr('Password (8+ characters)')}</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400 z-10" />
                <PasswordInput className="input pl-9" placeholder={tr('Min 8 characters')} value={form.password} onChange={onChange('password')} autoComplete="new-password" required />
              </div>
            </div>
            <div>
              <label className="label">{tr('Confirm password')}</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400 z-10" />
                <PasswordInput className="input pl-9" placeholder={tr('Type it again')} value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" required />
              </div>
            </div>

            <LegalSummary role="org" />


            <label className="flex items-start gap-2.5 text-sm text-earth-600 dark:text-earth-300">
              <input
                type="checkbox"
                className="mt-0.5 w-4 h-4 rounded border-earth-300 dark:border-earth-700 text-brand-600 focus:ring-brand-500"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              <span>
                {tr("I've read the short version and agree to the")}{' '}
                <Link to="/terms?for=org" target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Terms of Service')}</Link>
                {' '}{tr('and')}{' '}
                <Link to="/privacy?for=org" target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Privacy Policy')}</Link>.
              </span>
            </label>

            {err && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{err}</div>}

            <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="organization-register" />

            <button type="submit" className="btn-primary w-full" disabled={busy || !agreed || (turnstileEnabled && !captchaToken)}>
              {busy ? (needsCode ? tr('Sending code…') : tr('Registering…')) : <>{needsCode ? tr('Email me a code') : tr('Register district')} <ArrowRight className="w-4 h-4" /></>}
            </button>
          </form>
          )}

          <div className="text-center text-sm text-earth-500 dark:text-earth-400 mt-6">
            {tr('Already have a district account?')}{' '}
            <Link to="/login" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Sign in')}</Link>
          </div>
          <div className="mt-6 flex justify-center">
            <LanguagePicker compact />
          </div>
        </Card>
      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{tr('District registered!')}</Toast>
    </div>
  )
}
