import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { takeSignedOutReason } from '@/lib/signedOutReason.js'
import SocialSignIn from '@/components/SocialSignIn.jsx'
import { useState, useEffect, useRef } from 'react'
import { Mail, Lock, ArrowRight, ShieldCheck, Eye, EyeOff, Building2, KeyRound } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'

import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { useSeo } from '@/hooks/useSeo.js'
import { resolveTenant, forgetTenantCode, lookUpAnyCode, clearTenantCache } from '@/lib/tenant.js'
import QRCode from 'qrcode'
import { isNativeApp } from '@/lib/platform.js'
import { useIntroDone } from '@/lib/appIntro.js'
import { deviceLockAvailable, setKeepSignedIn } from '@/lib/appSession.js'
import { passkeyErrorMessage, isPasskeyCancel, refusedUnfocused, waitForFocus } from '@/lib/passkey.js'
import { tr } from '@/lib/i18n.js'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'
import CodeBoxes from '@/components/CodeBoxes.jsx'
import PictureKeySteps from '@/components/PictureKeySteps.jsx'
import PhoneApprovalStep from '@/components/PhoneApprovalStep.jsx'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import AccessibilitySettings from '@/components/AccessibilitySettings.jsx'

// Where to go after signing in: the page that sent you here, query string
// included — a scanned check-in link (/checkin/<task>?c=…) carries its code
// there, and dropping it meant scanning again after signing in.
function fromPath(loc) {
  const from = loc.state?.from
  return from?.pathname ? `${from.pathname}${from.search || ''}` : '/'
}

const apiUrl = import.meta.env.VITE_API_URL || '/api'

export default function Login() {
  useSeo({
    title: tr('Sign In'),
    description: tr('Sign in to your VolunTrack account to log volunteer hours and track your progress.'),
    path: '/login',
  })

  const { login, verifyTotp, verifyPhoneApproval, verifyPasskey, sendEmailCode, verifyEmailCode, verifyBackupCode, verifyPictureKey, loginWithPin, user, ssoDiscover, ssoStart, setupTotp, verifyTotpSetup } = useAuth()
  const isAdmin = user?.role === 'admin'
  const nav = useNavigate()
  const loc = useLocation()
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState('password')
  // The Password | PIN switch is on every device (the owner's choice,
  // Nov 24). A PIN signs in to an account saved on this device only;
  // anyone else is pointed to their password or the sync PIN.
  const pinAvailable = true
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  // In the apps the sign-in panel rises once the opening logo animation is over (#1669).
  const introDone = useIntroDone()
  const [err, setErr] = useState(() => {
    const why = takeSignedOutReason()
    if (why === 'paused') return tr('Your account was paused, so you were signed out. If you think this is a mistake, contact us from the Contact page.')
    if (why === 'inactive') return tr('Your account is inactive, so you were signed out. Nothing in it was deleted. Contact us from the Contact page to make it active again.')
    if (why === 'ended') return tr('You were signed out. Please sign in again.')
    return ''
  })
  // An inactive student's sign-in answer carries a token for messaging their
  // school (#1174), kept for this tab only.
  const [canMessageSchool, setCanMessageSchool] = useState(false)
  const [showCredential, setShowCredential] = useState(false)
  const [toast, setToast] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  // Turnstile tokens are single-use — bump this to remount the widget for a
  // fresh one after every password attempt, successful or not.
  const [captchaKey, setCaptchaKey] = useState(0)

  // 2FA challenge state
  const [totpPending, setTotpPending] = useState(false)
  const [tempToken, setTempToken] = useState('')
  const [totpCode, setTotpCode] = useState('')
  // The code boxes roll into a check mark before the page moves on (#1541).
  const [codeDone, setCodeDone] = useState(false)
  const [backupMode, setBackupMode] = useState(false)
  const [pictureMode, setPictureMode] = useState(false)
  const [pictureSets, setPictureSets] = useState(null) // the 9 pictures each step shows
  const [pictureTry, setPictureTry] = useState(0)
  const [backupCode, setBackupCode] = useState('')
  // Which second steps the account has ('totp', 'passkey'), and whether the
  // passkey one is showing — it leads when the account has one.
  const [methods, setMethods] = useState(['totp'])
  // Two-step by emailed code (#470): the code screen, and whether one went out.
  const [emailMode, setEmailMode] = useState(false)
  const [emailSent, setEmailSent] = useState(false)
  const [emailSentAt, setEmailSentAt] = useState(0)
  const [emailCode, setEmailCode] = useState('')
  const [passkeyMode, setPasskeyMode] = useState(false)
  // Approving on the phone app (Dec 22, 2026): the number screen.
  const [phoneMode, setPhoneMode] = useState(false)

  // Apps only: "Keep me signed in", offered when the phone has a lock
  // (biometrics or passcode) to put in front of the kept session.
  const [canKeep, setCanKeep] = useState(false)
  const [keep, setKeep] = useState(true)
  useEffect(() => {
    if (!isNativeApp) return
    let live = true
    deviceLockAvailable().then((ok) => { if (live) setCanKeep(ok) })
    return () => { live = false }
  }, [])

  // Forced MFA enrolment: a privileged account past its deadline gets an
  // enrolment token instead of a session, and must set TOTP up here.
  const [enroll, setEnroll] = useState(null)   // { enrollmentToken, user }
  const [enrollSetup, setEnrollSetup] = useState(null) // { secret, uri, backupCodes }
  const [enrollCode, setEnrollCode] = useState('')
  const enrollQrRef = useRef(null)
  // The latest passkey attempt; an older automatic one waiting to retry gives way to it.
  const passkeyRun = useRef(0)
  useEffect(() => () => { passkeyRun.current = -1 }, [])
  // School SSO offered for this email domain, if any. forcePassword is the
  // escape hatch for a school account that still signs in with a password
  // even though its students use SSO.
  const [sso, setSso] = useState(null)
  const [forcePassword, setForcePassword] = useState(false)

  // The school/org this hostname belongs to, if any. On the canonical domain
  // this stays null and the page renders exactly as it always has.
  const [tenant, setTenant] = useState(null)
  useEffect(() => {
    let cancelled = false
    resolveTenant().then((t) => { if (!cancelled) setTenant(t) })
    return () => { cancelled = true }
  }, [])

  // "Have a school code?" (#1647): typing the school's code (or a student's
  // one-time app code) shows that school here, with its own sign-in button
  // when it uses school sign-in.
  const [codeOpen, setCodeOpen] = useState(false)
  const [codeVal, setCodeVal] = useState('')
  const [codeErr, setCodeErr] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)
  const submitSchoolCode = async (e) => {
    e.preventDefault()
    setCodeErr('')
    setCodeBusy(true)
    try {
      const t = await lookUpAnyCode(codeVal)
      if (!t) { setCodeErr(tr('No school found with that code, or it was already used. Check it with your adviser.')); return }
      clearTenantCache()
      setTenant(t)
      setCodeOpen(false)
      setCodeVal('')
    } catch {
      setCodeErr(tr('Couldn’t check that code. Check your connection and try again.'))
    } finally {
      setCodeBusy(false)
    }
  }

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    setIsMobile(mq.matches)
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // The SSO callback bounces failures back here with a reason rather than
  // dumping the user on a blank page.
  useEffect(() => {
    const ssoError = searchParams.get('sso_error')
    if (ssoError) setErr(ssoError)
  }, [searchParams])

  // Email-first routing: once the address looks complete, ask the backend
  // whether its domain belongs to a school with SSO. Debounced so we aren't
  // firing a request per keystroke.
  useEffect(() => {
    if (mode !== 'password' || !email.includes('@')) {
      setSso(null)
      return
    }
    let cancelled = false
    const t = setTimeout(async () => {
      const found = await ssoDiscover(email)
      if (!cancelled) setSso(found)
    }, 400)
    return () => { cancelled = true; clearTimeout(t) }
  }, [email, mode, ssoDiscover])

  // A tenant hostname advertises its SSO up front, so a student never has to
  // type an email to discover it. Falls back to the email-domain lookup on the
  // canonical domain, where there is no tenant to key off.
  // Only an http(s) link or an uploaded raster image (data:image/png|jpeg|webp,
  // see server/routes/tenant.js) is allowed through to an <img src>. The value
  // comes from a DB column an admin controls, so it is never interpolated blind.
  const tenantLogo = /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(tenant?.branding?.logoUrl || '')
    ? tenant.branding.logoUrl
    : null
  const logoSrc = tenantLogo || `${import.meta.env.BASE_URL}logo-icon.webp`
  const logoAlt = tenantLogo ? tenant.name : 'VolunTrack'

  // The server only ever stores a hex literal here, but this is interpolated
  // into a style value, so re-check the shape rather than trusting the wire.
  const tenantColor = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(tenant?.branding?.color || '')
    ? tenant.branding.color
    : null

  const tenantSso = tenant?.sso?.[0] || null
  const offeredSso = tenantSso || sso
  useEffect(() => {
    if (enrollSetup?.uri && enrollQrRef.current) {
      QRCode.toCanvas(enrollQrRef.current, enrollSetup.uri, { width: 180, margin: 1 }, () => {})
    }
  }, [enrollSetup?.uri])

  const ssoActive = Boolean(offeredSso) && mode === 'password' && !isAdmin && !forcePassword
  // Both tabs show the widget. On the password tab the server enforces it
  // (POST /auth/login runs verifyTurnstile); the 4-digit PIN is checked against
  // this device's own storage, so there it only slows down someone guessing at
  // the keyboard. SSO hands off to the school's IdP and needs neither.
  const needsCaptcha = turnstileEnabled && !ssoActive

  const onSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    // An SSO student presses the same Sign in button as everyone else, so the
    // submit has to hand off to the IdP rather than post a password. ssoStart()
    // is a full-page navigation, so nothing after it runs and `busy` never
    // needs clearing — it just holds the button in its pending state.
    if (ssoActive) {
      setBusy(true)
      ssoStart(offeredSso.connectionId, fromPath(loc))
      return
    }
    setBusy(true)
    try {
      if (needsCaptcha && !captchaToken) {
        setErr(tr('Please complete the CAPTCHA below.'))
        setBusy(false)
        return
      }
      if (mode === 'pin') {
        try {
          await loginWithPin(email, pin)
        } finally {
          setCaptchaToken('')
          setCaptchaKey((k) => k + 1)
        }
        setToast(true)
        setTimeout(() => nav(fromPath(loc), { replace: true }), 600)
      } else {
        let result
        setKeepSignedIn(canKeep && keep)
        try {
          result = await login(email, password, captchaToken)
        } finally {
          setCaptchaToken('')
          setCaptchaKey((k) => k + 1)
        }
        if (result?.requiresTotp) {
          setTempToken(result.tempToken)
          setMethods(result.methods)
          setPasskeyMode(result.methods.includes('passkey'))
          // Email is the first screen only when it's the account's one method.
          const emailOnly = result.methods.length === 1 && result.methods[0] === 'email'
          setEmailMode(emailOnly)
          setPhoneMode(false)
          setEmailSent(false)
          setEmailCode('')
          setTotpPending(true)
          if (emailOnly) requestEmailCode(result.tempToken)
          setBusy(false)
          // An account with a passkey gets the passkey prompt straight away
          // (#1467), without pressing Use passkey; the button stays for a retry.
          if (result.methods.includes('passkey')) startPasskey(result.tempToken, { auto: true, options: result.passkeyOptions })
          return
        }
        if (result?.requiresMfaEnrollment) {
          setEnroll(result)
          // Fetch the secret straight away so the user sees a QR rather than
          // another button to press.
          try {
            setEnrollSetup(await setupTotp(result.enrollmentToken))
          } catch (e) {
            setErr(e.message)
          }
          setBusy(false)
          return
        }
        setToast(true)
        setTimeout(() => nav(fromPath(loc), { replace: true }), 600)
      }
    } catch (e) {
      setErr(e.message)
      if (e.schoolChatToken) {
        try { sessionStorage.setItem('voluntrack:school-chat-token', e.schoolChatToken) } catch { /* storage blocked */ }
        setCanMessageSchool(true)
      } else setCanMessageSchool(false)
    } finally {
      setBusy(false)
    }
  }

  const onEnrollSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      // Returns a real session token, so the user lands signed in.
      await verifyTotpSetup(enrollCode, enroll.enrollmentToken)
      setCodeDone(true)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 1100)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onTotpSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await verifyTotp(tempToken, totpCode)
      setCodeDone(true)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 1100)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const choosePhone = () => {
    setPasskeyMode(false)
    setBackupMode(false)
    setPictureMode(false)
    setEmailMode(false)
    setErr('')
    setPhoneMode(true)
  }

  const leavePhone = () => {
    setPhoneMode(false)
    setErr('')
    if (methods.includes('passkey')) setPasskeyMode(true)
    else if (!methods.includes('totp') && methods.includes('email')) {
      setEmailMode(true)
      if (!emailSent) requestEmailCode()
    }
  }

  const onPhoneApproved = async (id) => {
    setErr('')
    try {
      await verifyPhoneApproval(tempToken, id)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 600)
    } catch (e) {
      setPhoneMode(false)
      setErr(e.message)
    }
  }

  // "No, it's not me" on the phone: back to the password step.
  const onPhoneDenied = () => {
    setTimeout(() => {
      setPhoneMode(false)
      setTotpPending(false)
      setTempToken('')
      setPassword('')
      setErr(tr('Your phone said this wasn’t you, so this sign-in was turned down.'))
    }, 2500)
  }

  const requestEmailCode = async (token = tempToken) => {
    setErr('')
    try {
      await sendEmailCode(token)
      setEmailSent(true)
      setEmailSentAt(Date.now())
    } catch (e) {
      setErr(e.message)
    }
  }

  const useEmailInstead = () => {
    setPasskeyMode(false)
    setBackupMode(false)
    setPictureMode(false)
    setEmailMode(true)
    setEmailCode('')
    if (!emailSent) requestEmailCode()
  }

  const onEmailCodeSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await verifyEmailCode(tempToken, emailCode)
      setCodeDone(true)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 1100)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const startPasskey = async (token, { auto = false, options = null, retried = false } = {}) => {
    const run = ++passkeyRun.current
    setErr('')
    setBusy(true)
    const started = Date.now()
    try {
      await verifyPasskey(token, options)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 600)
    } catch (e) {
      // Chrome refuses the automatic prompt while its "Save password?" bubble
      // has focus (#1469): try once more when the page has focus again.
      if (auto && !retried && refusedUnfocused(e, Date.now() - started)) {
        setBusy(false)
        if (await waitForFocus() && passkeyRun.current === run) {
          return startPasskey(token, { auto: true, options, retried: true })
        }
        return
      }
      // The automatic prompt can be closed, or refused by a browser that only
      // shows it after a tap (Safari): then just leave the Use passkey button,
      // without an error.
      if (!(auto && isPasskeyCancel(e))) setErr(passkeyErrorMessage(e))
    } finally {
      if (passkeyRun.current === run) setBusy(false)
    }
  }
  const onPasskey = () => startPasskey(tempToken)

  const onBackupSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await verifyBackupCode(tempToken, backupCode)
      setToast(true)
      // A new set of backup codes was just emailed: open Settings, where the card says so.
      const next = sessionStorage.getItem('voluntrack:backup-codes-emailed') ? '/settings?section=security' : fromPath(loc)
      setTimeout(() => nav(next, { replace: true }), 600)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  // Picture key (src/components/PictureKeySteps.jsx): a backup when the
  // passkey or authenticator doesn't work. The steps' pictures are the
  // account's own (POST /picture-key/steps); the 4th tap checks it.
  const choosePicture = async () => {
    setPasskeyMode(false)
    setBackupMode(false)
    setEmailMode(false)
    setErr('')
    setPictureMode(true)
    setPictureSets(null)
    try {
      const res = await fetch(`${apiUrl}/auth/picture-key/steps`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tempToken }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Please try again.'))
      setPictureSets(d.sets)
    } catch (e) { setErr(e.message) }
  }
  const leavePicture = (then) => () => { setPictureMode(false); setErr(''); then?.() }
  const onPictureDone = async (picks) => {
    setErr('')
    setBusy(true)
    try {
      await verifyPictureKey(tempToken, picks)
      setToast(true)
      setTimeout(() => nav(fromPath(loc), { replace: true }), 600)
    } catch (e) {
      setErr(e.message)
      setPictureTry((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }
  const pictureButton = methods.includes('picture') ? (
    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={choosePicture}>
      {tr('Use my picture key instead')}
    </button>
  ) : null

  const phoneButton = methods.includes('phone') ? (
    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={choosePhone}>
      {tr('Approve on my phone instead')}
    </button>
  ) : null

  const errBox = err ? (
    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-100 animate-shake">
      {err}
      {canMessageSchool && (
        <button type="button" onClick={() => nav('/school-chat')} className="btn-primary btn-sm mt-2 block">{tr('Message your school')}</button>
      )}
    </div>
  ) : null
  return (
    <div className={`min-h-screen relative overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(63,131,68,0.24),transparent_28%),radial-gradient(circle_at_top_right,rgba(160,124,68,0.18),transparent_20%),radial-gradient(circle_at_bottom_left,rgba(39,84,45,0.22),transparent_22%),linear-gradient(180deg,#0a130d_0%,#0f1f15_40%,#151f10_100%)] text-white ${isNativeApp ? 'flex flex-col' : 'px-4 pt-8 pb-28 md:pb-8'}`}>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,255,255,0.08),transparent_14%),radial-gradient(circle_at_80%_20%,rgba(184,149,93,0.18),transparent_18%),radial-gradient(circle_at_50%_80%,rgba(63,131,68,0.16),transparent_16%)]" />
      <div className={isNativeApp ? 'relative mx-auto flex w-full max-w-md flex-1 flex-col' : 'relative mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1.2fr_0.8fr] items-center'}>
        {/* In the apps (#1667): the logo up top, and the sign-in form on a
            panel that rises from the bottom. */}
        {isNativeApp && (
          <div className="flex flex-col items-center justify-center px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-8 text-center animate-fade-in-up">
            <img src={tenantLogo || `${import.meta.env.BASE_URL}app-icon.png`} alt="" className={`h-20 w-20 rounded-[1.4rem] shadow-2xl shadow-black/40 ${tenantLogo ? 'bg-white object-contain p-2' : ''}`} />
            <p className="mt-4 font-display text-2xl font-bold tracking-tight">{tenant ? tenant.name : 'VolunTrack'}</p>
            <p className="mt-1 text-sm text-earth-300">{tr('Your hours are right where you left them.')}</p>
          </div>
        )}
        {/* The pitch column stacks above the form on a phone, so in the apps —
            where the visitor came to sign in, not to be sold on it — it's left
            out and the sign-in card is the first thing on screen. */}
        {!isNativeApp && (
          <div className="space-y-8 animate-fade-in-up">
            <Link to="/" className="inline-flex items-center gap-3 rounded-full border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-brand-100 shadow-soft backdrop-blur transition hover:bg-slate-800/60 hover:text-white">
              <img src={logoSrc} alt={logoAlt} className="w-5 h-5 object-contain" />
              {tenant ? `${tenant.name} · VolunTrack` : tr('VolunTrack login')}
            </Link>

            <div className="space-y-4">
              <h1 className="text-4xl font-bold tracking-tight sm:text-5xl text-white animate-fade-in-up" style={{ animationDelay: '100ms' }}>{tr('Your hours are right where you left them.')}</h1>
              <p className="max-w-2xl text-lg text-slate-300 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                {tr('Sign in to log today’s session, see how close you are to your goal, or download a report for school.')}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 animate-fade-in-up" style={{ animationDelay: '300ms' }}>
              <FeatureCard title={tr('Log in a minute')} description={tr('What you did, when, where, and who can sign it. Add a photo if you have one.')} />
              <FeatureCard title={tr('See where you stand')} description={tr('Your goal, this month’s hours and your badges on one page.')} />
            </div>

            <Link to="/help" className="block rounded-3xl border border-white/10 bg-slate-900/60 p-6 shadow-soft backdrop-blur text-sm text-slate-300 hover:bg-slate-800/60 transition animate-fade-in-up" style={{ animationDelay: '400ms' }}>
              <div className="font-semibold text-white">{tr('New here?')}</div>
              <p className="mt-2 leading-6">{tr('Create a free account, set a goal, and log your first hours. It takes about five minutes.')}</p>
            </Link>
          </div>
        )}

        <div className={isNativeApp ? `relative mt-auto ${introDone ? 'animate-sheet-up' : 'invisible'}` : 'relative animate-scale-in'} style={isNativeApp ? { animationDelay: '120ms' } : undefined}>
          <Card padded={false} className={isNativeApp ? 'overflow-hidden rounded-b-none rounded-t-[2rem] border-x border-t border-white/10 bg-slate-950/90 shadow-[0_-20px_60px_rgba(0,0,0,0.45)]' : 'overflow-hidden border border-white/10 bg-slate-950/80 shadow-soft'}>
            {/* A tenant's accent only paints decorative chrome — never button
                or text backgrounds, where an arbitrary hex could land
                unreadable against the card. */}
            {tenantColor && <div className="h-1 w-full" style={{ backgroundColor: tenantColor }} />}
            <div className={`bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.12),transparent_25%),radial-gradient(circle_at_bottom_right,rgba(168,85,247,0.14),transparent_25%)] ${isNativeApp ? 'px-6 pt-3 pb-28' : 'p-8'}`}>
              {isNativeApp && <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-white/15" aria-hidden="true" />}
              <div className="flex items-center justify-between mb-6 animate-fade-in-up">
                <div>
                  <p className="text-sm text-brand-200 uppercase tracking-[0.3em]" style={tenantColor ? { color: tenantColor } : undefined}>{tr('Sign in')}</p>
                  <h2 className="text-3xl font-bold text-white">{tr('Welcome back')}</h2>
                  {tenant && <p className="mt-1 text-sm font-medium text-slate-200">{tenant.name}</p>}
                  {/* A remembered school (#934): one tap back to the normal sign-in. */}
                  {tenant?.kind === 'path' && (
                    <button type="button" onClick={() => { forgetTenantCode(); setTenant(null) }} className="mt-0.5 text-xs text-sky-200 hover:text-white underline">{tr('Not from {school}?', { school: tenant.name })}</button>
                  )}
                  {!tenant && !codeOpen && (
                    <button type="button" onClick={() => setCodeOpen(true)} className="mt-1 text-xs text-sky-200 hover:text-white underline">{tr('Have a school code?')}</button>
                  )}
                </div>
                {!isNativeApp && <img src={logoSrc} alt={logoAlt} className="w-12 h-12 object-contain" />}
              </div>

              {codeOpen && !tenant && (
                <form onSubmit={submitSchoolCode} className="mb-4 rounded-2xl border border-white/10 bg-white/5 p-3">
                  <label htmlFor="login-school-code" className="text-sm font-medium text-white">{tr('Your school’s code')}</label>
                  <p className="text-xs text-slate-400">{tr('Your adviser gives you this. Then you can sign in with your school account if your school uses one.')}</p>
                  <div className="mt-2 flex gap-2">
                    <input id="login-school-code" className="input flex-1" value={codeVal} onChange={(e) => setCodeVal(e.target.value)} placeholder="cisd-12345" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                    <button type="submit" className="btn-secondary" disabled={!codeVal.trim() || codeBusy} data-no-success>{codeBusy ? tr('Checking…') : tr('Use code')}</button>
                  </div>
                  {codeErr && <p role="alert" className="mt-2 text-xs text-rose-300">{codeErr}</p>}
                  <button type="button" onClick={() => { setCodeOpen(false); setCodeErr('') }} className="mt-2 text-xs text-slate-400 underline">{tr('Cancel')}</button>
                </form>
              )}

              {pinAvailable && <div className="mb-4 inline-flex rounded-full bg-white/10 p-1 animate-fade-in-up" style={{ animationDelay: '100ms' }}>
                <button
                  type="button"
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${mode === 'password' ? 'bg-slate-900 text-white' : 'text-slate-300 hover:text-white'}`}
                  onClick={() => setMode('password')}
                >
                  {tr('Password')}
                </button>
                <button
                  type="button"
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${mode === 'pin' ? 'bg-slate-900 text-white' : 'text-slate-300 hover:text-white'}`}
                  onClick={() => setMode('pin')}
                >
                  {tr('PIN')}
                </button>
              </div>}

              {enroll ? (
                <form onSubmit={onEnrollSubmit} className="space-y-4">
                  <div className="text-center">
                    <ShieldCheck className="w-10 h-10 text-amber-400 mx-auto mb-2" />
                    <h3 className="font-semibold text-white">{tr('Two-factor authentication required')}</h3>
                    <p className="mt-1 text-sm text-slate-300">
                      {tr('This account can see student records, so it needs an authenticator app. Scan the code below, then enter the 6-digit code to finish signing in.')}
                    </p>
                  </div>

                  <div className="flex justify-center">
                    <canvas ref={enrollQrRef} className="rounded-lg bg-white p-2" />
                  </div>

                  {enrollSetup?.secret && (
                    <p className="text-center text-xs text-slate-400">
                      {tr("Can't scan? Enter this key:")}{' '}<code className="text-slate-200">{enrollSetup.secret}</code>
                    </p>
                  )}

                  {enrollSetup?.backupCodes?.length > 0 && (
                    <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
                      <div className="font-semibold mb-1">{tr('Save these backup codes now')}</div>
                      <div className="font-mono leading-5 break-all">{enrollSetup.backupCodes.join('  ')}</div>
                      <div className="mt-1">{tr('They are shown once and are the only way in if you lose your device.')}</div>
                    </div>
                  )}

                  <div>
                    <label className="label text-slate-300" htmlFor="enroll-code">{tr('Authenticator code')}</label>
                    <CodeBoxes id="enroll-code" value={enrollCode} onChange={setEnrollCode} error={err} done={codeDone} autoFocus />
                  </div>

                  {errBox}

                  <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy || enrollCode.length !== 6 || !enrollSetup}>
                    {busy ? tr('Verifying…') : <>{tr('Turn on and sign in')}{' '}<ArrowRight className="w-4 h-4" /></>}
                  </button>
                </form>
              ) : totpPending ? (
                phoneMode ? (
                  <div className="space-y-5">
                    <PhoneApprovalStep tempToken={tempToken} onApproved={onPhoneApproved} onDenied={onPhoneDenied} />
                    {errBox}
                    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={leavePhone}>
                      {tr('Use another way instead')}
                    </button>
                  </div>
                ) : emailMode ? (
                  <form onSubmit={onEmailCodeSubmit} className="space-y-5">
                    <div className="text-center mb-2">
                      <Mail className="w-10 h-10 text-sky-400 mx-auto mb-2" />
                      <p className="text-sm text-slate-300">
                        {emailSent ? tr('We emailed you a 6-digit code. Enter it to finish signing in.') : tr('Sending a code to your email…')}
                      </p>
                    </div>
                    <div>
                      <label className="label text-slate-300" htmlFor="email-code">{tr('Email code')}</label>
                      <CodeBoxes id="email-code" value={emailCode} onChange={setEmailCode} error={err} done={codeDone} autoFocus />
                    </div>
                    {errBox}
                    <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy || emailCode.length !== 6}>
                      {busy ? tr('Verifying…') : <>{tr('Verify')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                    <ResendCodeButton sentAt={emailSentAt} onClick={() => requestEmailCode()} busy={busy} className="w-full text-center text-sm text-sky-200 hover:text-white disabled:opacity-60" />
                    {methods.includes('totp') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setEmailMode(false); setErr('') }}>
                        {tr('Use authenticator code instead')}
                      </button>
                    )}
                    {methods.includes('passkey') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setEmailMode(false); setPasskeyMode(true); setErr('') }}>
                        {tr('Use your passkey instead')}
                      </button>
                    )}
                    {phoneButton}
                  </form>
                ) : pictureMode ? (
                  <div className="space-y-5">
                    <div className="text-center mb-2">
                      <p className="text-sm text-slate-300">{tr('Tap your picture in each step')}</p>
                    </div>
                    {pictureSets
                      ? <PictureKeySteps key={pictureTry} sets={pictureSets} onDone={onPictureDone} shuffle dark disabled={busy} />
                      : !err && <p className="text-center text-sm text-slate-400">{tr('Loading…')}</p>}
                    {busy && <p className="text-center text-sm text-slate-300">{tr('Verifying…')}</p>}
                    {errBox}
                    {methods.includes('passkey') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={leavePicture(() => setPasskeyMode(true))}>
                        {tr('Use your passkey instead')}
                      </button>
                    )}
                    {methods.includes('totp') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={leavePicture()}>
                        {tr('Use authenticator code instead')}
                      </button>
                    )}
                    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={leavePicture(() => setBackupMode(true))}>
                      {tr('Lost your device? Use a backup code')}
                    </button>
                  </div>
                ) : passkeyMode ? (
                  <div className="space-y-5">
                    <div className="text-center mb-2">
                      <KeyRound className="w-10 h-10 text-sky-400 mx-auto mb-2" />
                      <p className="text-sm text-slate-300">{tr('Confirm it’s you with your passkey')}</p>
                    </div>
                    {errBox}
                    <button type="button" onClick={onPasskey} className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy}>
                      {busy ? tr('Waiting for passkey…') : <>{tr('Use passkey')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                    {methods.includes('totp') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setPasskeyMode(false); setErr('') }}>
                        {tr('Use authenticator code instead')}
                      </button>
                    )}
                    {methods.includes('email') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={useEmailInstead}>
                        {tr('Email me a code instead')}
                      </button>
                    )}
                    {phoneButton}
                    {pictureButton}
                    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setPasskeyMode(false); setBackupMode(true); setErr('') }}>
                      {tr('Lost your device? Use a backup code')}
                    </button>
                  </div>
                ) : backupMode ? (
                  <form onSubmit={onBackupSubmit} className="space-y-5">
                    <div className="text-center mb-2">
                      <ShieldCheck className="w-10 h-10 text-sky-400 mx-auto mb-2" />
                      <p className="text-sm text-slate-300">{tr('Enter one of your backup codes')}</p>
                    </div>
                    <div>
                      <label className="label text-slate-300" htmlFor="backup-code">{tr('Backup code')}</label>
                      <input
                        id="backup-code"
                        type="text"
                        required
                        className="input bg-slate-900/80 text-white border-white/10 font-mono"
                        placeholder="e.g. a1b2c3d4"
                        value={backupCode}
                        onChange={(e) => setBackupCode(e.target.value)}
                      />
                    </div>
                    {errBox}
                    <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy}>
                      {busy ? tr('Verifying…') : <>{tr('Verify backup code')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                    {methods.includes('totp') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setBackupMode(false); setErr('') }}>
                        {tr('Use authenticator code instead')}
                      </button>
                    )}
                    {methods.includes('passkey') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setBackupMode(false); setPasskeyMode(true); setErr('') }}>
                        {tr('Use your passkey instead')}
                      </button>
                    )}
                  </form>
                ) : (
                  <form onSubmit={onTotpSubmit} className="space-y-5">
                    <div className="text-center mb-2">
                      <ShieldCheck className="w-10 h-10 text-sky-400 mx-auto mb-2" />
                      <p className="text-sm text-slate-300">{tr('Enter the 6-digit code from your authenticator app')}</p>
                    </div>
                    <div>
                      <label className="label text-slate-300" htmlFor="totp-code">{tr('Authenticator code')}</label>
                      <CodeBoxes id="totp-code" value={totpCode} onChange={setTotpCode} error={err} done={codeDone} autoFocus />
                    </div>
                    {errBox}
                    <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold" disabled={busy || totpCode.length !== 6}>
                      {busy ? tr('Verifying…') : <>{tr('Verify')}{' '}<ArrowRight className="w-4 h-4" /></>}
                    </button>
                    <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setBackupMode(true); setErr('') }}>
                      {tr('Use a backup code instead')}
                    </button>
                    {pictureButton}
                    {methods.includes('passkey') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={() => { setPasskeyMode(true); setErr('') }}>
                        {tr('Use a passkey instead')}
                      </button>
                    )}
                    {methods.includes('email') && (
                      <button type="button" className="w-full text-center text-sm text-sky-200 hover:text-white" onClick={useEmailInstead}>
                        {tr('Email me a code instead')}
                      </button>
                    )}
                    {phoneButton}
                  </form>
                )
              ) : (
              <form onSubmit={onSubmit} className="space-y-5">
                <SocialSignIn />
                <div className="animate-fade-in-up" style={{ animationDelay: '200ms' }}>
                  <label className="label text-slate-300" htmlFor="email">{tr('Email or username')}</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="email" type="text" inputMode="email" autoCapitalize="none" spellCheck={false} required autoComplete="username"
                      className="input pl-9 bg-slate-900/80 text-white border-white/10"
                      placeholder={tr('you@school.edu')}
                      value={email} onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>
                {ssoActive && (
                  <div className="rounded-2xl border border-sky-500/20 bg-sky-500/10 px-4 py-3 text-sm text-sky-100 animate-fade-in-up" style={{ animationDelay: '300ms' }}>
                    <span className="inline-flex items-center gap-2 font-semibold"><Building2 className="w-4 h-4" /> {offeredSso.displayName}</span>
                    <div className="mt-1">{tr('Your school uses single sign-on — leave the password blank and press Sign in.')}</div>
                  </div>
                )}

                {isAdmin && mode === 'password' ? (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100 animate-fade-in-up" style={{ animationDelay: '300ms' }}>
                    {tr('Admin — click Sign in to continue (no password needed).')}
                  </div>
                ) : (
                  <div className="animate-fade-in-up" style={{ animationDelay: '300ms' }}>
                    <div className="flex items-center justify-between gap-4">
                      <label className="label text-slate-300" htmlFor="credential">{mode === 'pin' ? tr('4-digit PIN') : tr('Password')}</label>
                      {/* An SSO student has no VolunTrack password, so a reset link would lead nowhere. */}
                      {!ssoActive && (
                        <Link to={mode === 'pin' ? '/reset-pin' : '/forgot-password'} className="text-xs text-sky-200 hover:text-white">
                          {mode === 'pin' ? tr('Forgot PIN?') : tr('Forgot?')}
                        </Link>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        id="credential"
                        type={showCredential ? 'text' : 'password'}
                        required={!ssoActive}
                        disabled={ssoActive}
                        autoComplete={mode === 'pin' ? 'one-time-code' : 'current-password'}
                        inputMode={mode === 'pin' ? 'numeric' : 'text'}
                        pattern={mode === 'pin' ? '[0-9]*' : undefined}
                        className={`input pl-9 pr-10 bg-slate-900/80 text-white border-white/10${ssoActive ? ' opacity-50 cursor-not-allowed' : ''}`}
                        placeholder={ssoActive ? tr('Not needed for single sign-on') : mode === 'pin' ? '••••' : '••••••••'}
                        value={ssoActive ? '' : mode === 'pin' ? pin : password}
                        onChange={(e) => (mode === 'pin' ? setPin(e.target.value) : setPassword(e.target.value))}
                      />
                      {!ssoActive && (
                        <button
                          type="button"
                          onClick={() => setShowCredential((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                          tabIndex={-1}
                          title={showCredential ? tr('Hide') : tr('Show')}
                        >
                          {showCredential ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {canKeep && mode === 'password' && (
                  <label className="flex items-start gap-3 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={keep}
                      onChange={(e) => setKeep(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-white/20 bg-slate-900/70 accent-brand-500"
                    />
                    <span>
                      {tr('Keep me signed in')}
                      <span className="block text-xs text-slate-400">{tr('You’ll unlock the app with Face ID, your fingerprint or your passcode.')}</span>
                    </span>
                  </label>
                )}

                {needsCaptcha && (
                  <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="login" className="animate-fade-in-up" />
                )}

                {errBox}

                <button type="submit" className="btn-primary w-full py-3 text-sm font-semibold animate-fade-in-up" style={{ animationDelay: '400ms' }} disabled={busy || (needsCaptcha && !captchaToken)}>
                  {busy
                    ? (ssoActive ? tr('Redirecting…') : mode === 'pin' ? tr('Unlocking…') : tr('Signing in…'))
                    : (mode === 'pin' ? <>{tr('Unlock')}{' '}<ArrowRight className="w-4 h-4" /></> : <>{tr('Sign in')}{' '}<ArrowRight className="w-4 h-4" /></>)}
                </button>

                {/* A school admin or staff member on the SSO domain still needs the
                    password form, so this escape hatch must stay reachable. */}
                {ssoActive && (
                  <button
                    type="button"
                    className="w-full text-center text-sm text-sky-200 hover:text-white"
                    onClick={() => setForcePassword(true)}
                  >
                    {tr('Use a VolunTrack password instead')}
                  </button>
                )}
              </form>
              )}

              <div className="mt-6 flex justify-center">
                <LanguagePicker compact />
              </div>
              <div className="mt-3 flex justify-center">
                <AccessibilitySettings compact />
              </div>

              <div className="mt-4 text-center text-sm text-slate-400">
                {tr('New to VolunTrack?')}{' '}
                <Link to={tenant?.schoolCode ? `/join/${tenant.schoolCode}` : '/register'} className="text-sky-200 font-semibold hover:text-white">{tenant?.schoolCode ? tr('Join {school}', { school: tenant.name }) : tr('Create an account')}</Link>
              </div>


              <div className="mt-4 text-center text-sm text-slate-400">
                {isMobile ? tr('Syncing from laptop?') : tr('Syncing from mobile?')}{' '}
                <Link to="/sync-login" className="text-sky-200 font-semibold hover:text-white">{tr('Use sync PIN')}</Link>
              </div>

            </div>
          </Card>

          {!isNativeApp && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/40 to-transparent" />}
        </div>
      </div>

      {/* Apps (#1667): a short animation while it signs in. */}
      {isNativeApp && busy && (
        <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center bg-[#071117]/70 backdrop-blur-md animate-fade-in" role="status" aria-live="polite">
          {/* The logo is given its size and centred by the grid: an absolutely
              placed image with only insets keeps its own size in iOS (#1675). */}
          <div className="relative grid h-20 w-20 shrink-0 place-items-center">
            <span className="absolute inset-0 rounded-full border-4 border-white/10" />
            <span className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-brand-400" style={{ animationDuration: '900ms' }} />
            <img src={`${import.meta.env.BASE_URL}app-icon.png`} alt="" width="56" height="56" className="relative block h-14 w-14 rounded-full object-cover" />
          </div>
          <p className="mt-5 text-base font-semibold text-white">{tr('Signing you in')}</p>
          <p className="mt-1 text-sm text-earth-300">{tr('Getting your hours ready')}</p>
        </div>
      )}
      <Toast open={toast} onClose={() => setToast(false)}>{tr('Welcome back!')}</Toast>
    </div>
  )
}

function FeatureCard({ title, description }) {

  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-soft backdrop-blur">
      <div className="text-base font-semibold text-white">{title}</div>
      <p className="mt-2 text-sm leading-6 text-slate-300">{description}</p>
    </div>
  )
}
