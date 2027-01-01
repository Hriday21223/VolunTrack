import GradePicker from '@/components/GradePicker.jsx'
import { joinExtras } from '@/lib/joinExtras.js'
import { useState, useEffect, useRef, Fragment } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Moon, Sun, Plus, Trash2, Star, LogOut, Bell, ShieldCheck, Info, Lock, Shield, School, Building2, Hash, Copy, Eye, EyeOff, QrCode, Upload, CheckCircle2, ChevronDown, ChevronRight, Users, X, HelpCircle, Mail, Activity, FileText, Languages, Share2, ExternalLink } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { inTestSession } from '@/lib/testSession.js'
import { okToSignOut } from '@/lib/signOutGuard.js'
import { canOpen } from '@/lib/roleAccess.js'
import { useData } from '@/hooks/useData.jsx'
import { useTheme } from '@/hooks/useTheme.js'
import { hashPin } from '@/api/index.js'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import SchoolAccessCard from '@/components/SchoolAccessCard.jsx'
import UnlockPinCard from '@/components/UnlockPinCard.jsx'
import HoldButton from '@/components/HoldButton.jsx'
import AppLockCard from '@/components/AppLockCard.jsx'
import AccountDataCard from '@/components/AccountDataCard.jsx'
import HomeHelpCard from '@/components/HomeHelpCard.jsx'
import AccountTypeCard from '@/components/AccountTypeCard.jsx'
import Toast from '@/components/Toast.jsx'
import QRCode from 'qrcode'
import { format, parseISO } from 'date-fns'
import { LINKTREE_URL } from '@/lib/social.js'
import { isNativeApp } from '@/lib/platform.js'
import { openAppPermissions } from '@/lib/appPermissions.js'
import PasskeySettings from '@/components/PasskeySettings.jsx'
import BackupCodesCard from '@/components/BackupCodesCard.jsx'
import PictureKeyCard from '@/components/PictureKeyCard.jsx'
import BackupCodesList from '@/components/BackupCodesList.jsx'
import BlockedOrganizers from '@/components/BlockedOrganizers.jsx'
import CalendarFeedCard from '@/components/CalendarFeedCard.jsx'
import ComebackEmailCard from '@/components/ComebackEmailCard.jsx'
import YourWeekCard from '@/components/YourWeekCard.jsx'
import PushNotificationsCard from '@/components/PushNotificationsCard.jsx'
import ApiKeysCard from '@/components/ApiKeysCard.jsx'
import WebhooksCard from '@/components/WebhooksCard.jsx'
import MonthlyProgressEmailCard from '@/components/MonthlyProgressEmailCard.jsx'
import AdviserDigestEmailCard from '@/components/AdviserDigestEmailCard.jsx'
import ScheduledReportsCard from '@/components/ScheduledReportsCard.jsx'
import InterestsCard from '@/components/InterestsCard.jsx'
import OrganizerProfileCard from '@/components/OrganizerProfileCard.jsx'
import VerifiedPartnerCard from '@/components/VerifiedPartnerCard.jsx'
import FeatureSwitchesCard from '@/components/FeatureSwitchesCard.jsx'
import OrganizerExtrasCard from '@/components/OrganizerExtrasCard.jsx'
import PortfolioCard from '@/components/PortfolioCard.jsx'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import AccessibilitySettings from '@/components/AccessibilitySettings.jsx'
import { ACTIVITY_CATEGORIES, categoryColor } from '@/lib/categories.js'
import { countedLogs } from '@/lib/achievements.js'
import { goalCategory, hoursForGoal } from '@/lib/goalProgress.js'
import { tr } from '@/lib/i18n.js'
import { roleLabel } from '@/lib/roleLabels.js'
import PasswordInput from '@/components/PasswordInput.jsx'
import { useQueryParam, scrollToWhenReady } from '@/lib/useQueryParam.js'

// Each section has its own ?section= in the address (#1298), so a link or a
// reload opens it and scrolls to it.
function CollapsibleSection(props) {
  return isNativeApp ? <NativeSection {...props} /> : <WebSection {...props} />
}

// In the app (#1549) Settings is a list of rows, like a phone's own settings:
// a tap opens that one section on its own (pushed, so Back returns to the list).
function NativeSection({ id, icon: Icon, label, children }) {
  const [section] = useQueryParam('section')
  const nav = useNavigate()
  if (!section) {
    return (
      <div className="native-row-wrap">
        <button type="button" className="native-row" onClick={() => { nav({ search: `?section=${id}` }); window.scrollTo(0, 0) }}>
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-600/90"><Icon className="h-4 w-4 text-white" /></span>
          <span className="flex-1 text-[0.95rem] font-medium">{label}</span>
          <ChevronRight className="h-4 w-4 opacity-40" />
        </button>
      </div>
    )
  }
  if (section !== id) return null
  return <div className="grid gap-4">{children}</div>
}

function WebSection({ id, icon: Icon, label, defaultOpen = true, children }) {
  const [section, setSection] = useQueryParam('section')
  const linked = id && section === id
  const [open, setOpen] = useState(defaultOpen || linked)
  // Scroll only when the page opens on this section, not on every click.
  useEffect(() => {
    if (!linked) return undefined
    return scrollToWhenReady(`settings-${id}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, [])
  const toggle = () => {
    const next = !open
    setOpen(next)
    if (!id) return
    if (next) setSection(id)
    else if (section === id) setSection('')
  }
  return (
    <div className="mb-2 scroll-mt-20" id={id ? `settings-${id}` : undefined}>
      <button
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/50 dark:bg-white/[0.03] border border-earth-200/60 dark:border-white/[0.06] hover:bg-earth-50 dark:hover:bg-white/[0.06] transition-colors"
      >
        <Icon className="w-4 h-4 text-brand-600 dark:text-brand-400" />
        <span className="font-display font-semibold text-sm flex-1 text-left">{label}</span>
        <ChevronDown className={`w-4 h-4 text-earth-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-2 grid lg:grid-cols-2 gap-5">{children}</div>}
    </div>
  )
}

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// A uniform integer in [0, n) from the CSPRNG. Plain `% n` would favour the
// low values slightly, since 2^32 isn't a multiple of n; values from the
// incomplete top range are drawn again instead.
function randomBelow(n) {
  const limit = Math.floor(0x100000000 / n) * n
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % n
}

export default function Settings() {
  const { theme, setTheme, toggle } = useTheme()
  const { user, logout, deleteAccount, updateProfile, refreshUser, setSyncPin: setSyncPinAuth, setupTotp, verifyTotpSetup, disableTotp, verifyTotp, verifyPasskey } = useAuth()
  const { goals, saveGoal, removeGoal, logs } = useData()
  const nav = useNavigate()
  const [newGoal, setNewGoal] = useState({ title: '', targetHours: 50, deadline: '', category: '', primary: false, letter: '' })
  // Letter to future you (#1532): which goal's letter box is open, and its text.
  const [letterFor, setLetterFor] = useState(null)
  const [letterText, setLetterText] = useState('')
  const [writeLetter, setWriteLetter] = useState(false)
  const [toast, setToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [pin, setPin] = useState('')
  const [pinConfirm, setPinConfirm] = useState('')
  const [pinSaved, setPinSaved] = useState(false)
  const [displaySyncPin, setDisplaySyncPin] = useState('')
  const [showSyncPin, setShowSyncPin] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const [syncPassword, setSyncPassword] = useState('')
  const [showSyncPasswordPrompt, setShowSyncPasswordPrompt] = useState(false)
  const [showPwText, setShowPwText] = useState(false)
  const [syncPasswordBusy, setSyncPasswordBusy] = useState(false)
  // Set when linking hits an account with 2FA on: the password alone no longer
  // buys a session, so the PIN isn't written until the code checks out either.
  const [syncTotpTempToken, setSyncTotpTempToken] = useState('')
  const [syncTotpMethods, setSyncTotpMethods] = useState(['totp'])
  const [syncTotpCode, setSyncTotpCode] = useState('')
  const [schoolCode, setSchoolCode] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [schoolBusy, setSchoolBusy] = useState(false)
  const [childLinkCode, setChildLinkCode] = useState(null)
  const [linkedParents, setLinkedParents] = useState([])
  const [childLinkBusy, setChildLinkBusy] = useState(false)
  const [linkChildInput, setLinkChildInput] = useState('')
  const [linkChildBusy, setLinkChildBusy] = useState(false)
  const [linkChildErr, setLinkChildErr] = useState('')
  const [linkedChildren, setLinkedChildren] = useState([])
  const [pdfs, setPdfs] = useState([])
  const [showSchool, setShowSchool] = useState(false)
  const [schoolInfo, setSchoolInfo] = useState(null)
  const [ownCodeDraft, setOwnCodeDraft] = useState('')
  const [ownCodeBusy, setOwnCodeBusy] = useState(false)
  const [ownCodeErr, setOwnCodeErr] = useState('')
  const [ownCodeCopied, setOwnCodeCopied] = useState(false)
  const [orgSchools, setOrgSchools] = useState(null)
  // A student who already belongs to a school can ask to move to another one,
  // but nothing happens until the receiving school accepts (#143 step 5).
  const [pendingTransfer, setPendingTransfer] = useState(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [leaveBusy, setLeaveBusy] = useState(false)
  // Schools that invited this student by email; nothing is shared until they accept.
  const [schoolInvites, setSchoolInvites] = useState([])
  const [inviteBusy, setInviteBusy] = useState(null)
  const [transferBusy, setTransferBusy] = useState(false)

  // One path for both cases: the server decides whether a code links straight
  // away (no school yet) or opens a transfer request (already at a school),
  // and says which it did. The client never has to guess.
  // A school that set its grades asks for one (#581).
  const [gradeAsk, setGradeAsk] = useState(null)
  const handleSchoolCode = async (extra = null) => {
    if (!schoolCode) return
    setSchoolBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ pin: schoolCode, ...joinExtras(extra) }),
      })
      const data = await res.json()
      if (data.needsGrade || data.needsStudentId) { setGradeAsk({ grades: data.grades || [], schoolName: data.schoolName, needsGrade: !!data.needsGrade, needsStudentId: !!data.needsStudentId }); return }
      setGradeAsk(null)
      if (!res.ok) throw new Error(data.error || 'Failed to join')
      setSchoolCode('')
      if (data.pending) {
        // Nothing has moved yet, so stay on the page and show the waiting
        // state rather than reloading as if something changed.
        setPendingTransfer({ to_school_name: data.schoolName, status: 'pending' })
        setToastMessage(data.message || 'Transfer requested.')
        setToast(true)
        return
      }
      setToastMessage(tr('School linked!'))
      setToast(true)
      window.location.reload()
    } catch (e) {
      setToastMessage(e.message)
      setToast(true)
    } finally {
      setSchoolBusy(false)
    }
  }

  const leaveSchool = async () => {
    setLeaveBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/leave`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not leave the school.')
      setToastMessage(tr('You left your school.'))
      setToast(true)
      window.location.reload()
    } catch (e) {
      setToastMessage(e.message)
      setToast(true)
      setLeaveBusy(false)
    }
  }

  const cancelTransfer = async () => {
    setTransferBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/transfer/mine`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not cancel the request.')
      setPendingTransfer(null)
      setToastMessage(tr('Transfer request cancelled.'))
      setToast(true)
    } catch (e) {
      setToastMessage(e.message)
      setToast(true)
    } finally {
      setTransferBusy(false)
    }
  }

  useEffect(() => {
    if (user?.role !== 'student' || user?.schoolId) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let cancelled = false
    fetch(`${apiUrl}/school/invites/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data) setSchoolInvites(data.invites || []) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [user?.role, user?.schoolId])

  const decideSchoolInvite = async (id, decision) => {
    setInviteBusy(id)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/invites/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save your answer.')
      if (data.joined) {
        setToastMessage(tr('School linked!'))
        setToast(true)
        window.location.reload()
        return
      }
      setSchoolInvites((list) => list.filter((i) => i.id !== id))
      setToastMessage(tr('Invite declined.'))
      setToast(true)
    } catch (e) {
      setToastMessage(e.message)
      setToast(true)
    } finally {
      setInviteBusy(null)
    }
  }

  // A request outlives the page it was made on, so the waiting state has to
  // come from the server rather than from component state.
  useEffect(() => {
    if (user?.role !== 'student' || !user?.schoolId) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let cancelled = false
    fetch(`${apiUrl}/school/transfer/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data) setPendingTransfer(data.transfer) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [user?.role, user?.schoolId])

  // Students are the only role that joins a school by code. A parent reaches
  // their child's hours through parent_child_links, an org owns schools rather
  // than joining one, and a volunteer isn't enrolled anywhere — offering any of
  // them the join box linked the wrong kind of account to a school. Mirrors
  // requireAuth('student') on POST /school/join.
  const canJoinSchool = user?.role === 'student'
  const isStudent = user?.role === 'student'
  const showsOrganizerProfile = ['student', 'volunteer', 'school', 'school_staff', 'org'].includes(user?.role)
  // In the app an open section is its own page, titled with its name (#1549).
  const [openSection] = useQueryParam('section')
  const nativeTitle = isNativeApp ? ({
    display: tr('Language & display'),
    profile: isStudent ? tr('Goals & Data') : tr('Your profile'),
    security: tr('Account & Security'),
    school: tr('School'),
    organization: tr('District'),
    family: tr('Family'),
    notifications: tr('Reminders & Notifications'),
    about: tr('About & Account'),
  })[openSection] : null
  const [showQR, setShowQR] = useState(false)
  const qrCanvasRef = useRef(null)

  // 2FA state
  const [totpSetup, setTotpSetup] = useState(null) // { secret, uri, backupCodes }
  const [totpCode, setTotpCode] = useState('')
  const [totpBusy, setTotpBusy] = useState(false)
  const [totpErr, setTotpErr] = useState('')
  const [totpDone, setTotpDone] = useState(false)
  const [disablePw, setDisablePw] = useState('')
  const [showDisableForm, setShowDisableForm] = useState(false)
  const totpQrRef = useRef(null)

  useEffect(() => {
    if (showQR && displaySyncPin && qrCanvasRef.current) {
      QRCode.toCanvas(qrCanvasRef.current, displaySyncPin, {
        width: 200,
        margin: 2,
        color: { dark: '#111827', light: '#ffffff' },
      })
    }
  }, [showQR, displaySyncPin])

  useEffect(() => {
    if (totpSetup?.uri && totpQrRef.current) {
      QRCode.toCanvas(totpQrRef.current, totpSetup.uri, {
        width: 180,
        margin: 2,
        color: { dark: '#111827', light: '#ffffff' },
      })
    }
  }, [totpSetup?.uri])

  const handleSetupTotp = async () => {
    setTotpErr('')
    setTotpBusy(true)
    try {
      const data = await setupTotp()
      setTotpSetup(data)
    } catch (e) {
      setTotpErr(e.message)
    } finally {
      setTotpBusy(false)
    }
  }

  const handleVerifyTotpSetup = async (e) => {
    e.preventDefault()
    setTotpErr('')
    setTotpBusy(true)
    try {
      await verifyTotpSetup(totpCode)
      setTotpDone(true)
      setTotpSetup(null)
      setTotpCode('')
    } catch (e) {
      setTotpErr(e.message)
    } finally {
      setTotpBusy(false)
    }
  }

  const handleDisableTotp = async (e) => {
    e.preventDefault()
    setTotpErr('')
    setTotpBusy(true)
    try {
      await disableTotp(disablePw)
      setShowDisableForm(false)
      setDisablePw('')
      setToastMessage(tr('2FA disabled'))
      setToast(true)
    } catch (e) {
      setTotpErr(e.message)
    } finally {
      setTotpBusy(false)
    }
  }

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    setIsMobile(mq.matches)
    const handler = (e) => setIsMobile(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // When the shown sync PIN expires (ms), and a clock for its countdown.
  const [syncPinExpiresAt, setSyncPinExpiresAt] = useState(null)
  const [syncClock, setSyncClock] = useState(() => Date.now())

  // Load sync PIN from user profile on mount. The server only sends one that
  // hasn't expired, along with when it does (#313).
  useEffect(() => {
    const serverBacked = Boolean(localStorage.getItem('voluntrack:auth_token'))
    if (!user?.syncPin) {
      // Used on the other device, or replaced (#1700): the server has no PIN
      // any more, so stop showing the old one.
      if (serverBacked) {
        setShowSyncPin(false)
        setShowQR(false)
        setDisplaySyncPin('')
        setSyncPinExpiresAt(null)
      }
      return
    }
    // A server-backed session saved before PINs expired has a PIN with no
    // expiry, which the server already refuses — don't show it.
    if (serverBacked && !user.syncPinExpiresAt) return
    setDisplaySyncPin(user.syncPin)
    setShowSyncPin(true)
    setSyncPinExpiresAt(user.syncPinExpiresAt ? new Date(user.syncPinExpiresAt).getTime() : null)
    setSyncClock(Date.now())
  }, [user?.syncPin, user?.syncPinExpiresAt])

  // Counts the PIN down, and hides it once the server would refuse it.
  // A local-only demo account has no expiry and no countdown.
  useEffect(() => {
    if (!showSyncPin || !syncPinExpiresAt) return undefined
    if (syncClock >= syncPinExpiresAt) {
      setShowSyncPin(false)
      setShowQR(false)
      setDisplaySyncPin('')
      setSyncPinExpiresAt(null)
      return undefined
    }
    const t = setTimeout(() => setSyncClock(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [showSyncPin, syncPinExpiresAt, syncClock])
  // The saved session can hold a PIN that was already used on the other
  // device (#1700), most of all in the phone app, which stays open for days.
  // Ask the server when Settings opens, and every 10 s while a PIN is shown,
  // so a used PIN disappears instead of being typed in and refused.
  useEffect(() => { refreshUser() }, [refreshUser])
  useEffect(() => {
    if (!showSyncPin || !localStorage.getItem('voluntrack:auth_token')) return undefined
    const t = setInterval(() => { if (!document.hidden) refreshUser() }, 10000)
    const onShow = () => { if (!document.hidden) refreshUser() }
    document.addEventListener('visibilitychange', onShow)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow) }
  }, [showSyncPin, refreshUser])
  const syncSecondsLeft = syncPinExpiresAt ? Math.max(0, Math.ceil((syncPinExpiresAt - syncClock) / 1000)) : null

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('')
  // Deleting a server-backed account re-checks the password (or, for SSO
  // accounts that have none, the email address) — see DELETE /api/auth/account.
  const [deleteSecret, setDeleteSecret] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  // Upcoming events this account posted. Deleting cancels them and emails
  // everyone signed up, so the confirm step says so (#461).
  const [deleteImpact, setDeleteImpact] = useState(null)
  const [pwForm, setPwForm] = useState({ current: '', newPw: '', confirm: '' })
  // Changing the sign-in email (#464): new address + password, then the code
  // emailed to the new address. step: 'idle' | 'enter' | 'code'.
  const [emailChange, setEmailChange] = useState({ step: 'idle', newEmail: '', password: '', code: '' })
  const [emailBusy, setEmailBusy] = useState(false)
  const [emailError, setEmailError] = useState('')
  const [emailDone, setEmailDone] = useState('')
  const [pwBusy, setPwBusy] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwDone, setPwDone] = useState(false)

  // Progress shown beside each goal; rejected hours never count.
  const counted = countedLogs(logs)

  const addGoal = (e) => {
    e.preventDefault()
    if (!newGoal.title.trim()) return
    saveGoal({
      ...newGoal,
      title: newGoal.title.trim(),
      targetHours: Number(newGoal.targetHours) || 0,
      // Optional: a goal with no date behaves exactly as it always did.
      deadline: newGoal.deadline || null,
      // Optional too: with no cause, every hour counts, as before.
      category: newGoal.category || null,
      // A sealed letter to future you (#1532), opened when the goal is reached.
      letter: newGoal.letter.trim() || '',
      letterAt: newGoal.letter.trim() ? new Date().toISOString() : null,
      letterOpenedAt: null,
    })
    setNewGoal({ title: '', targetHours: 50, deadline: '', category: '', primary: false, letter: '' })
    setWriteLetter(false)
    setToastMessage(tr('Goal added'))
    setToast(true)
  }

  const emailChangeCall = async (path, body) => {
    const token = localStorage.getItem('voluntrack:auth_token')
    const res = await fetch(`${apiUrl}/auth/email-change/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || tr('Could not change your email.'))
    return data
  }

  const onStartEmailChange = async (e) => {
    e.preventDefault()
    setEmailError('')
    setEmailBusy(true)
    try {
      await emailChangeCall('start', { newEmail: emailChange.newEmail, password: emailChange.password })
      setEmailChange((f) => ({ ...f, step: 'code', password: '', code: '' }))
    } catch (err) {
      setEmailError(err.message)
    } finally {
      setEmailBusy(false)
    }
  }

  const onConfirmEmailChange = async (e) => {
    e.preventDefault()
    setEmailError('')
    setEmailBusy(true)
    try {
      const data = await emailChangeCall('confirm', { code: emailChange.code.trim() })
      // Like a password change, this ends older sessions; keep this one.
      if (data.token) localStorage.setItem('voluntrack:auth_token', data.token)
      await refreshUser()
      setEmailDone(data.user?.email || emailChange.newEmail)
      setEmailChange({ step: 'idle', newEmail: '', password: '', code: '' })
    } catch (err) {
      setEmailError(err.message)
    } finally {
      setEmailBusy(false)
    }
  }

  // Two-step sign-in by email (#470). otpStep: 'idle' | 'code' | 'disable'.
  const [otpStep, setOtpStep] = useState('idle')
  const [otpInput, setOtpInput] = useState('')
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpError, setOtpError] = useState('')
  const [otpMsg, setOtpMsg] = useState('')
  const emailOtpCall = async (path, body) => {
    const token = localStorage.getItem('voluntrack:auth_token')
    const res = await fetch(`${apiUrl}/auth/email-otp/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body || {}),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || tr('Something went wrong.'))
    return data
  }
  const runOtp = async (fn) => {
    setOtpError('')
    setOtpBusy(true)
    try { await fn() } catch (err) { setOtpError(err.message) } finally { setOtpBusy(false) }
  }
  const onStartEmailOtp = () => runOtp(async () => {
    setOtpMsg('')
    await emailOtpCall('enable/start')
    setOtpInput('')
    setOtpStep('code')
  })
  const onConfirmEmailOtp = (e) => { e.preventDefault(); runOtp(async () => {
    await emailOtpCall('enable/confirm', { code: otpInput.trim() })
    await refreshUser()
    setOtpStep('idle'); setOtpInput('')
    setOtpMsg(tr("Two-step sign-in by email is on. Next time you sign in, we'll email you a code."))
  }) }
  const onDisableEmailOtp = (e) => { e.preventDefault(); runOtp(async () => {
    await emailOtpCall('disable', { password: otpInput })
    await refreshUser()
    setOtpStep('idle'); setOtpInput('')
    setOtpMsg(tr('Two-step sign-in by email is off.'))
  }) }

  const onChangePassword = async (e) => {
    e.preventDefault()
    setPwError('')
    setPwDone(false)
    if (!pwForm.current || !pwForm.newPw || !pwForm.confirm) { setPwError('Fill in all fields.'); return }
    if (pwForm.newPw.length < 8) { setPwError('New password must be at least 8 characters.'); return }
    if (pwForm.newPw !== pwForm.confirm) { setPwError('Passwords do not match.'); return }
    setPwBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/auth/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ email: user.email, currentPassword: pwForm.current, newPassword: pwForm.newPw }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to update password')
      }
      // Changing the password ends every older session, this one included;
      // the server returns a replacement so this device stays signed in.
      const data = await res.json().catch(() => ({}))
      if (data.token) localStorage.setItem('voluntrack:auth_token', data.token)
      setPwForm({ current: '', newPw: '', confirm: '' })
      setPwDone(true)
    } catch (err) {
      setPwError(err.message)
    } finally {
      setPwBusy(false)
    }
  }

  // SSO accounts have no password, so DELETE /api/auth/account asks them to
  // type their email address instead.
  const isSsoAccount = user?.authProvider === 'sso'
  const hasServerAccount = Boolean(localStorage.getItem('voluntrack:auth_token'))

  useEffect(() => {
    if (!confirmDelete || !hasServerAccount) return
    let cancelled = false
    const token = localStorage.getItem('voluntrack:auth_token')
    fetch(`${apiUrl}/auth/account/deletion-impact`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled) setDeleteImpact(data) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [confirmDelete, hasServerAccount])

  const handleDeleteAccount = async () => {
    if (!user) return
    setDeleteError('')
    setDeleteBusy(true)
    try {
      await deleteAccount(isSsoAccount ? { email: deleteSecret } : { password: deleteSecret })
      nav('/login')
    } catch (err) {
      // The account still exists on the server, and nothing local was
      // cleared, so the form stays open with the reason shown.
      setDeleteError(err.message)
    } finally {
      setDeleteBusy(false)
    }
  }

  useEffect(() => {
    if (!user?.schoolId) return
    ;(async () => {
      try {
        // The join code is only returned to the school's own admins, so the
        // request has to carry the session.
        const token = localStorage.getItem('voluntrack:auth_token')
        const res = await fetch(`${apiUrl}/school/info?id=${user.schoolId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        if (!res.ok) return
        const data = await res.json()
        if (data.school) {
          setSchoolInfo(data.school)
          setOwnCodeDraft(data.school.pin || '')
        }
      } catch {}
    })()
  }, [user?.schoolId])

  useEffect(() => {
    if (user?.role !== 'org') return
    ;(async () => {
      try {
        const token = localStorage.getItem('voluntrack:auth_token')
        const res = await fetch(`${apiUrl}/organization/schools`, { headers: { Authorization: `Bearer ${token}` } })
        if (!res.ok) return
        const data = await res.json()
        setOrgSchools(data.schools || [])
      } catch { /* the card still renders its dashboard link without the list */ }
    })()
  }, [user?.role])

  const familyApiUrl = import.meta.env.VITE_API_URL || '/api'
  const authHeaders = () => {
    const token = localStorage.getItem('voluntrack:auth_token')
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  }

  const loadLinkedParents = async () => {
    try {
      const res = await fetch(`${familyApiUrl}/parent/my-parents`, { headers: authHeaders() })
      if (!res.ok) return
      const data = await res.json()
      setLinkedParents(data.parents || [])
    } catch {}
  }

  useEffect(() => {
    if (user?.role !== 'student') return
    ;(async () => {
      try {
        const res = await fetch(`${familyApiUrl}/parent/child-link-code`, { headers: authHeaders() })
        if (!res.ok) return
        const data = await res.json()
        setChildLinkCode(data.childLinkCode)
      } catch {}
    })()
    loadLinkedParents()
    // Per account, not per render: the loader is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role])

  // Leaving a family link needs a one-time code from that parent's Family
  // dashboard (#833). leavingParent = { id, pin, error, busy } while open.
  const [leavingParent, setLeavingParent] = useState(null)
  const removeLinkedParent = async (parentId, pin) => {
    setLeavingParent((l) => ({ ...l, busy: true, error: '' }))
    try {
      const res = await fetch(`${familyApiUrl}/parent/my-parents/${encodeURIComponent(parentId)}`, { method: 'DELETE', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not remove the parent.'))
      setLinkedParents((list) => list.filter((p) => p.id !== parentId))
      setLeavingParent(null)
      setToastMessage(tr('Parent removed'))
      setToast(true)
    } catch (error) {
      setLeavingParent((l) => ({ ...l, busy: false, error: error.message }))
    }
  }

  // Share hours from before a parent linked (#905). Only the student decides.
  const setShareHistory = async (parentId, share) => {
    setLinkedParents((list) => list.map((p) => (p.id === parentId ? { ...p, historyShared: share } : p)))
    try {
      const res = await fetch(`${familyApiUrl}/parent/my-parents/${encodeURIComponent(parentId)}/share-history`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ share }) })
      if (!res.ok) throw new Error()
    } catch {
      setLinkedParents((list) => list.map((p) => (p.id === parentId ? { ...p, historyShared: !share } : p)))
      setToastMessage(tr('Something went wrong. Try again.'))
      setToast(true)
    }
  }

  const loadLinkedChildren = async () => {
    try {
      const res = await fetch(`${familyApiUrl}/parent/children`, { headers: authHeaders() })
      if (!res.ok) return
      const data = await res.json()
      setLinkedChildren(data.children || [])
    } catch {}
  }

  useEffect(() => {
    if (user?.role !== 'parent') return
    loadLinkedChildren()
    // Per account, not per render: the loader is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role])

  const generateChildLinkCode = async () => {
    setChildLinkBusy(true)
    try {
      const res = await fetch(`${familyApiUrl}/parent/child-link-code`, { method: 'POST', headers: authHeaders() })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not generate a code.')
      setChildLinkCode(data.childLinkCode)
      setToastMessage(tr('Code generated'))
      setToast(true)
    } catch (error) {
      setToastMessage(error.message)
      setToast(true)
    } finally {
      setChildLinkBusy(false)
    }
  }

  const linkChild = async () => {
    if (!linkChildInput.trim()) return
    setLinkChildBusy(true)
    setLinkChildErr('')
    try {
      const res = await fetch(`${familyApiUrl}/parent/link`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ code: linkChildInput.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not link to that student.')
      setLinkChildInput('')
      setToastMessage(tr('Linked to {name}', { name: data.child?.name || tr('student') }))
      setToast(true)
      loadLinkedChildren()
    } catch (error) {
      setLinkChildErr(error.message)
    } finally {
      setLinkChildBusy(false)
    }
  }

  // An under-13 child's parent link stays until they turn 13 (#1103).
  const lockText = (u) => (u === 'unknown' ? tr('Can’t be removed while under 13') : tr('Can be removed from {date}, when they turn 13', { date: new Date(`${u}T12:00:00`).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) }))

  const unlinkChild = async (childId) => {
    try {
      await fetch(`${familyApiUrl}/parent/children/${childId}`, { method: 'DELETE', headers: authHeaders() })
      loadLinkedChildren()
    } catch {}
  }

  const savePin = () => {
    if (!user) return
    if (!/^[0-9]{4}$/.test(pin)) return
    if (pin !== pinConfirm) return
    if (!updateProfile({ pinHash: hashPin(pin) })) {
      setToastMessage(tr('Could not save the PIN on this device.'))
      setToast(true)
      return
    }
    setPin('')
    setPinConfirm('')
    setPinSaved(true)
    setToastMessage(tr('PIN saved'))
    setToast(true)
  }

  const makePrimary = (id) => {
    goals.forEach((g) => saveGoal({ ...g, primary: g.id === id }))
  }

  const generateSyncPin = async () => {
    try {
      // From the CSPRNG, not Math.random(): the PIN is the whole credential
      // for /sync-login. 10000–99999, so it never starts with a zero.
      const newPin = String(10000 + randomBelow(90000))

      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) {
        setSyncPassword('')
        setShowSyncPasswordPrompt(true)
        setDisplaySyncPin(newPin)
        return
      }

      const updated = await setSyncPinAuth(newPin)
      setDisplaySyncPin(newPin)
      setSyncPinExpiresAt(updated?.syncPinExpiresAt ? new Date(updated.syncPinExpiresAt).getTime() : null)
      setSyncClock(Date.now())
      setShowSyncPin(true)
      setToastMessage(tr('Sync PIN generated'))
      setToast(true)
    } catch (error) {
      setToastMessage(error.message || 'Failed to generate sync PIN')
      setToast(true)
    }
  }

  const confirmSyncPin = async () => {
    if (!syncPassword) return
    if (!displaySyncPin) return
    setSyncPasswordBusy(true)
    try {
      const response = await fetch(`${apiUrl}/auth/sync-pin-auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user.email, password: syncPassword, syncPin: displaySyncPin }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to link account')

      // 2FA is on: the server withheld both the session and the PIN write
      // until the second factor is verified. Finish in confirmSyncTotp().
      if (data.requiresTotp) {
        setSyncTotpTempToken(data.tempToken)
        setSyncTotpMethods(data.methods || ['totp'])
        setSyncPassword('')
        return
      }

      localStorage.setItem('voluntrack:auth_token', data.token)
      setSyncPinExpiresAt(data.user?.syncPinExpiresAt ? new Date(data.user.syncPinExpiresAt).getTime() : null)
      setSyncClock(Date.now())
      setShowSyncPin(true)
      setShowSyncPasswordPrompt(false)
      setSyncPassword('')
      setToastMessage(tr('Account linked! Sync PIN generated.'))
      setToast(true)
    } catch (error) {
      setToastMessage(error.message || 'Failed to link account')
      setToast(true)
    } finally {
      setSyncPasswordBusy(false)
    }
  }

  // Second half of the linking flow for 2FA accounts: the TOTP challenge
  // issues the session, and the PIN is then written through the ordinary
  // authenticated PUT /api/auth/sync-pin.
  const confirmSyncTotp = async ({ passkey = false } = {}) => {
    if (!passkey && !syncTotpCode.trim()) return
    setSyncPasswordBusy(true)
    try {
      if (passkey) await verifyPasskey(syncTotpTempToken)
      else await verifyTotp(syncTotpTempToken, syncTotpCode.trim())
      const updated = await setSyncPinAuth(displaySyncPin)
      setSyncPinExpiresAt(updated?.syncPinExpiresAt ? new Date(updated.syncPinExpiresAt).getTime() : null)
      setSyncClock(Date.now())
      setSyncTotpTempToken('')
      setSyncTotpCode('')
      setShowSyncPin(true)
      setShowSyncPasswordPrompt(false)
      setToastMessage(tr('Account linked! Sync PIN generated.'))
      setToast(true)
    } catch (error) {
      setToastMessage(error.message || 'Failed to link account')
      setToast(true)
    } finally {
      setSyncPasswordBusy(false)
    }
  }

  const copySyncPin = () => {
    navigator.clipboard.writeText(displaySyncPin)
    setToastMessage(tr('PIN copied to clipboard'))
    setToast(true)
  }

  return (
    <AppLayout title={nativeTitle || tr('Settings')} subtitle={nativeTitle ? undefined : tr('Make VolunTrack your own.')}>
      <div className="space-y-3">
        {isNativeApp ? (
          <CollapsibleSection id="display" icon={Languages} label={tr('Language & display')}>
            <Card><LanguagePicker /></Card>
            <Card><AccessibilitySettings /></Card>
          </CollapsibleSection>
        ) : (
          <>
            <Card>
              <LanguagePicker />
            </Card>

            <Card>
              <AccessibilitySettings />
            </Card>
          </>
        )}

        <CollapsibleSection id="security" icon={Lock} label={tr('Account & Security')} defaultOpen={true}>
          <Card>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-brand-100 dark:bg-brand-900/30 flex items-center justify-center text-brand-600 dark:text-brand-400 font-display font-bold text-sm uppercase">
                {user?.name?.charAt(0) || '?'}
              </div>
              <div>
                <p className="font-medium">{user?.name || 'User'}</p>
                <p className="text-xs text-earth-400">{user?.username ? tr('Username: {name}', { name: user.username }) : user?.email}</p>
              </div>
              <span className="ml-auto text-xs px-2.5 py-1 rounded-full bg-brand-500/10 text-brand-500 dark:text-brand-400 font-medium">
                {roleLabel(user?.role)}
              </span>
            </div>
          </Card>
          {/* Every account (#886): download my data, sign other devices out.
              Near the top (#1795) so it's easy to find. */}
          {localStorage.getItem('voluntrack:auth_token') && <AccountDataCard />}
          {hasServerAccount && (
            <Card>
              <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Mail className="w-4 h-4 text-brand-600" /> {tr('Email address')}</h3>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                {user?.username
                  ? tr('You sign in with the username {name} and have no email yet. Add one so you can get codes and reset your password yourself.', { name: user.username })
                  : <>{tr('You sign in and get emails at')} <span className="font-semibold">{user?.email}</span></>}
              </p>
              {emailDone && (
                <div className="mb-3 text-sm text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300 px-3 py-2 rounded-lg flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> {tr('Email changed to {email}. We let your old address know.', { email: emailDone })}
                </div>
              )}
              {isSsoAccount ? (
                <p className="text-sm text-earth-500 dark:text-earth-400">{tr("Your email comes from your school's sign-in, so it can't be changed here. Ask your school.")}</p>
              ) : emailChange.step === 'idle' ? (
                <button type="button" className="btn-secondary" onClick={() => { setEmailDone(''); setEmailError(''); setEmailChange((f) => ({ ...f, step: 'enter' })) }}>
                  {tr('Change email')}
                </button>
              ) : emailChange.step === 'enter' ? (
                <form onSubmit={onStartEmailChange} className="grid sm:grid-cols-2 gap-4">
                  <p className="sm:col-span-2 text-sm text-earth-500 dark:text-earth-400">
                    {tr('Using a school email? Switch to a personal one before you graduate, so you can still sign in and get your hours.')}
                  </p>
                  <div>
                    <label className="label" htmlFor="new-email">{tr('New email address')}</label>
                    <input id="new-email" type="email" autoComplete="email" className="input" required
                      value={emailChange.newEmail} onChange={(e) => setEmailChange((f) => ({ ...f, newEmail: e.target.value }))} />
                  </div>
                  <div>
                    <label className="label" htmlFor="email-change-password">{tr('Your password')}</label>
                    <PasswordInput id="email-change-password" autoComplete="current-password" className="input" required
                      value={emailChange.password} onChange={(e) => setEmailChange((f) => ({ ...f, password: e.target.value }))} />
                  </div>
                  {emailError && <div className="sm:col-span-2 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{emailError}</div>}
                  <div className="sm:col-span-2 flex gap-2">
                    <button className="btn-primary" type="submit" disabled={emailBusy}>{emailBusy ? tr('Sending\u2026') : tr('Send code')}</button>
                    <button type="button" className="btn-ghost" onClick={() => { setEmailError(''); setEmailChange({ step: 'idle', newEmail: '', password: '', code: '' }) }}>{tr('Cancel')}</button>
                  </div>
                </form>
              ) : (
                <form onSubmit={onConfirmEmailChange} className="grid sm:grid-cols-2 gap-4">
                  <p className="sm:col-span-2 text-sm text-earth-500 dark:text-earth-400">
                    {tr('We emailed a 6-digit code to {email}. Enter it to finish. It expires in 10 minutes.', { email: emailChange.newEmail })}
                  </p>
                  <div>
                    <label className="label" htmlFor="email-change-code">{tr('Code')}</label>
                    <input id="email-change-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input tracking-widest" required
                      value={emailChange.code} onChange={(e) => setEmailChange((f) => ({ ...f, code: e.target.value.replace(/\D/g, '') }))} />
                  </div>
                  {emailError && <div className="sm:col-span-2 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{emailError}</div>}
                  <div className="sm:col-span-2 flex gap-2">
                    <button className="btn-primary" type="submit" disabled={emailBusy || emailChange.code.length !== 6}>{emailBusy ? tr('Checking\u2026') : tr('Change email')}</button>
                    <button type="button" className="btn-ghost" onClick={() => { setEmailError(''); setEmailChange((f) => ({ ...f, step: 'enter', code: '' })) }}>{tr('Back')}</button>
                  </div>
                </form>
              )}
            </Card>
          )}

          <Card>
            <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Lock className="w-4 h-4 text-brand-600" />{' '}{tr('Change password')}</h3>
            <form onSubmit={onChangePassword} className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="label flex items-center gap-1.5"><Lock className="w-4 h-4" />{' '}{tr('Current password')}</label>
                <PasswordInput aria-label={tr('Current password')} className="input" autoComplete="current-password" value={pwForm.current} onChange={(e) => setPwForm((f) => ({ ...f, current: e.target.value }))} required />
              </div>
              <div>
                <label className="label flex items-center gap-1.5"><Lock className="w-4 h-4" />{' '}{tr('New password')}</label>
                <PasswordInput aria-label={tr('New password')} className="input" autoComplete="new-password" value={pwForm.newPw} onChange={(e) => setPwForm((f) => ({ ...f, newPw: e.target.value }))} required minLength={8} />
              </div>
              <div>
                <label className="label flex items-center gap-1.5"><Lock className="w-4 h-4" />{' '}{tr('Confirm new')}</label>
                <PasswordInput aria-label={tr('Confirm new')} className="input" autoComplete="new-password" value={pwForm.confirm} onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))} required />
              </div>
              {pwError && <div className="sm:col-span-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{pwError}</div>}
              {pwDone && <div className="sm:col-span-3 text-sm text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300 px-3 py-2 rounded-lg flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{' '}{tr('Password updated')}</div>}
              <div className="sm:col-span-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <button className="btn-primary" type="submit" disabled={pwBusy}>
                  {pwBusy ? tr('Updating…') : tr('Update password')}
                </button>
                {/* The reset signs them out everywhere once it's done (#831). */}
                <Link className="text-sm text-brand-700 dark:text-brand-300 hover:underline" to={`/forgot-password${user?.email ? `?email=${encodeURIComponent(user.email)}` : ''}`}>
                  {tr('Forgot your current password? Reset it by email')}
                </Link>
              </div>
            </form>
          </Card>

          <Card>
            <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Two-Factor Authentication')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              {tr('Add an extra layer of security to your account by requiring a code from your authenticator app when you sign in.')}
            </p>

            {user?.totpEnabled ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <span className="text-sm font-medium text-emerald-300">{tr('2FA is enabled')}</span>
                </div>
                {showDisableForm ? (
                  <form onSubmit={handleDisableTotp} className="space-y-3">
                    <p className="text-sm text-earth-400">{tr('Enter your password to disable 2FA:')}</p>
                    <PasswordInput
                     
                      value={disablePw}
                      onChange={(e) => setDisablePw(e.target.value)}
                      placeholder={tr('Your password')}
                      className="input w-full"
                      required
                    />
                    {totpErr && <div className="text-sm text-red-400">{totpErr}</div>}
                    <div className="flex gap-2">
                      <button type="submit" disabled={totpBusy} className="btn-danger flex-1">
                        {totpBusy ? tr('Disabling…') : tr('Disable 2FA')}
                      </button>
                      <button type="button" onClick={() => { setShowDisableForm(false); setDisablePw(''); setTotpErr('') }} className="btn-ghost flex-1">
                        {tr('Cancel')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <button onClick={() => setShowDisableForm(true)} className="btn-ghost w-full text-red-400 hover:text-red-300">
                    {tr('Disable 2FA')}
                  </button>
                )}
              </div>
            ) : totpSetup ? (
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-sm text-earth-400 mb-3">{tr('Scan this QR code with your authenticator app:')}</p>
                  <div className="flex justify-center p-4 bg-white rounded-xl">
                    <canvas ref={totpQrRef} />
                  </div>
                  <p className="text-xs text-earth-500 mt-2">{tr('Or enter this code manually:')}</p>
                  <p className="font-mono text-sm text-earth-300 bg-slate-900/50 px-3 py-1.5 rounded-lg mt-1 select-all">{totpSetup.secret}</p>
                </div>

                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <p className="text-xs font-semibold text-amber-300 mb-1">{tr('Save your backup codes')}</p>
                  <p className="text-xs text-amber-200/80 mb-2">{tr('Store these safely. Each code can only be used once if you lose access to your authenticator.')}</p>
                  <BackupCodesList codes={totpSetup.backupCodes} />
                </div>

                <form onSubmit={handleVerifyTotpSetup} className="space-y-3">
                  <label className="label">{tr('Enter the 6-digit code from your app to confirm')}</label>
                  <input aria-label={tr('Enter the 6-digit code from your app to confirm')}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="input w-full text-center text-lg tracking-widest font-mono"
                    autoFocus
                  />
                  {totpErr && <div className="text-sm text-red-400">{totpErr}</div>}
                  <div className="flex gap-2">
                    <button type="submit" disabled={totpBusy || totpCode.length !== 6} className="btn-primary flex-1">
                      {totpBusy ? tr('Verifying…') : tr('Enable 2FA')}
                    </button>
                    <button type="button" onClick={() => { setTotpSetup(null); setTotpCode(''); setTotpErr('') }} className="btn-ghost flex-1">
                      {tr('Cancel')}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <button onClick={handleSetupTotp} disabled={totpBusy} className="btn-primary w-full">
                {totpBusy ? tr('Setting up…') : tr('Enable 2FA')}
              </button>
            )}

            {totpDone && (
              <div className="mt-3 text-sm text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />{' '}{tr('2FA enabled successfully!')}
              </div>
            )}
          </Card>

          {/* Two-step sign-in by emailed code (#470): students, volunteers and
              parents only. School, staff, org and admin accounts must use the
              authenticator or a passkey above, so they never see this. */}
          {hasServerAccount && !isSsoAccount && !user?.username && !['admin', 'school', 'school_staff', 'org'].includes(user?.role) && (
            <Card>
              <h3 className="font-display font-semibold mb-1 flex items-center gap-2"><Mail className="w-4 h-4 text-brand-600" /> {tr('Two-step sign-in by email')}</h3>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                {tr("After your password, we'll email you a 6-digit code to finish signing in. It stops someone who learns your password. An authenticator app or passkey is stronger.")}
              </p>
              {otpMsg && <div className="mb-3 text-sm text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-300 px-3 py-2 rounded-lg flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {otpMsg}</div>}
              {otpError && <div className="mb-3 text-sm text-red-600 bg-red-50 dark:bg-red-900/20 dark:text-red-300 px-3 py-2 rounded-lg">{otpError}</div>}
              {user?.emailOtpEnabled ? (
                otpStep === 'disable' ? (
                  <form onSubmit={onDisableEmailOtp} className="flex flex-col sm:flex-row gap-2 sm:items-end">
                    <div className="flex-1">
                      <label className="label" htmlFor="otp-off-password">{tr('Your password')}</label>
                      <PasswordInput id="otp-off-password" autoComplete="current-password" className="input" required value={otpInput} onChange={(e) => setOtpInput(e.target.value)} />
                    </div>
                    <button className="btn-danger" type="submit" disabled={otpBusy || !otpInput}>{tr('Turn off')}</button>
                    <button type="button" className="btn-ghost" onClick={() => { setOtpStep('idle'); setOtpInput(''); setOtpError('') }}>{tr('Cancel')}</button>
                  </form>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-emerald-600 dark:text-emerald-400">{tr('On')}</span>
                    <button type="button" className="btn-ghost" onClick={() => { setOtpMsg(''); setOtpError(''); setOtpInput(''); setOtpStep('disable') }}>{tr('Turn off')}</button>
                  </div>
                )
              ) : otpStep === 'code' ? (
                <form onSubmit={onConfirmEmailOtp} className="flex flex-col sm:flex-row gap-2 sm:items-end">
                  <div className="flex-1">
                    <label className="label" htmlFor="otp-on-code">{tr('We emailed you a code. Enter it to turn this on.')}</label>
                    <input id="otp-on-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="input tracking-widest" required
                      value={otpInput} onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))} />
                  </div>
                  <button className="btn-primary" type="submit" disabled={otpBusy || otpInput.length !== 6}>{tr('Turn on')}</button>
                  <button type="button" className="btn-ghost" onClick={() => { setOtpStep('idle'); setOtpInput(''); setOtpError('') }}>{tr('Cancel')}</button>
                </form>
              ) : (
                <button type="button" className="btn-secondary" disabled={otpBusy} onClick={onStartEmailOtp}>{otpBusy ? tr('Sending\u2026') : tr('Turn on')}</button>
              )}
            </Card>
          )}

          {/* Server accounts only; a school-SSO account's second factor is its school's. */}
          {localStorage.getItem('voluntrack:auth_token') && !isSsoAccount && <PasskeySettings />}
          {localStorage.getItem('voluntrack:auth_token') && !isSsoAccount && <BackupCodesCard />}
          {localStorage.getItem('voluntrack:auth_token') && !isSsoAccount && <PictureKeyCard />}

          {/* Away lock (#871): a quick way back in after 5 minutes away. */}
          {localStorage.getItem('voluntrack:auth_token') && <UnlockPinCard />}

          {/* Phone apps: turn the Face ID lock off or back on (this phone only). */}
          {localStorage.getItem('voluntrack:auth_token') && <AppLockCard />}

          {localStorage.getItem('voluntrack:auth_token') && <AccountTypeCard />}

          {/* Device-only accounts: a server account has nowhere to store this PIN. */}
          {!hasServerAccount && <Card>
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-brand-600" />
              <h3 className="font-display font-semibold">{tr('App unlock PIN')}</h3>
            </div>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              {tr('Set a 4-digit app unlock PIN to sign in quickly instead of typing your password. If you forget it, reset it with your email and a PIN recovery code.')}
            </p>
            <div className="space-y-3">
              <label className="label">{tr('New app unlock PIN')}</label>
              <PasswordInput
               
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="1234"
                className="input w-full bg-slate-900/80 text-white border-white/10"
              />
              <label className="label">{tr('Confirm app unlock PIN')}</label>
              <PasswordInput
               
                inputMode="numeric"
                maxLength={4}
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="1234"
                className="input w-full bg-slate-900/80 text-white border-white/10"
              />
              <button
                type="button"
                onClick={savePin}
                disabled={!/^[0-9]{4}$/.test(pin) || pin !== pinConfirm}
                className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
              >
                {tr('Save app unlock PIN')}
              </button>
              <div className="text-xs text-earth-400">
                {tr('Forgot your app unlock PIN?')}{' '}<Link to="/reset-pin" className="text-brand-700 hover:underline">{tr('Reset it via email')}</Link>.
              </div>
              {pinSaved && <div className="text-sm text-emerald-300">{tr('App unlock PIN saved. Use it on the login screen.')}</div>}
            </div>
          </Card>}

          <Card>
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-brand-600" />
              <h3 className="font-display font-semibold">
                {isMobile ? tr('Laptop sync PIN') : tr('Mobile sync PIN')}
              </h3>
            </div>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              {isMobile
                ? tr('Generate a 5-digit PIN to sync your account with your laptop. Enter it on your computer within 15 minutes — it works once.')
                : tr('Generate a 5-digit PIN to sync your account with the mobile app. Enter it on your phone within 15 minutes — it works once.')}
            </p>
            {showSyncPasswordPrompt && syncTotpTempToken ? (
              <div className="space-y-3">
                <div className="p-4 bg-slate-900/80 rounded-xl border border-amber-500/30">
                  <p className="text-xs text-amber-300 mb-2">
                    {tr('This account uses two-factor authentication. Enter the current code from your authenticator app to finish linking.')}
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={syncTotpCode}
                    onChange={(e) => setSyncTotpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="input w-full bg-slate-900/80 text-white border-white/10 text-center tracking-widest font-mono"
                  />
                </div>
                <button
                  onClick={() => confirmSyncTotp()}
                  disabled={syncTotpCode.length !== 6 || syncPasswordBusy}
                  className="btn-primary w-full"
                >
                  {syncPasswordBusy ? tr('Verifying…') : tr('Verify & generate PIN')}
                </button>
                {syncTotpMethods.includes('passkey') && (
                  <button
                    onClick={() => confirmSyncTotp({ passkey: true })}
                    disabled={syncPasswordBusy}
                    className="btn-secondary w-full"
                  >
                    {tr('Use a passkey instead')}
                  </button>
                )}
                <button
                  onClick={() => { setShowSyncPasswordPrompt(false); setSyncTotpTempToken(''); setSyncTotpCode('') }}
                  className="btn-ghost w-full text-sm"
                >
                  {tr('Cancel')}
                </button>
              </div>
            ) : showSyncPasswordPrompt ? (
              <div className="space-y-3">
                <div className="p-4 bg-slate-900/80 rounded-xl border border-amber-500/30">
                  <p className="text-xs text-amber-300 mb-2">
                    {tr('To enable cross-device sync, enter your account password to link this device to the server.')}
                  </p>
                  <div className="relative">
                    <input
                      type={showPwText ? 'text' : 'password'}
                      value={syncPassword}
                      onChange={(e) => setSyncPassword(e.target.value)}
                      placeholder={tr('Your password')}
                      className="input w-full bg-slate-900/80 text-white border-white/10 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwText(!showPwText)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-earth-400 hover:text-white"
                      tabIndex={-1}
                    >
                      {showPwText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  onClick={confirmSyncPin}
                  disabled={!syncPassword || syncPasswordBusy}
                  className="btn-primary w-full"
                >
                  {syncPasswordBusy ? tr('Linking…') : tr('Link account & generate PIN')}
                </button>
                <button
                  onClick={() => { setShowSyncPasswordPrompt(false); setSyncPassword('') }}
                  className="btn-ghost w-full text-sm"
                >
                  {tr('Cancel')}
                </button>
              </div>
            ) : !showSyncPin ? (
              <button
                onClick={generateSyncPin}
                className="btn-primary w-full"
              >
                {isMobile ? tr('Generate laptop sync PIN') : tr('Generate mobile sync PIN')}
              </button>
            ) : (
              <div className="space-y-3">
                <div className="p-4 bg-slate-900/80 rounded-xl border border-white/10">
                  <div className="text-xs text-earth-400 mb-1">{tr('Your sync PIN')}</div>
                  <div className="text-2xl font-mono font-bold text-white tracking-wider">{displaySyncPin}</div>
                  {syncSecondsLeft != null && (
                    <div className="text-xs text-earth-400 mt-1" aria-live="polite">
                      {tr('Works once · expires in {time}', { time: `${Math.floor(syncSecondsLeft / 60)}:${String(syncSecondsLeft % 60).padStart(2, '0')}` })}
                    </div>
                  )}
                </div>
                {showQR ? (
                  <div className="flex justify-center p-4 bg-white rounded-xl">
                    <canvas ref={qrCanvasRef} />
                  </div>
                ) : (
                  <button onClick={() => setShowQR(true)} className="btn-secondary w-full">
                    <QrCode className="w-4 h-4 mr-2" />{' '}{tr('Show QR code')}
                  </button>
                )}
                <button onClick={copySyncPin} className="btn-secondary w-full">
                  <Copy className="w-4 h-4 mr-2" />{' '}{tr('Copy PIN')}
                </button>
                <button onClick={generateSyncPin} className="btn-ghost w-full text-sm">
                  {tr('Generate new PIN')}
                </button>
              </div>
            )}
          </Card>
        </CollapsibleSection>

        {(user?.role === 'student' || user?.role === 'parent') && (
          <CollapsibleSection id="family" icon={Users} label={tr('Family')} defaultOpen={true}>
            {user?.role === 'student' && (
              <Card>
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-brand-600" />
                  <h3 className="font-display font-semibold">{tr('Share with a parent')}</h3>
                </div>
                <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
                  {tr('Generate a code and share it with a parent so they can follow your logged hours and verification status. Only hours logged from now on will be visible to them. Each code works once — generate another for a second parent.')}
                </p>
                {childLinkCode ? (
                  <div className="space-y-3">
                    <div className="p-4 bg-slate-900/80 rounded-xl border border-white/10">
                      <div className="text-xs text-earth-400 mb-1">{tr('Your link code')}</div>
                      <div className="text-2xl font-mono font-bold text-white tracking-wider">{childLinkCode}</div>
                    </div>
                    <button onClick={generateChildLinkCode} disabled={childLinkBusy} className="btn-ghost w-full text-sm">
                      {childLinkBusy ? tr('Generating…') : tr('Generate new code')}
                    </button>
                  </div>
                ) : (
                  <button onClick={generateChildLinkCode} disabled={childLinkBusy} className="btn-primary w-full">
                    {childLinkBusy ? tr('Generating…') : tr('Generate link code')}
                  </button>
                )}
                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="text-sm font-medium mb-2">{tr('Parents who can see your hours')}</div>
                  {linkedParents.length === 0 ? (
                    <div className="text-sm text-earth-500 dark:text-earth-400">{tr('No one yet.')}</div>
                  ) : (
                    <ul className="space-y-2">
                      {linkedParents.map((p) => (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/40 px-3 py-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{p.name}</div>
                            <div className="text-xs text-earth-400 truncate">{p.email}</div>
                            <label className="mt-1.5 flex items-center gap-2 text-xs text-earth-300 cursor-pointer">
                              <input type="checkbox" className="w-3.5 h-3.5" checked={Boolean(p.historyShared)} onChange={(e) => setShareHistory(p.id, e.target.checked)} />
                              {tr('Also show hours I logged before they linked')}
                            </label>
                          </div>
                          {p.lockedUntil && <span className="text-xs text-earth-400 shrink-0 max-w-[12rem] text-right">{lockText(p.lockedUntil)}</span>}
                          {!p.lockedUntil && leavingParent?.id !== p.id && (
                            <button onClick={() => setLeavingParent({ id: p.id, pin: '', error: '', busy: false })} className="btn-ghost text-sm shrink-0">{tr('Remove')}</button>
                          )}
                          {leavingParent?.id === p.id && (
                            <form className="basis-full mt-2" onSubmit={(e) => { e.preventDefault(); removeLinkedParent(p.id, leavingParent.pin.trim()) }}>
                              <p className="text-xs text-earth-400 mb-1.5">{tr('Ask {name} for a one-time code from their Family dashboard, then type it here.', { name: p.name })}</p>
                              <div className="flex flex-wrap gap-2">
                                <input className="input w-36 tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" aria-label={tr('Code')} value={leavingParent.pin} onChange={(e) => setLeavingParent((l) => ({ ...l, pin: e.target.value.replace(/\D/g, '') }))} autoFocus />
                                <button type="submit" className="btn-primary btn-sm" disabled={leavingParent.busy || leavingParent.pin.length !== 6}>{tr('Remove')}</button>
                                <button type="button" className="btn-ghost btn-sm" onClick={() => setLeavingParent(null)}>{tr('Cancel')}</button>
                              </div>
                              {leavingParent.error && <p className="text-sm text-red-400 mt-2" role="alert">{leavingParent.error}</p>}
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            )}

            {user?.role === 'parent' && (
              <Card>
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-brand-600" />
                  <h3 className="font-display font-semibold">{tr('Link your child')}</h3>
                </div>
                <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
                  {tr('Enter the code your child generated in their Settings to follow their logged hours.')}
                </p>
                <input
                  type="text"
                  value={linkChildInput}
                  onChange={(e) => setLinkChildInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                  placeholder="K7XQ-2M9P"
                  className="input w-full font-mono"
                />
                {linkChildErr && <div className="text-sm text-red-600 dark:text-red-300 mt-2">{linkChildErr}</div>}
                <button onClick={linkChild} disabled={!linkChildInput.trim() || linkChildBusy} className="btn-primary w-full mt-3 disabled:opacity-50 disabled:cursor-not-allowed">
                  {linkChildBusy ? tr('Linking…') : tr('Link child')}
                </button>

                {linkedChildren.length > 0 && (
                  <div className="mt-5 space-y-2">
                    <div className="text-xs text-earth-400 uppercase tracking-wide">{tr('Linked children')}</div>
                    {linkedChildren.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-xl border border-earth-200/60 dark:border-white/[0.06] px-3 py-2">
                        <div>
                          <div className="text-sm font-medium">{c.name}</div>
                          <div className="text-xs text-earth-400">{c.email}</div>
                        </div>
                        {c.lockedUntil ? (
                          <span className="text-xs text-earth-400 shrink-0 max-w-[12rem] text-right">{lockText(c.lockedUntil)}</span>
                        ) : (
                          <button onClick={() => unlinkChild(c.id)} className="btn-ghost p-1.5" title={tr('Unlink')}>
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </CollapsibleSection>
        )}

        {/* Only what applies to this kind of account (#829): goals, portfolio and
            interests are for students (the only role that logs hours); the
            organizer profile is for anyone who runs events. */}
        {(isStudent || showsOrganizerProfile) && (
        <CollapsibleSection id="profile" icon={Star} label={isStudent ? tr('Goals & Data') : tr('Your profile')} defaultOpen={true}>
          {isStudent && (
          <Card>
            <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Star className="w-4 h-4 text-amber-500" />{' '}{tr('Goals')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">{tr('Set a target and we\'ll track your progress toward it. The primary goal powers your dashboard ring.')}</p>

            {goals.length === 0 ? (
              <div className="text-sm text-earth-500 dark:text-earth-400 py-4 text-center border border-dashed border-earth-200 dark:border-[#243529] rounded-xl mb-4">
                {tr('No goals yet — add one below.')}
              </div>
            ) : (
              <ul className="space-y-2 mb-4">
                {goals.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25]">
                    <button
                      onClick={() => makePrimary(g.id)}
                      className={`w-5 h-5 rounded-full border-2 ${g.primary ? 'bg-brand-500 border-brand-500' : 'border-earth-300 dark:border-[#3a4a3f]'}`}
                      title={g.primary ? tr('Primary goal') : tr('Make primary')}
                      aria-label={tr('Toggle primary')}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium truncate">{g.title}</div>
                      <div className="text-xs text-earth-500 dark:text-earth-400">
                        {tr('{done} of {target}h', { done: Math.round(hoursForGoal(g, counted) * 10) / 10, target: g.targetHours })}
                        {g.deadline && <> · {tr('by {date}', { date: format(parseISO(g.deadline), 'd MMM yyyy') })}</>}
                      </div>
                      {goalCategory(g) && (
                        <span className={`chip mt-1 ${categoryColor(goalCategory(g))}`}>{tr('Only {category} hours', { category: tr(goalCategory(g)) })}</span>
                      )}
                      <GoalLetter
                        goal={g}
                        editing={letterFor === g.id}
                        text={letterText}
                        onText={setLetterText}
                        onStart={() => { setLetterFor(g.id); setLetterText('') }}
                        onCancel={() => setLetterFor(null)}
                        onSave={() => {
                          saveGoal({ ...g, letter: letterText.trim(), letterAt: new Date().toISOString(), letterOpenedAt: null })
                          setLetterFor(null)
                          setToastMessage(tr('Letter sealed'))
                          setToast(true)
                        }}
                      />
                    </div>
                    <button onClick={() => removeGoal(g.id)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20" title={tr('Delete')}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={addGoal} className="flex flex-wrap gap-2">
              <input
                id="goal-title"
                className="input flex-1 min-w-[180px]" placeholder={tr('Goal title (e.g. Service hours)')}
                value={newGoal.title} onChange={(e) => setNewGoal((g) => ({ ...g, title: e.target.value }))}
              />
              <input
                id="goal-target"
                type="number" min="1" className="input w-24" aria-label={tr('Target hours')} title={tr('Target hours')}
                value={newGoal.targetHours} onChange={(e) => setNewGoal((g) => ({ ...g, targetHours: e.target.value }))}
              />
              <input
                id="goal-deadline"
                type="date" className="input w-[150px]" aria-label={tr('Deadline (optional)')} title={tr('Deadline (optional)')}
                value={newGoal.deadline} onChange={(e) => setNewGoal((g) => ({ ...g, deadline: e.target.value }))}
              />
              <select
                id="goal-category"
                className="input w-[190px]" aria-label={tr('Cause (optional)')} title={tr('Cause (optional)')}
                value={newGoal.category} onChange={(e) => setNewGoal((g) => ({ ...g, category: e.target.value }))}
              >
                <option value="">{tr('All causes')}</option>
                {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
              </select>
              <button className="btn-primary shrink-0"><Plus className="w-4 h-4" />{' '}{tr('Add')}</button>
              <div className="basis-full">
                {writeLetter ? (
                  <>
                    <label className="label" htmlFor="goal-letter">{tr('A letter to future you')}</label>
                    <textarea
                      id="goal-letter"
                      className="input min-h-[5rem] resize-y"
                      maxLength={1000}
                      placeholder={tr('Why this goal matters to you, and what you hope you’ll have done by then…')}
                      value={newGoal.letter}
                      onChange={(e) => setNewGoal((g) => ({ ...g, letter: e.target.value }))}
                    />
                    <p className="text-xs text-earth-400 mt-1">{tr('It stays sealed and opens on your dashboard when you reach this goal. Only you can read it.')}</p>
                  </>
                ) : (
                  <button type="button" className="text-sm text-brand-600 dark:text-brand-400 font-medium" onClick={() => setWriteLetter(true)}>
                    ✉ {tr('Add a letter to future you (optional)')}
                  </button>
                )}
              </div>
            </form>
            <p className="text-xs text-earth-400 mt-2">{tr('Add a deadline and the dashboard works out the pace you need to keep.')}</p>
            <p className="text-xs text-earth-400 mt-1">{tr('Pick a cause to count only hours logged in that category, like 20 hours in Environmental.')}</p>
          </Card>
          )}
          {isStudent && <HomeHelpCard />}
          {isStudent && <PortfolioCard />}
          {isStudent && <InterestsCard />}
          {showsOrganizerProfile && <OrganizerProfileCard />}
          {user?.role === 'volunteer' && <VerifiedPartnerCard />}
          {user?.role === 'volunteer' && <FeatureSwitchesCard tenant="organizer" />}
          {user?.role === 'volunteer' && <OrganizerExtrasCard />}
        </CollapsibleSection>
        )}

        {(canJoinSchool || user?.role === 'school') && (
        <CollapsibleSection id="school" icon={School} label={tr('School')} defaultOpen={true}>
          {canJoinSchool && (
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <School className="w-4 h-4 text-brand-600" />
                {/* Once linked this card is about the school you are in —
                    and about moving to another one — so "Join school" only
                    describes the unlinked case. */}
                <h3 className="font-display font-semibold">{user.schoolId ? tr('Your school') : tr('Join school')}</h3>
              </div>
              {user.schoolId ? (
                <div className="space-y-3">
                  {schoolInfo && (
                    <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
                      {/* Name only — this block is student-only (canJoinSchool),
                          and a linked student has no use for the join code. */}
                      <p className="font-medium">{schoolInfo.name}</p>
                    </div>
                  )}
                  <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Upload verification PDFs for approval.')}</p>
                  <Link to="/my-documents" className="btn-secondary w-full flex items-center justify-center">
                    <Upload className="w-4 h-4 mr-2" />{' '}{tr('Upload & view PDFs')}
                  </Link>

                  {/* Changing schools keeps the same account: the hours and
                      approvals move with it. The receiving school has to
                      accept first, so nothing happens the moment a code is
                      typed (#143 step 5). */}
                  <div className="pt-3 border-t border-white/10">
                    {pendingTransfer ? (
                      <div className="space-y-2">
                        <p className="text-sm">
                          {tr('Waiting for {school} to accept your transfer.', { school: pendingTransfer.to_school_name })}
                        </p>
                        <p className="text-xs text-earth-500 dark:text-earth-400">
                          {schoolInfo?.name
                            ? tr('Your hours stay with {school} until they do.', { school: schoolInfo.name })
                            : tr('Your hours stay with your current school until they do.')}
                        </p>
                        <button onClick={cancelTransfer} disabled={transferBusy} className="btn-ghost w-full text-sm">
                          {transferBusy ? tr('Cancelling…') : tr('Cancel request')}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm font-medium">{tr('Moving to a different school?')}</p>
                        <p className="text-xs text-earth-500 dark:text-earth-400">
                          {tr('Enter their code. Your hours and approvals move with your account once they accept.')}
                        </p>
                        <input
                          type="text"
                          value={schoolCode}
                          onChange={(e) => setSchoolCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                          placeholder="new-school-code"
                          className="input w-full"
                        />
                        <button
                          onClick={handleSchoolCode}
                          disabled={!schoolCode || schoolBusy}
                          className="btn-secondary w-full"
                        >
                          {schoolBusy ? tr('Requesting…') : tr('Request transfer')}
                        </button>
                  {gradeAsk && <GradePicker grades={gradeAsk.grades} schoolName={gradeAsk.schoolName} needsGrade={gradeAsk.needsGrade} needsStudentId={gradeAsk.needsStudentId} busy={schoolBusy} onPick={(x) => handleSchoolCode(x)} />}
                      </div>
                    )}
                  </div>

                  {/* Leaving outright, not moving: graduated, homeschooling. */}
                  <div className="pt-3 border-t border-white/10">
                    {confirmLeave ? (
                      <div className="space-y-2">
                        <p className="text-sm">{tr('Leave')}{' '}{schoolInfo?.name || tr('your school')}?</p>
                        <p className="text-xs text-earth-500 dark:text-earth-400">
                          {tr('They will no longer see your hours or the reports you sent them. Your hours stay in your account, and you can join a school again with its code.')}
                        </p>
                        <div className="flex gap-2">
                          <button onClick={leaveSchool} disabled={leaveBusy} className="btn-danger flex-1 text-sm">
                            {leaveBusy ? tr('Leaving…') : tr('Leave school')}
                          </button>
                          <button onClick={() => setConfirmLeave(false)} disabled={leaveBusy} className="btn-ghost flex-1 text-sm">{tr('Cancel')}</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setConfirmLeave(true)} className="btn-ghost w-full text-sm text-red-400">
                        {tr('Leave school')}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {schoolInvites.map((inv) => (
                    <div key={inv.id} className="rounded-xl border border-brand-500/40 bg-brand-500/10 p-3 space-y-2">
                      <p className="text-sm">{tr('{school} wants to add you to their school.', { school: inv.schoolName })}</p>
                      <p className="text-xs text-earth-500 dark:text-earth-400">{tr('If you accept, they can see the hours you log and review them.')}</p>
                      <div className="flex gap-2">
                        <button onClick={() => decideSchoolInvite(inv.id, 'accept')} disabled={inviteBusy === inv.id} className="btn-primary flex-1 text-sm">{tr('Accept')}</button>
                        <button onClick={() => decideSchoolInvite(inv.id, 'decline')} disabled={inviteBusy === inv.id} className="btn-ghost flex-1 text-sm">{tr('Decline')}</button>
                      </div>
                    </div>
                  ))}
                  <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Enter your school code to link your account.')}</p>
                  <input
                    type="text"
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="cisd-12345"
                    className="input w-full"
                  />
                  <button
                    onClick={handleSchoolCode}
                    disabled={!schoolCode || schoolBusy}
                    className="btn-primary w-full"
                  >
                    {schoolBusy ? tr('Joining…') : tr('Join school')}
                  </button>
                  {gradeAsk && <GradePicker grades={gradeAsk.grades} schoolName={gradeAsk.schoolName} needsGrade={gradeAsk.needsGrade} needsStudentId={gradeAsk.needsStudentId} busy={schoolBusy} onPick={(x) => handleSchoolCode(x)} />}
                </div>
              )}
            </Card>
          )}

          {(user?.role === 'school' || user?.role === 'school_staff') && <SchoolAccessCard role={user.role} />}
          {user?.role === 'school' && (
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <School className="w-4 h-4 text-brand-600" />
                <h3 className="font-display font-semibold">{tr('School dashboard')}</h3>
              </div>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">{tr('View students, review uploaded PDFs, and manage approvals.')}</p>
              <Link to="/school/dashboard" className="btn-primary w-full flex items-center justify-center">
                {tr('Open school dashboard')}
              </Link>
            </Card>
          )}

          {user?.role === 'school' && schoolInfo && (
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <Hash className="w-4 h-4 text-brand-600" />
                <h3 className="font-display font-semibold">{tr('School code')}</h3>
              </div>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                {tr('Students enter this in Settings → Join school to link their account to {school}.', { school: schoolInfo.name })}
              </p>

              <div className="flex items-center gap-2 mb-4">
                <code className="flex-1 overflow-x-auto rounded-lg bg-earth-100 dark:bg-earth-800 px-3 py-2 font-mono text-sm">{schoolInfo.pin}</code>
                <button
                  type="button"
                  title={tr('Copy school code')}
                  className="btn-sm btn-ghost shrink-0"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(schoolInfo.pin)
                      setOwnCodeCopied(true)
                      setTimeout(() => setOwnCodeCopied(false), 2000)
                    } catch { /* clipboard blocked — the code is selectable on screen */ }
                  }}
                >
                  {ownCodeCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>

              <form
                className="space-y-2"
                onSubmit={async (e) => {
                  e.preventDefault()
                  const next = ownCodeDraft.trim().toLowerCase()
                  if (!next || next === schoolInfo.pin) return
                  setOwnCodeErr('')
                  setOwnCodeBusy(true)
                  try {
                    const res = await fetch(`${apiUrl}/school/code`, {
                      method: 'PATCH',
                      headers: authHeaders(),
                      body: JSON.stringify({ pin: next }),
                    })
                    const data = await res.json()
                    if (!res.ok) throw new Error(data.error || 'Could not update school code.')
                    setSchoolInfo({ ...schoolInfo, pin: data.pin })
                    setOwnCodeDraft(data.pin)
                    setToastMessage(tr('School code updated!'))
                    setToast(true)
                  } catch (err) {
                    setOwnCodeErr(err.message)
                  } finally {
                    setOwnCodeBusy(false)
                  }
                }}
              >
                <label className="text-sm text-earth-500 dark:text-earth-400">{tr('Change code')}</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ownCodeDraft}
                    onChange={(e) => { setOwnCodeErr(''); setOwnCodeDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')) }}
                    placeholder="cisd-12345"
                    className="input flex-1"
                  />
                  <button type="submit" className="btn-primary" disabled={ownCodeBusy || !ownCodeDraft.trim() || ownCodeDraft.trim() === schoolInfo.pin}>
                    {ownCodeBusy ? tr('Saving…') : tr('Save')}
                  </button>
                </div>
                {ownCodeErr && <p className="text-sm text-red-500">{ownCodeErr}</p>}
                <p className="text-xs text-earth-500 dark:text-earth-400">
                  {tr('Letters followed by 3–5 digits, e.g. {example}. Students already linked to your school stay linked — only the code new students type changes.', { example: 'cisd-12345' })}
                </p>
              </form>
            </Card>
          )}
        </CollapsibleSection>
        )}

        {user?.role === 'org' && (
          <CollapsibleSection id="organization" icon={Building2} label={tr('District')} defaultOpen={true}>
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <Building2 className="w-4 h-4 text-brand-600" />
                <h3 className="font-display font-semibold">{user.name}</h3>
              </div>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
                {orgSchools === null
                  ? tr('Manage the schools your organization owns, review their hours, and invite new ones.')
                  : `${orgSchools.length} ${orgSchools.length === 1 ? 'school' : 'schools'} in your organization.`}
              </p>
              {orgSchools?.length > 0 && (
                <ul className="mb-4 space-y-1 text-sm">
                  {orgSchools.map((s) => (
                    <li key={s.id} className="rounded-lg bg-earth-100/60 dark:bg-white/[0.04] px-3 py-1.5">{s.name}</li>
                  ))}
                </ul>
              )}
              <Link to="/organization/dashboard" className="btn-primary w-full flex items-center justify-center">
                {tr('Open organization dashboard')}
              </Link>
              <p className="text-xs text-earth-500 dark:text-earth-400 mt-3">
                {tr('Districts add schools by email invite from the dashboard — there is no district-wide join code.')}
              </p>
            </Card>
          </CollapsibleSection>
        )}

        <CollapsibleSection id="notifications" icon={Bell} label={tr('Reminders & Notifications')} defaultOpen={false}>
          {canOpen(user?.role, '/reminders') && (
            <Card>
              <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Bell className="w-4 h-4 text-brand-600" />{' '}{tr('Reminders')}</h3>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
                {tr('Set up weekly or one-time reminders so you never forget to log your volunteer hours.')}
              </p>
              <Link to="/reminders" className="btn-primary inline-flex items-center gap-2">
                <Bell className="w-4 h-4" />{' '}{tr('Manage reminders')}
              </Link>
            </Card>
          )}

          <PushNotificationsCard role={user?.role} />

          {isNativeApp && (
            <Card>
              <h3 className="font-display font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Camera, location, microphone and notifications')}</h3>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">{tr('See what VolunTrack can use on this phone, and allow what you need.')}</p>
              <button type="button" className="btn-ghost" onClick={openAppPermissions}>{tr('Check app permissions')}</button>
            </Card>
          )}

          {['school', 'org', 'volunteer'].includes(user?.role) && <ApiKeysCard />}
          {['school', 'org', 'volunteer'].includes(user?.role) && <WebhooksCard />}

          {(user?.role === 'student' || user?.role === 'volunteer') && <CalendarFeedCard />}

          {(user?.role === 'student' || user?.role === 'volunteer') && <YourWeekCard role={user?.role} />}
          {user?.role === 'student' && <ComebackEmailCard />}
          {user?.role === 'student' && <MonthlyProgressEmailCard />}
          {['school', 'school_staff', 'org'].includes(user?.role) && <AdviserDigestEmailCard />}
          {user?.role === 'school_staff' && <ScheduledReportsCard />}

          <Card>
            <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Privacy')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400">
              {privacyNote(user?.role, Boolean(localStorage.getItem('voluntrack:auth_token')))}
            </p>
            <div className="text-xs text-earth-500 dark:text-earth-400 mt-3 space-y-1">
              <div>{tr('Signed in as')}{' '}<span className="font-medium text-earth-800 dark:text-earth-100">{user?.username || user?.email}</span></div>
              <div>{tr('Role:')}{' '}<span className="font-medium text-earth-800 dark:text-earth-100">{roleLabel(user?.role)}</span></div>
            </div>
          </Card>

          {user?.role === 'admin' && (
            <Card>
              <Link to="/admin" className="block p-4 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 transition">
                <div className="flex items-center gap-2 mb-1">
                  <ShieldCheck className="w-4 h-4 text-brand-600" />
                  <span className="font-semibold text-earth-900 dark:text-earth-100">{tr('Admin inbox')}</span>
                </div>
                <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Review contact form submissions.')}</p>
              </Link>
            </Card>
          )}
        </CollapsibleSection>

        <CollapsibleSection id="about" icon={Info} label={tr('About & Account')} defaultOpen={false}>
          {['student', 'volunteer', 'parent'].includes(user?.role) && <BlockedOrganizers />}
          {isNativeApp ? (
            // The app has no website footer, so the links it carried live here.
            <Card className="p-0 overflow-hidden">
              {[
                { to: '/help', label: 'Help', icon: HelpCircle },
                { to: '/contact', label: 'Contact us', icon: Mail },
                { to: '/status', label: 'System status', icon: Activity },
                { to: '/privacy', label: 'Privacy Policy', icon: ShieldCheck },
                { to: '/terms', label: 'Terms of Service', icon: FileText },
              ].map(({ to, label, icon: Icon }) => (
                <Link key={to} to={to} className="flex items-center gap-3 border-b border-white/5 px-4 py-3.5 last:border-0 active:bg-white/5">
                  <Icon className="w-5 h-5 text-brand-500" />
                  <span className="flex-1 text-sm font-medium">{label}</span>
                  <ChevronRight className="w-4 h-4 opacity-40" />
                </Link>
              ))}
              <a href={LINKTREE_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 border-b border-white/5 px-4 py-3.5 active:bg-white/5">
                <Share2 className="w-5 h-5 text-brand-500" />
                <span className="flex-1 text-sm font-medium">{tr('Follow VolunTrack (Instagram and more)')}</span>
                <ExternalLink className="w-4 h-4 opacity-40" />
              </a>
              <div className="px-4 py-3 text-xs text-earth-500">VolunTrack {import.meta.env.VITE_APP_VERSION}</div>
            </Card>
          ) : (
            <Card>
              <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Info className="w-4 h-4 text-brand-600" />{' '}{tr('About')}</h3>
              <p className="text-sm text-earth-500 dark:text-earth-400">
                {tr('VolunTrack co.')}{' '}<Link to="/about" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('About')}</Link>{' · '}<Link to="/contact" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('Contact us')}</Link>
              </p>
            </Card>
          )}

          <Card>
            <button
              onClick={async () => { if (inTestSession(user)) { logout(); nav('/login') } else if (await okToSignOut()) { logout(); nav('/login') } }}
              className="btn-danger w-full"
            >
              <LogOut className="w-4 h-4" />{' '}{tr('Sign out')}
            </button>
          </Card>

          <Card className="border-red-500/30 bg-red-950/10">
            <div className="inline-flex items-center gap-3 rounded-3xl border border-red-500/40 bg-red-600/10 px-4 py-3 text-sm font-semibold text-red-100 shadow-sm shadow-red-500/10 mb-4">
              <span className="inline-flex h-3 w-3 rounded-full bg-red-400 shadow-red-500/30 shadow-md" />
              <span className="uppercase tracking-[0.22em] text-red-100/90">{tr('Warning')}</span>
              <span className="text-red-100 max-w-xl">{tr('Deleting your account erases it from this device and from our servers, and cannot be undone.')}</span>
            </div>
            <h3 className="font-display font-semibold mb-3 text-red-300">{tr('Delete account')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              {tr('Remove your account and your VolunTrack data — from this device and, if you have an account with us, from our servers too. This action cannot be undone.')}
            </p>
            {confirmDelete ? (
              <div className="space-y-4">
                <div className="rounded-3xl border border-red-500/20 bg-red-500/10 p-4 text-red-100">
                  <p className="font-semibold">{tr('Confirm account deletion')}</p>
                  <p className="text-sm text-red-100/80">{tr('This is permanent. Your volunteer logs, goals, achievements, and reminder data will be erased.')}</p>
                  {hasServerAccount && user?.role !== 'parent' && (
                    <p className="text-sm text-red-100/80 mt-2">{tr("We'll email you a copy of your logged hours as a spreadsheet, so you keep a record.")}</p>
                  )}
                </div>
                {deleteImpact?.upcomingEvents > 0 && (
                  <div role="alert" className="rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 text-amber-100">
                    <p className="font-semibold">
                      {deleteImpact.upcomingEvents === 1
                        ? tr('You have 1 upcoming event you posted.')
                        : tr('You have {n} upcoming events you posted.', { n: deleteImpact.upcomingEvents })}
                    </p>
                    <p className="text-sm text-amber-100/80">
                      {deleteImpact.peopleSignedUp === 0
                        ? tr('Deleting your account will cancel them. Nobody has signed up yet.')
                        : deleteImpact.peopleSignedUp === 1
                          ? tr('Deleting your account will cancel them, and the 1 person signed up will get an email saying the event is cancelled.')
                          : tr('Deleting your account will cancel them, and the {n} people signed up will get an email saying the event is cancelled.', { n: deleteImpact.peopleSignedUp })}
                    </p>
                  </div>
                )}
                <div className="space-y-3">
                  <div className="text-sm text-earth-200">{tr('Type {word} to confirm.', { word: 'delete' })}</div>
                  <input
                    value={deleteConfirmationText}
                    onChange={(e) => setDeleteConfirmationText(e.target.value)}
                    placeholder={tr('Type delete to confirm')}
                    className="input w-full bg-slate-900/80 text-white border-white/10"
                  />
                  {hasServerAccount && (
                    <>
                      <div className="text-sm text-earth-200">
                        {isSsoAccount
                          ? tr('Then type your email address, {email}.', { email: user?.email || '' })
                          : tr('Then re-enter your password.')}
                      </div>
                      <input
                        type={isSsoAccount ? 'email' : 'password'}
                        autoComplete={isSsoAccount ? 'email' : 'current-password'}
                        value={deleteSecret}
                        onChange={(e) => setDeleteSecret(e.target.value)}
                        placeholder={isSsoAccount ? tr('your email address') : tr('Your password')}
                        className="input w-full bg-slate-900/80 text-white border-white/10"
                      />
                    </>
                  )}
                  {deleteError && <p className="text-sm text-red-300">{deleteError}</p>}
                </div>
                <div className="flex flex-col gap-3 sm:flex-row">
                  {/* Hold to confirm: a mis-tap can't delete an account. */}
                  <HoldButton
                    onConfirm={handleDeleteAccount}
                    ms={1500}
                    disabled={deleteBusy || deleteConfirmationText.trim().toLowerCase() !== 'delete' || (hasServerAccount && !deleteSecret)}
                    className="btn-danger w-full disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {deleteBusy ? tr('Deleting…') : tr('Hold to delete everything')}
                  </HoldButton>
                  <button onClick={() => { setConfirmDelete(false); setDeleteConfirmationText(''); setDeleteSecret(''); setDeleteError('') }} className="btn-secondary w-full">{tr('Cancel')}</button>
                </div>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="btn-danger w-full">
                <Trash2 className="w-4 h-4 mr-2" />{' '}{tr('Delete account')}
              </button>
            )}
          </Card>
        </CollapsibleSection>

      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{toastMessage}</Toast>
    </AppLayout>
  )
}

// Letter to future you (#1532), under each goal: sealed until the goal is
// reached, then readable here too.
function GoalLetter({ goal, editing, text, onText, onStart, onCancel, onSave }) {
  const [reading, setReading] = useState(false)
  if (editing) {
    return (
      <div className="mt-2">
        <textarea
          aria-label={tr('A letter to future you')}
          className="input min-h-[4.5rem] resize-y text-sm"
          maxLength={1000}
          placeholder={tr('Why this goal matters to you, and what you hope you’ll have done by then…')}
          value={text}
          onChange={(e) => onText(e.target.value)}
        />
        <div className="flex gap-2 mt-1">
          <button type="button" className="btn-sm btn-primary" disabled={!text.trim()} onClick={onSave}>{tr('Seal it')}</button>
          <button type="button" className="btn-sm btn-ghost" onClick={onCancel}>{tr('Cancel')}</button>
        </div>
      </div>
    )
  }
  if (!goal.letter) {
    return <button type="button" className="text-xs text-brand-600 dark:text-brand-400 mt-1" onClick={onStart}>✉ {tr('Write a letter to future you')}</button>
  }
  if (!goal.letterOpenedAt) {
    return <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">🔒 {tr('Sealed letter · opens when you reach {n} hours', { n: goal.targetHours })}</p>
  }
  return (
    <div className="mt-1">
      <button type="button" className="text-xs text-brand-600 dark:text-brand-400" onClick={() => setReading((r) => !r)}>
        ✉ {reading ? tr('Hide your letter') : tr('Read your letter')}
      </button>
      {reading && <p className="text-sm mt-1 whitespace-pre-wrap break-words italic">{goal.letter}</p>}
    </div>
  )
}

// The Privacy card's one line, true for the kind of account reading it: only
// a student logs hours, and only an account with no sign-in keeps them on the
// device alone.
function privacyNote(role, signedIn) {
  if (!signedIn) return tr('Your logged hours are stored on this device. If you\'ve created an account, some features above (Family sharing, school linking, cross-device sync, two-factor authentication) also store data on our server. Sign out below to clear your session.')
  if (role === 'student') return tr('Your hours are saved to your account and synced across your devices. A copy stays on this device so the app works offline. We never sell your data or show ads.')
  if (role === 'parent') return tr('Your account and your family links are kept on our server. You can see your child’s hours, but only your child and their school can change them. We never sell your data or show ads.')
  return tr('Your account is kept on our server. We never sell your data or show ads. Sign out below to end your session on this device.')
}
