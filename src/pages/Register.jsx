import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { RESEND_WAIT_MS, formatWait } from '@/lib/resendWait'
import SocialSignIn from '@/components/SocialSignIn.jsx'
import { useState, useEffect, useId } from 'react'
import { Mail, Lock, User as UserIcon, ArrowRight, School, GraduationCap, Hash, Hand, Check, Users, Cake, Globe, Building2, AtSign, Ticket, KeyRound, Bell, Unlink } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { SCHOOL_GRADES, gradeOptionLabel } from '@policy'
import { checkSignupAge } from '@ageRules'
import { markWelcomePending, clearWelcomePending } from '@/lib/welcome.js'
import { cleanInviteCode, readInvite, rememberInvite, clearInvite } from '@/lib/invite.js'
import { useSeo } from '@/hooks/useSeo.js'
import { tr, LANGUAGES, language as appLanguage, setLanguage } from '@/lib/i18n.js'
import { EARLY_ACCESS_INSTAGRAM } from '@/lib/earlyAccess.js'
import LanguagePicker from '@/components/LanguagePicker.jsx'

// Remembers, on this device only, that a too-young date of birth was entered
// for a role, so going back and picking an older year doesn't get around the
// age rules (FTC COPPA guidance on neutral age screens). Never sent to the
// server. Expires after a day so a family sharing one device isn't locked
// out for good — e.g. a parent signing up after their child tried.
import LegalSummary from '@/components/LegalSummary.jsx'
import { legalAudienceFor } from '@/lib/legal.js'
import PasswordInput from '@/components/PasswordInput.jsx'
import { saveChallengeEverywhere } from '@/lib/challengeSync.js'
import { todayLocal } from '@/utils/date.js'
import { siteUrl } from '@/lib/appRoles.js'
import { isNativeApp } from '@/lib/platform.js'
import DisabledHint from '@/components/DisabledHint.jsx'
import ChoiceButtons from '@/components/ChoiceButtons.jsx'
import { fitsChoiceButtons } from '@/lib/choiceButtons.js'
import UsernameAvailability from '@/components/UsernameAvailability.jsx'
import { useUsernameAvailability } from '@/hooks/useUsernameAvailability.js'
const AGE_GATE_KEY = 'voluntrack:age_gate'
const AGE_GATE_TTL_MS = 24 * 60 * 60 * 1000

function readAgeGate(role) {
  try {
    const at = JSON.parse(localStorage.getItem(AGE_GATE_KEY) || '{}')[role]
    return typeof at === 'number' && Date.now() - at < AGE_GATE_TTL_MS
  } catch {
    return false
  }
}

function recordAgeGate(role) {
  try {
    const gate = JSON.parse(localStorage.getItem(AGE_GATE_KEY) || '{}')
    localStorage.setItem(AGE_GATE_KEY, JSON.stringify({ ...gate, [role]: Date.now() }))
  } catch {
    // Storage unavailable (private mode): the server-side rules still apply.
  }
}

const AGE_GATED_MESSAGE = 'A younger date of birth was entered for this account type on this device, so it can\'t be created here right now. Ask a parent or guardian for help.'

// Matches SIGNUP_CODE_RESEND_SECONDS in server/routes/auth.js.

function todayIso() {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// The account-type cards (#1364): a coloured icon, one short line and a few
// tags each, so all five choices fit on one screen.
const ROLES = [
  {
    id: 'student',
    label: tr("I'm a Student"),
    description: tr('Log your hours, join your school and share your record.'),
    tags: [tr('Log hours'), tr('Earn badges'), tr('Reports for school')],
    icon: GraduationCap,
    tint: 'bg-brand-500/15 text-brand-600 dark:text-brand-300',
  },
  {
    id: 'volunteer',
    label: tr("I'm a Volunteer Task Maker"),
    description: tr('Post events, take sign-ups and sign your volunteers’ hours.'),
    tags: [tr('Post events'), tr('QR check-in'), tr('Waitlists')],
    icon: Hand,
    tint: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
  },
  {
    id: 'parent',
    label: tr("I'm a Parent"),
    description: tr('Follow your child’s hours. You’ll need their link code from Settings → Family.'),
    tags: [tr('See their hours'), tr('Weekly goal'), tr('Cheer them on')],
    icon: Users,
    tint: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  },
]

// Schools, clubs and districts sign up on their own pages (#1364: cards, not
// two lines of text).
const ORG_CARDS = [
  {
    to: '/school/register',
    label: tr('School or club'),
    description: tr('Free for clubs up to 50 students.'),
    tags: [tr('Approve hours'), tr('Goals')],
    icon: School,
    tint: 'bg-violet-500/15 text-violet-600 dark:text-violet-300',
  },
  {
    to: '/organization/register',
    label: tr('District or multi-school'),
    description: tr('For districts and groups of schools. Nonprofits that host events should sign up as a Volunteer Task Maker.'),
    tags: [tr('Many schools'), tr('Shared rules')],
    icon: Building2,
    tint: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
  },
]

const Tag = ({ children }) => (
  <span className="rounded-full bg-earth-100 dark:bg-white/5 px-2 py-0.5 text-[0.6875rem] text-earth-600 dark:text-earth-300">{children}</span>
)

// /register/:who (#813): a page per kind of account, so a shared link (or a
// Linktree button) opens the form with that account type already picked and
// shows its own preview picture. Plain /register keeps the generic page.
const ROLE_PAGES = {
  student: {
    role: 'student',
    title: () => tr('Student Sign Up'),
    description: () => tr('Create a free student account: log volunteer hours, join your school, set goals and share your hours.'),
  },
  parent: {
    role: 'parent',
    title: () => tr('Parent Sign Up'),
    description: () => tr("Create a free parent account to follow your child's volunteer hours, cheer them on and set a weekly goal together."),
  },
  organizer: {
    role: 'volunteer',
    title: () => tr('Volunteer Task Maker Sign Up'),
    description: () => tr('Create a free account to post volunteer events, take sign-ups, check volunteers in and sign their hours.'),
  },
}

const WHO_FOR_ROLE = { student: 'student', volunteer: 'organizer', parent: 'parent' }

// The sign-up form kept across the reload a language change does (#840).
const SIGNUP_DRAFT_KEY = 'voluntrack:signup-draft'
function takeSignupDraft() {
  try {
    // Cleared after the page mounts, not here: React may run this twice.
    const raw = sessionStorage.getItem(SIGNUP_DRAFT_KEY)
    const draft = raw ? JSON.parse(raw) : null
    if (!draft || typeof draft !== 'object') return {}
    const keep = ['name', 'email', 'username', 'school', 'grade', 'studentIdNumber', 'schoolCode', 'dateOfBirth', 'parentEmail', 'earlyAccessCode']
    return Object.fromEntries(keep.filter((k) => typeof draft[k] === 'string').map((k) => [k, draft[k]]))
  } catch { return {} }
}

export default function Register({ who } = {}) {
  const rolePage = ROLE_PAGES[who] || null
  useSeo(rolePage ? {
    title: rolePage.title(),
    description: rolePage.description(),
    path: `/register/${who}`,
    image: `/og/register-${who}.png`,
  } : {
    title: tr('Create an Account'),
    description: tr('Create a free VolunTrack account to start tracking volunteer hours, setting goals, and earning badges.'),
    path: '/register',
    image: '/og/register.png',
  })

  const { sendSignupCode, register } = useAuth()
  const nav = useNavigate()
  const location = useLocation()
  // Typed twice so a typo doesn't lock them out (#831). Never sent.
  const [confirmPw, setConfirmPw] = useState('')
  // The page decides the account type; /register itself is only the picker.
  const role = rolePage?.role || 'student'
  const currentRole = ROLES.find((r) => r.id === role)
  const CurrentRoleIcon = currentRole.icon
  // A school's join link (/join/:code, #491) sends new students here with
  // ?school=<code>, so the code is already filled in and Welcome links it.
  const [params] = useSearchParams()
  // A friend's invite (#493): from the link itself, or kept on this device
  // since they opened /invite/<code>.
  const [inviteCode] = useState(() => {
    const fromUrl = cleanInviteCode(params.get('invite'))
    if (fromUrl) rememberInvite(fromUrl)
    return fromUrl || readInvite()
  })
  // Coming back from Google or Apple (#661): the email is verified, so there is
  // no password and no emailed code, just the rest of the form.
  const socialTicket = params.get('social') || ''
  const [form, setForm] = useState(() => ({ name: '', email: socialTicket ? String(params.get('email') || '') : '', password: '', school: '', grade: '', studentIdNumber: '', schoolCode: String(params.get('school') || '').trim().slice(0, 40), dateOfBirth: '', parentEmail: '', username: '', earlyAccessCode: String(params.get('early') || '').trim().slice(0, 24), ...takeSignupDraft() }))
  // Is the optional username free? Asked while typing (#1824), students and parents only.
  const usernameStatus = useUsernameAvailability(role !== 'volunteer' ? form.username : '')
  useEffect(() => { try { sessionStorage.removeItem(SIGNUP_DRAFT_KEY) } catch { /* storage blocked */ } }, [])
  // Invite-only until launch (Dec 22, 2026): ask for the early-access code
  // only while the switch is on.
  const [earlyAccess, setEarlyAccess] = useState(false)
  useEffect(() => {
    let live = true
    fetch(`${import.meta.env.VITE_API_URL || '/api'}/settings/early-access`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.on) setEarlyAccess(true) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  // Picking a preferred language reloads the page in it (#840); what was
  // typed (never the password) is kept for this tab and put back above.
  const onPickLanguage = (e) => {
    const { password: _pw, ...draft } = form
    try { sessionStorage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(draft)) } catch { /* storage blocked: the form just starts empty */ }
    setLanguage(e.target.value)
  }
  // The grades the school behind the code has (#581), so the picker offers
  // only those. Looked up once the code looks complete.
  const [codeGrades, setCodeGrades] = useState([])
  // Whether the code finds a school, shown under the box as it's typed:
  // { status: 'idle' | 'found' | 'missing', name }. A wrong code used to pass
  // silently and only fail after the account was made.
  const [codeSchool, setCodeSchool] = useState({ status: 'idle', name: '' })
  useEffect(() => {
    const pin = String(form.schoolCode || '').trim().toLowerCase()
    if (pin.length < 4) { setCodeGrades([]); setCodeSchool({ status: 'idle', name: '' }); return undefined }
    let live = true
    const t = setTimeout(() => {
      fetch(`${import.meta.env.VITE_API_URL || '/api'}/school/info?pin=${encodeURIComponent(pin)}`)
        .then((r) => (r.ok ? r.json() : r.status === 404 ? { missing: true } : null))
        .then((d) => {
          if (!live) return
          setCodeGrades(d?.school?.grades || [])
          if (d?.school?.name) {
            setCodeSchool({ status: 'found', name: d.school.name })
            // Fill in the school's name for them when they left it empty.
            setForm((f) => (f.school ? f : { ...f, school: d.school.name }))
          } else setCodeSchool({ status: d?.missing ? 'missing' : 'idle', name: '' })
        })
        .catch(() => { if (live) { setCodeGrades([]); setCodeSchool({ status: 'idle', name: '' }) } })
    }, 400)
    return () => { live = false; clearTimeout(t) }
  }, [form.schoolCode])
  // Set once an under-13 sign-up is waiting on its parent's emailed approval.
  const [awaitingParent, setAwaitingParent] = useState('')
  // The checked form, kept while the person enters the emailed code (#310).
  const [pendingSignup, setPendingSignup] = useState(null)
  const [emailCode, setEmailCode] = useState('')
  const [resendAt, setResendAt] = useState(0)
  const [resent, setResent] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [toast, setToast] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [agreed, setAgreed] = useState(false)
  // Personal challenges (#1498): asked here, off unless ticked; changeable any time.
  const [joinChallenge, setJoinChallenge] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  // Turnstile tokens are single-use — bump this to remount the widget for a
  // fresh token after a failed attempt.
  const [captchaKey, setCaptchaKey] = useState(0)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    setIsMobile(mq.matches)
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // Ticks the "Resend in Ns" countdown while it runs.
  useEffect(() => {
    if (!pendingSignup || now >= resendAt) return undefined
    const t = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [pendingSignup, now, resendAt])
  useEffect(() => { if (pendingSignup) setNow(Date.now()) }, [pendingSignup, resendAt])

  const onChange = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  // Age rules (server/ageRules.js). The date of birth is sent with the sign-up
  // so the server can apply them too, and is never stored.
  const ageCheck = checkSignupAge(role, form.dateOfBirth)
  // Bumped after recordAgeGate() so the form re-reads the device lock.
  const [, setAgeGateTick] = useState(0)
  const ageGated = readAgeGate(role)
  // An under-13 date entered earlier on this device still counts for students.
  const under13 = role === 'student' && Boolean(form.dateOfBirth) && (ageCheck.under13 || ageGated)
  // 20 or older choosing Student: likely a parent or teacher (a hint only).
  const grownUp = role === 'student' && Number.isFinite(ageCheck.age) && ageCheck.age >= 20

  // Recorded as soon as a too-young date is entered (on leaving the field),
  // not on submit: the parent-email field appearing would otherwise show a
  // child which date to change before anything was remembered.
  const onDobBlur = () => {
    if (ageCheck.tooYoung) recordAgeGate(role)
    else if (role === 'student' && ageCheck.under13) recordAgeGate('student')
    else return
    setAgeGateTick((n) => n + 1)
  }

  const onSubmit = async (e) => {
    e.preventDefault()
    setErr('')
    if (!socialTicket && form.password.length < 8) { setErr(tr('Password must be at least 8 characters.')); return }
    if (!socialTicket && form.password !== confirmPw) { setErr(tr("Passwords don't match.")); return }
    if (ageCheck.error) {
      if (ageCheck.tooYoung) recordAgeGate(role)
      setErr(ageCheck.error)
      return
    }
    if (ageGated && role !== 'student') { setErr(AGE_GATED_MESSAGE); return }
    if (under13) recordAgeGate('student')
    if (under13 && !form.parentEmail.trim()) { setErr(tr("Enter your parent or guardian's email address.")); return }
    if (role === 'student' && codeSchool.status === 'missing') { setErr(tr('No school uses that school code. Check it, or leave the box empty and add it later in Settings.')); return }
    if (role !== 'volunteer' && form.username.trim() && !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(form.username.trim())) { setErr(tr('Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).')); return }
    if (!agreed) { setErr(tr('Please agree to the Terms of Service and Privacy Policy.')); return }
    if (!socialTicket && turnstileEnabled && !captchaToken) { setErr(tr('Please complete the CAPTCHA below.')); return }
    const signup = { ...form, role, under13, parentEmail: under13 ? form.parentEmail.trim() : '', inviteCode: inviteCode || undefined, username: role !== 'volunteer' ? form.username.trim() : '' }
    setBusy(true)
    if (socialTicket) {
      try { await createAccount({ ...signup, socialTicket }, '') } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
      return
    }
    try {
      const sent = await sendSignupCode({ ...signup, turnstileToken: captchaToken })
      // No backend: register() makes a local demo account, which needs no code.
      if (sent.offline) { await createAccount(signup, ''); return }
      setPendingSignup(signup)
      setEmailCode('')
      setResendAt(Date.now() + RESEND_WAIT_MS)
    } catch (e) {
      setErr(e.message)
    } finally {
      // The CAPTCHA token is spent either way; the code step needs a fresh one to resend.
      setCaptchaToken('')
      setCaptchaKey((k) => k + 1)
      setBusy(false)
    }
  }

  const createAccount = async (signup, code) => {
    // Set before register() rather than after: the new session makes
    // PublicOnly redirect straight to "/", and Home() reads this note to send
    // a new student or volunteer on to /welcome — which also joins the school
    // code and shows whether it worked. Withdrawn below if no session results.
    const wantsWelcome = signup.role === 'student'
    if (wantsWelcome) markWelcomePending({ schoolCode: signup.role === 'student' ? signup.schoolCode : '' })
    try {
      const user = await register({ ...signup, emailCode: code })
      if (user) clearInvite()
      if (user?.id && signup.role === 'student') {
        saveChallengeEverywhere(user.id, joinChallenge ? { joined: true, n: 1, start: todayLocal() } : { off: true, n: 0 })
      }
      if (user?.pendingParentalConsent) {
        clearWelcomePending()
        setAwaitingParent(signup.parentEmail)
        return
      }
      setToast(true)
      // The welcome step is already on screen by now; a late nav('/') would
      // pull the student off it onto the dashboard.
      if (!wantsWelcome) setTimeout(() => nav('/', { replace: true }), 600)
    } catch (e) {
      clearWelcomePending()
      setErr(e.message)
    }
  }

  const onVerify = async (e) => {
    e.preventDefault()
    setErr('')
    if (!/^\d{6}$/.test(emailCode)) { setErr(tr('Enter the 6-digit code from the email.')); return }
    setBusy(true)
    try {
      await createAccount(pendingSignup, emailCode)
    } finally {
      setBusy(false)
    }
  }

  const onResend = async () => {
    setErr('')
    if (turnstileEnabled && !captchaToken) { setErr(tr('Please complete the CAPTCHA below.')); return }
    setBusy(true)
    try {
      await sendSignupCode({ ...pendingSignup, turnstileToken: captchaToken })
      setEmailCode('')
      setResendAt(Date.now() + RESEND_WAIT_MS)
      setResent(true)
    } catch (e) {
      setErr(e.message)
    } finally {
      setCaptchaToken('')
      setCaptchaKey((k) => k + 1)
      setBusy(false)
    }
  }

  const backToForm = () => {
    setPendingSignup(null)
    setEmailCode('')
    setResent(false)
    setErr('')
  }

  if (awaitingParent) {
    return (
      <div className="min-h-screen grid place-items-center px-4 py-8 page-shell">
        <div className="w-full max-w-lg">
          <Card padded={false} className="p-7 text-center">
            <Mail className="w-10 h-10 mx-auto mb-3 text-brand-600" />
            <h1 className="text-2xl font-bold mb-2">{tr('Ask your parent to check their email')}</h1>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-2">
              {tr('We sent a message to')}{' '}<strong>{awaitingParent}</strong>{tr('. Your account is ready as soon as they approve it — then sign in with the email and password you just chose.')}
            </p>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-6">
              {tr("If they don't answer within 14 days, the account is deleted and you can sign up again.")}
            </p>
            <Link to="/login" className="btn-primary inline-flex justify-center">{tr('Go to sign in')}</Link>
          </Card>
        </div>
      </div>
    )
  }

  if (pendingSignup) {
    const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000))
    return (
      <div className="min-h-screen grid place-items-center px-4 py-8 page-shell">
        <div className="w-full max-w-lg">
          <Card padded={false} className="p-7">
            <Mail className="w-10 h-10 mx-auto mb-3 text-brand-600" />
            <h1 className="text-2xl font-bold mb-2 text-center">{tr('Check your email')}</h1>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-6 text-center">
              {tr('We sent a 6-digit code to')}{' '}<strong>{pendingSignup.email.trim()}</strong>{tr('. Enter it below to create your account. It expires in 10 minutes.')}
            </p>
            <form onSubmit={onVerify} className="space-y-4">
              <div>
                <label className="label" htmlFor="register-email-code">{tr('Verification code')}</label>
                <input
                  id="register-email-code"
                  className="input text-center text-2xl tracking-[0.4em] font-semibold"
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  autoFocus
                  required
                />
              </div>

              {err && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg animate-shake">{err}</div>}
              {resent && !err && <div className="text-sm text-brand-700 dark:text-brand-300">{tr('We sent a new code. Only the newest one works.')}</div>}

              <button type="submit" className="btn-primary w-full" disabled={busy || emailCode.length !== 6}>
                {busy ? tr('Creating account…') : <>{tr('Verify and create account')}{' '}<ArrowRight className="w-4 h-4" /></>}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-earth-200 dark:border-earth-800 space-y-3 text-center text-sm text-earth-500 dark:text-earth-400">
              <p>{tr("Didn't get it? Check your spam folder, or send a new one.")}</p>
              {resendIn === 0 && <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="register" />}
              <button
                type="button"
                className="btn-secondary w-full"
                onClick={onResend}
                disabled={busy || resendIn > 0 || (turnstileEnabled && !captchaToken)}
              >
                {resendIn > 0 ? tr('Send a new code in {time}', { time: formatWait(resendIn) }) : tr('Send a new code')}
              </button>
              <button type="button" onClick={backToForm} className="text-brand-700 dark:text-brand-300 font-medium hover:underline">
                {tr('Use a different email')}
              </button>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen grid place-items-center px-4 py-8 page-shell">
      <div className="w-full max-w-lg">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-6 animate-fade-in-up">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-10 h-10 object-contain" />
          <span className="font-display font-bold text-2xl">VolunTrack</span>
        </Link>

        <Card padded={false} className="p-5 sm:p-7 animate-fade-in-up" style={{ animationDelay: '100ms' }}>
          {!rolePage ? (
            <>
              {/* Step 1 (#815): only "who are you?". Each choice opens its own page
                  (/register/student|parent|organizer) with just that account's
                  fields; ?school=, ?invite= and ?social= ride along. */}
              <h1 className="text-2xl font-bold mb-1 animate-fade-in-up" style={{ animationDelay: '150ms' }}>{tr('Create your account')}</h1>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-6 animate-fade-in-up" style={{ animationDelay: '200ms' }}>{tr('Who are you signing up as?')}</p>
              {socialTicket && (
                <p className="text-sm rounded-lg bg-brand-500/10 text-brand-800 dark:text-brand-200 px-3 py-2 mb-4">{tr('Almost done. Pick your account type, then fill in the rest. You won’t need a password: sign in with the same button next time.')}</p>
              )}
              <div className="grid gap-2">
                {ROLES.map((r, i) => (
                  <Link
                    key={r.id}
                    to={`/register/${WHO_FOR_ROLE[r.id]}${location.search}`}
                    className="group flex items-center gap-3 px-3.5 py-3 rounded-2xl border text-left transition animate-fade-in-up border-earth-200 dark:border-white/10 hover:border-brand-500 hover:bg-brand-500/5"
                    style={{ animationDelay: `${250 + i * 80}ms` }}
                  >
                    <div className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${r.tint}`}>
                      <r.icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm">{r.label}</span>
                        <span className="rounded-full bg-brand-500/15 text-brand-700 dark:text-brand-300 px-1.5 py-px text-[0.625rem] font-semibold uppercase tracking-wide">{tr('Free')}</span>
                      </div>
                      <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">{r.description}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">{r.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>
                    </div>
                    <ArrowRight className="hidden sm:block w-4 h-4 text-earth-400 shrink-0 transition group-hover:translate-x-0.5 group-hover:text-brand-500" aria-hidden="true" />
                  </Link>
                ))}
              </div>
              {/* Which student path fits by age (#1793): 13+ makes their own
                  account; under 13 needs a parent's emailed OK, or a parent
                  makes the account from their family dashboard. */}
              <div data-testid="age-paths" className="mt-3 rounded-2xl border border-earth-200 dark:border-white/10 px-3.5 py-3 text-xs text-earth-600 dark:text-earth-300 animate-fade-in-up" style={{ animationDelay: '480ms' }}>
                <p className="font-semibold text-sm text-earth-800 dark:text-earth-100">{tr('Middle or high school student?')}</p>
                <ul className="mt-1.5 space-y-1.5">
                  <li><span className="font-medium text-earth-800 dark:text-earth-100">{tr('13 or older:')}</span>{' '}{tr('choose “I’m a Student” and make your own account.')}</li>
                  <li><span className="font-medium text-earth-800 dark:text-earth-100">{tr('Under 13:')}</span>{' '}{tr('choose “I’m a Student” and enter a parent or guardian’s email. Your account opens once they approve it. No email of your own? A parent can make your account from their family dashboard.')}</li>
                </ul>
                <Link to={`/register/parent${location.search}`} className="mt-1 inline-flex min-h-11 items-center font-medium text-brand-700 dark:text-brand-300 hover:underline">{tr('Make a parent account')}</Link>
              </div>
              {/* Schools, clubs and districts sign up on their own pages. */}
              <p className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-earth-400 animate-fade-in-up" style={{ animationDelay: '500ms' }}>{tr('For schools and districts')}</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {ORG_CARDS.map((c, i) => {
                  // In the app these accounts sign up and work on the website (#1633).
                  const Card = isNativeApp ? 'a' : Link
                  const where = isNativeApp ? { href: siteUrl(c.to), target: '_blank', rel: 'noopener noreferrer' } : { to: c.to }
                  return (
                  <Card
                    key={c.to}
                    {...where}
                    className="group block px-3 py-2.5 rounded-2xl border text-left transition animate-fade-in-up border-earth-200 dark:border-white/10 hover:border-brand-500 hover:bg-brand-500/5"
                    style={{ animationDelay: `${550 + i * 80}ms` }}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-6 h-6 rounded-md grid place-items-center shrink-0 ${c.tint}`}>
                        <c.icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="font-semibold text-sm flex-1 min-w-0">{c.label}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-earth-400 shrink-0 transition group-hover:translate-x-0.5 group-hover:text-brand-500" aria-hidden="true" />
                    </div>
                    <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{c.description}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">{c.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>
                  </Card>
                  )
                })}
              </div>
              {isNativeApp && <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">{tr('School and district accounts work on the website. These open it in your browser.')}</p>}
            </>
          ) : (
            <>
              {/* Step 2: this account's details only. */}
              <div className="flex items-start gap-3 mb-6 animate-fade-in-up" style={{ animationDelay: '150ms' }}>
                <div className="w-10 h-10 rounded-xl grid place-items-center shrink-0 bg-brand-500 text-white">
                  <CurrentRoleIcon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h1 className="text-2xl font-bold">{rolePage.title()}</h1>
                  <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{currentRole.description}</p>
                  <Link to={`/register${location.search}`} className="inline-flex min-h-11 items-center text-sm text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Not you? Change account type')}</Link>
                </div>
              </div>
              {role === 'parent' && <ParentAccountFacts />}
            {socialTicket ? (
              <p className="text-sm rounded-lg bg-brand-500/10 text-brand-800 dark:text-brand-200 px-3 py-2 mb-3">{tr('Almost done. Fill in the rest. You won’t need a password: sign in with the same button next time.')}</p>
            ) : (
              <div className="mb-4"><SocialSignIn /></div>
            )}
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="animate-fade-in-up" style={{ animationDelay: '420ms' }}>
                <label htmlFor="register-language" className="label">{tr('Preferred language')}</label>
                <div className="relative">
                  <Globe className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-earth-400 pointer-events-none" aria-hidden="true" />
                  <select id="register-language" className="input pl-9 min-h-11" value={appLanguage} onChange={onPickLanguage}>
                    {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  </select>
                </div>
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('VolunTrack and your emails will use this language. You can change it later in Settings.')}</p>
              </div>
              {earlyAccess && (
                <div className="animate-fade-in-up" style={{ animationDelay: '425ms' }}>
                  <Field icon={Ticket} label={tr('Early-access code')} value={form.earlyAccessCode} onChange={onChange('earlyAccessCode')} placeholder={tr('From your invite')} autoCapitalize="characters" spellCheck={false} required />
                  <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                    {tr('VolunTrack is invite-only until launch. Your school club or a friend can give you a code.')}{' '}
                    <a href={EARLY_ACCESS_INSTAGRAM} target="_blank" rel="noopener noreferrer" className="text-brand-700 dark:text-brand-300 underline">{tr('No code? Comment the word from any of our Instagram posts and we’ll DM you one.')}</a>
                  </p>
                </div>
              )}
              <div className="animate-fade-in-up" style={{ animationDelay: '450ms' }}>
                <Field icon={UserIcon}  label={tr('Full name')} value={form.name} onChange={onChange('name')} placeholder={tr('Jane Doe')} required />
              </div>
              <div className="animate-fade-in-up" style={{ animationDelay: '500ms' }}>
                <Field icon={Mail}      label="Email" type="email" value={form.email} onChange={onChange('email')} placeholder={tr('you@email.com')} autoComplete="email" required readOnly={Boolean(socialTicket)} />
              </div>
              <div className="animate-fade-in-up" style={{ animationDelay: '550ms' }}>
                {!socialTicket && <Field icon={Lock}      label={tr('Password')} type="password" value={form.password} onChange={onChange('password')} placeholder={tr('8+ characters')} autoComplete="new-password" required />}
                {!socialTicket && <div className="mt-4"><Field icon={Lock} label={tr('Confirm password')} type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} placeholder={tr('Type it again')} autoComplete="new-password" required /></div>}
              </div>

              {role !== 'volunteer' && (
                // An optional username to sign in with instead of the email (#1619).
                <div className="animate-fade-in-up" style={{ animationDelay: '600ms' }}>
                  <Field icon={AtSign} label={tr('Username (optional)')} value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, '') }))} placeholder={tr('e.g. maya.k')} autoCapitalize="none" spellCheck={false} maxLength={30} autoComplete="off" aria-describedby="username-availability" />
                  <UsernameAvailability id="username-availability" status={usernameStatus} />
                  <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('Sign in with this or your email. You can add or change it later in Settings.')}</p>
                </div>
              )}

              <div className="animate-fade-in-up" style={{ animationDelay: '625ms' }}>
                <Field icon={Cake} label={tr('Date of birth')} type="date" value={form.dateOfBirth} onChange={onChange('dateOfBirth')} onBlur={onDobBlur} max={todayIso()} autoComplete="bday" required />
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                  {tr("Only used to check our age rules — we don't keep it.")}
                </p>
                {role === 'student' && !under13 && (
                  <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('Under 13? We’ll ask for a parent or guardian’s email so they can approve your account.')}</p>
                )}
              </div>

              {role === 'student' && grownUp && (
                // Wrong kind of account (Dec 21, 2026): a grown-up picking
                // Student is usually a parent or teacher.
                <div data-testid="grown-up-hint" role="note" className="animate-fade-in-up rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                  <p className="text-earth-700 dark:text-earth-200">{tr('Are you a parent or a teacher? Student accounts are for the person doing the volunteering.')}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
                    <Link to="/register/parent" className="inline-flex min-h-11 items-center font-medium text-brand-700 dark:text-brand-300 hover:underline">{tr('Make a parent account')}</Link>
                    <Link to="/school/register" className="inline-flex min-h-11 items-center font-medium text-brand-700 dark:text-brand-300 hover:underline">{tr('Set up a club or school')}</Link>
                  </div>
                </div>
              )}

              {role === 'student' && (
                <>
                  {under13 && (
                    <div className="animate-fade-in-up">
                      <Field icon={Mail} label={tr("Parent or guardian's email")} type="email" value={form.parentEmail} onChange={onChange('parentEmail')} placeholder={tr('parent@example.com')} autoComplete="off" required />
                      <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                        {tr("We'll email them to ask for permission. You can sign in once they approve. If your school gave you a VolunTrack account, use that instead.")}
                      </p>
                      <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                        {tr('No email of your own? A parent can make your account from their family dashboard instead.')}
                      </p>
                      {!ageCheck.under13 && (
                        <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                          {tr('An under-13 date of birth was entered on this device earlier, so a parent or guardian still needs to approve.')}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="animate-fade-in-up" style={{ animationDelay: '650ms' }}>
                    <Field icon={School}        label={tr('School / Organization')} value={form.school} onChange={onChange('school')} placeholder={tr('Lincoln High School')} />
                  </div>
                  <div className="animate-fade-in-up" style={{ animationDelay: '700ms' }}>
                    <Field icon={Hash}          label={tr('School code (optional)')} value={form.schoolCode} onChange={onChange('schoolCode')} placeholder={tr('cisd-12345')} />
                    {codeSchool.status === 'found' && <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">{tr('✓ {school}', { school: codeSchool.name })}</p>}
                    {codeSchool.status === 'missing' && <p className="text-xs text-red-500 mt-1">{tr('No school uses that code. Check it with your teacher, or leave it empty and add it later.')}</p>}
                  </div>
                  <div className="animate-fade-in-up" style={{ animationDelay: '750ms' }}>
                    <label className="label" htmlFor={fitsChoiceButtons(codeGrades) ? undefined : 'register-grade'} id="register-grade-label">{codeGrades.length ? tr('Grade') : tr('Grade (optional)')}</label>
                    {/* A school with five grades or fewer: one tap each (#1822). */}
                    {fitsChoiceButtons(codeGrades) ? (
                      <ChoiceButtons
                        id="register-grade"
                        labelledBy="register-grade-label"
                        options={codeGrades.map((g) => ({ value: g, label: gradeOptionLabel(g) }))}
                        value={form.grade}
                        onChange={(grade) => setForm((f) => ({ ...f, grade }))}
                        required
                      />
                    ) : (
                    <div className="relative">
                      <GraduationCap className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400" />
                      <select id="register-grade" className="input pl-9 min-h-11" value={form.grade} onChange={onChange('grade')} required={codeGrades.length > 0}>
                        <option value="">{tr('Select your grade')}</option>
                        {(codeGrades.length ? codeGrades : SCHOOL_GRADES).map((g) => (
                          <option key={g} value={g}>{gradeOptionLabel(g)}</option>
                        ))}
                      </select>
                    </div>
                    )}
                  </div>
                  <div className="animate-fade-in-up" style={{ animationDelay: '800ms' }}>
                    <Field icon={Hash} label={tr('Student ID number (optional)')} value={form.studentIdNumber} onChange={onChange('studentIdNumber')} placeholder={tr('For school verification forms')} />
                  </div>
                  <label className="flex min-h-11 items-start gap-3 py-1 text-sm text-earth-600 dark:text-earth-300 cursor-pointer animate-fade-in-up" style={{ animationDelay: '800ms' }}>
                    <input
                      type="checkbox"
                      className="mt-0.5 w-5 h-5 shrink-0 rounded border-earth-300 dark:border-earth-700 text-brand-600 focus:ring-brand-500"
                      checked={joinChallenge}
                      onChange={(e) => setJoinChallenge(e.target.checked)}
                    />
                    <span>{tr('Give me volunteer challenges: a random hour goal with a deadline. You can stop any time.')}</span>
                  </label>
                </>
              )}

              {role === 'volunteer' && <TaskMakerFacts />}

              <LegalSummary role={role} />

              <label className="flex min-h-11 items-start gap-3 py-1 text-sm text-earth-600 dark:text-earth-300 cursor-pointer animate-fade-in-up" style={{ animationDelay: '800ms' }}>
                <input
                  type="checkbox"
                  className="mt-0.5 w-5 h-5 shrink-0 rounded border-earth-300 dark:border-earth-700 text-brand-600 focus:ring-brand-500"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                />
                <span>
                  {tr("I've read the short version and agree to the")}{' '}
                  <Link to={`/terms?for=${legalAudienceFor(role) || 'student'}`} target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Terms of Service')}</Link>
                  {' '}{tr('and')}{' '}
                  <Link to={`/privacy?for=${legalAudienceFor(role) || 'student'}`} target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Privacy Policy')}</Link>.
                </span>
              </label>

              {err && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg animate-shake">{err}</div>}

              <Turnstile key={captchaKey} onVerify={setCaptchaToken} action="register" className="animate-fade-in-up" />

              {/* On a phone the long form keeps its button in reach (#1793):
                  it sticks to the bottom of the screen until the form ends. */}
              <div data-testid="register-submit-bar" className="sticky bottom-0 z-10 -mx-5 px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-2 border-t border-earth-100 bg-white/95 backdrop-blur dark:border-[#1f2e25] dark:bg-[#14201a]/95 sm:static sm:mx-0 sm:p-0 sm:border-0 sm:bg-transparent sm:backdrop-blur-none sm:dark:bg-transparent">
                <button type="submit" className="btn-primary w-full min-h-11" disabled={busy || !agreed || (turnstileEnabled && !captchaToken)}>
                  {busy ? tr('Sending code…') : <>{tr('Create account')}{' '}<ArrowRight className="w-4 h-4" /></>}
                </button>
                <DisabledHint when={!busy && !agreed} className="text-center">{tr('Tick the box above to agree, then you can create your account.')}</DisabledHint>
                <DisabledHint when={!busy && agreed && turnstileEnabled && !captchaToken} className="text-center">{tr('Finish the quick check above first.')}</DisabledHint>
              </div>
            </form>
            </>
          )}

          <div className="text-center text-sm text-earth-500 dark:text-earth-400 mt-6">
            {tr('Already have an account?')}{' '}
            <Link to="/login" className="inline-flex min-h-11 items-center text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Sign in')}</Link>
          </div>

          <div className="text-center text-sm text-earth-500 dark:text-earth-400 mt-2">
            {tr('Not ready yet?')}{' '}
            <Link to="/demo" className="inline-flex min-h-11 items-center text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Try the demo first')}</Link>
          </div>

          <div className="text-center text-sm text-earth-500 dark:text-earth-400 mt-2">
            {isMobile ? tr('Syncing from laptop?') : tr('Syncing from mobile?')}{' '}
            <Link to="/sync-login" className="inline-flex min-h-11 items-center text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Use sync PIN')}</Link>
          </div>
          <div className="mt-6 flex justify-center">
            <LanguagePicker compact />
          </div>
        </Card>
      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{tr('Welcome to VolunTrack!')}</Toast>
    </div>
  )
}

// Questions people ask before making a Task Maker account (#1792), answered
// only with what the app really does: no review step (the emailed code is the
// only wait), no EIN or nonprofit status asked for, no ID document collected,
// the date of birth checked and dropped (server/ageRules.js), and "verified"
// hours = the host signed them (verifyStudentLog in server/routes/school.js).
const TASK_MAKER_FACTS = [
  [tr('How long is the review?'), tr('There is none. Your account works as soon as you type the code we email you, and you can post an event right away. Volunteers can report an event, and our team can remove it or stop an account from posting.')],
  [tr('Do I need an EIN or to be a nonprofit?'), tr('No. A club, a team, a place of worship or one adult running an event can sign up. We don’t ask for an EIN or tax status.')],
  [tr('Do you keep my ID?'), tr('We don’t ask for a photo ID or any ID document. Your date of birth is only used to check you’re 18 or older, and we don’t keep it.')],
  [tr('What does “verified” mean?'), tr('When you sign a volunteer’s hours, their record shows them as approved by you, the event’s host, with your signature. It means you confirmed they did the work. It doesn’t mean VolunTrack checked who you are, and a student’s school can still check the hours itself.')],
]

function TaskMakerFacts() {
  return (
    <details className="animate-fade-in-up rounded-xl border border-earth-200 dark:border-white/10 p-3 text-sm">
      <summary className="cursor-pointer font-medium">{tr('Good to know before you sign up')}</summary>
      <dl className="mt-2 space-y-2">
        {TASK_MAKER_FACTS.map(([q, a]) => (
          <div key={q}>
            <dt className="font-medium text-earth-700 dark:text-earth-200">{q}</dt>
            <dd className="text-earth-500 dark:text-earth-400">{a}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

function Field({ icon: Icon, label, type = 'text', id, ...rest }) {
  // Tie the label to its input so screen readers announce it.
  const autoId = useId()
  const inputId = id || autoId
  return (
    <div>
      <label className="label" htmlFor={inputId}>{label}</label>
      <div className="relative">
        <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400 z-10" aria-hidden="true" />
        {type === 'password'
          ? <PasswordInput id={inputId} className="input pl-9 min-h-11" {...rest} />
          : <input id={inputId} type={type} className="input pl-9 min-h-11" {...rest} />}
      </div>
    </div>
  )
}

// What a parent account does (#1793), on /register/parent before the form.
// Each line is something the app does today: the child's one-time link code
// (Settings → Family), several children per parent, accounts a parent makes
// for a child with no email, the Monday email, check-in notices and the
// under-13 task OK, and both ways out of a family link.
const PARENT_FACTS = [
  { icon: KeyRound, title: () => tr('Ask your child for an invite'), body: () => tr('Your child makes a one-time link code in Settings → Family and gives it to you. You enter it after you sign up.') },
  { icon: Users, title: () => tr('Several children, one account'), body: () => tr('Link each child with their own code. A child with no email? Make an account for them from your family dashboard.') },
  { icon: Bell, title: () => tr('Notifications'), body: () => tr('A progress email every Monday, a notice when your child checks in or out of an event, and a request when a child under 13 signs up for a task. You can turn the email and the check-in notices off.') },
  { icon: Unlink, title: () => tr('Leaving the family link'), body: () => tr('Unlink a child any time in Settings → Family. Your child can remove you with a one-time code you make on your family dashboard. If you are the only parent linked to a child under 13, the link stays until they turn 13.') },
]

function ParentAccountFacts() {
  return (
    <section data-testid="parent-facts" aria-labelledby="parent-facts-title" className="mb-5 rounded-2xl border border-sky-500/25 bg-sky-500/5 p-3.5 animate-fade-in-up" style={{ animationDelay: '200ms' }}>
      <h2 id="parent-facts-title" className="font-semibold text-sm text-earth-800 dark:text-earth-100">{tr('What a parent account does')}</h2>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">{tr('It’s read only, so the record stays theirs. You see the hours they log from the day you link, unless they share earlier ones.')}</p>
      <ul className="mt-3 space-y-3">
        {PARENT_FACTS.map((f) => (
          <li key={f.title()} className="flex items-start gap-2.5">
            <span className="w-7 h-7 rounded-lg grid place-items-center shrink-0 bg-sky-500/15 text-sky-600 dark:text-sky-300"><f.icon className="w-4 h-4" aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-earth-800 dark:text-earth-100">{f.title()}</p>
              <p className="text-xs text-earth-600 dark:text-earth-300 mt-0.5">{f.body()}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
