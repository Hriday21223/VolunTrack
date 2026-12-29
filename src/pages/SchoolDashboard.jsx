import { lazy, Suspense, useCallback, useState, useEffect, useRef } from 'react'
import PreviewStudentView from '@/components/PreviewStudentView.jsx'
import StudentAvatar from '@/components/StudentAvatar.jsx'
import { useNavigate, Link, useParams, useLocation } from 'react-router-dom'
import TabLink from '@/components/TabLink.jsx'
import SlidingHighlight from '@/components/SlidingHighlight.jsx'
import { useQueryParam } from '@/lib/useQueryParam.js'
import { schoolTabsFromPath, schoolPathFor } from '@/lib/dashboardTabs.js'
import { useSlideDirection } from '@/hooks/useMotion.js'
import { HardDrive, Trophy, ArrowLeft, Upload, CheckCircle, XCircle, Clock, FileText, Download, Eye, Search, Users, MapPin, Calendar, MessageSquare, Bell, ShieldCheck, Trash2, Receipt, KeyRound, Globe, Palette, Hash, Copy, Check, ClipboardList, GraduationCap, UserCog, History } from 'lucide-react'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import FoundingClubCard from '@/components/FoundingClubCard.jsx'
import Toast from '@/components/Toast.jsx'
import PendingLimitedNotice from '@/components/PendingLimitedNotice.jsx'
import AnnouncementBanner from '@/components/AnnouncementBanner.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import SsoSettings from '@/components/SsoSettings.jsx'
import RequirementsSettings from '@/components/RequirementsSettings.jsx'
import HandoverForm from '@/components/HandoverForm.jsx'
import StudentNotes from '@/components/StudentNotes.jsx'
import { fetchNoteCounts } from '@/lib/studentNotes.js'
import SchoolVsSchoolCard from '@/components/SchoolVsSchoolCard.jsx'
import ImpactReportCard from '@/components/ImpactReportCard.jsx'
import { HANDOVER_ENDPOINTS } from '@/lib/handover.js'
import { gradeLabel, gradeKey, SCHOOL_GRADES } from '@policy'
import { useMyRequirements } from '@/lib/requirements.js'
import TenantDomainSettings from '@/components/TenantDomainSettings.jsx'
import RenewalCard from '@/components/RenewalCard.jsx'
import SchoolContactEmailCard from '@/components/SchoolContactEmailCard.jsx'
import TenantBrandingSettings from '@/components/TenantBrandingSettings.jsx'
import OwnStorageCard from '@/components/OwnStorageCard.jsx'
import HoursReportPanel from '@/components/HoursReportPanel.jsx'
import ClubsPanel from '@/components/ClubsPanel.jsx'
import ClubLeadersCard from '@/components/ClubLeadersCard.jsx'
import { askParentComing } from '@/lib/parentComing.js'
import YearEndPacketCard from '@/components/YearEndPacketCard.jsx'
import ImpactMapCard from '@/components/ImpactMapCard.jsx'
import StudentProgressPanel from '@/components/StudentProgressPanel.jsx'
import GraduationReportPanel from '@/components/GraduationReportPanel.jsx'
import GradeRolloverCard from '@/components/GradeRolloverCard.jsx'
import SchoolStarterKit from '@/components/SchoolStarterKit.jsx'
import LeaderboardSettingsCard from '@/components/LeaderboardSettingsCard.jsx'
import SpotlightPickCard from '@/components/SpotlightPickCard.jsx'
import ChallengeCard from '@/components/ChallengeCard.jsx'
import { generateInvoicePDF, poLabel } from '@/lib/export.js'
import { PayByCardButton, CardPaymentReturn, CardPaymentNote } from '@/components/PayByCard.jsx'
import PdfPreview from '@/components/PdfPreview.jsx'
import SubmittedDocument from '@/components/SubmittedDocument.jsx'
import { submitDocumentToSchool } from '@/lib/schoolDocument.js'
import PaymentDetails from '@/components/PaymentDetails.jsx'
import HowPaymentWorks from '@/components/HowPaymentWorks.jsx'
import { schoolLock } from '@/lib/schoolLock.js'
import CouponCard from '@/components/CouponCard.jsx'
import PayAheadCard, { PayAheadLine } from '@/components/PayAheadCard.jsx'
import { PaidClaimLine, PayTogetherCard } from '@/components/InvoicePaidClaim.jsx'
import ReferralCard from '@/components/ReferralCard.jsx'
import { fmtDate, todayLocal } from '@/utils/date.js'
import StudentAppCodesCard from '@/components/StudentAppCodesCard.jsx'
import InviteClassCard from '@/components/InviteClassCard.jsx'
import RosterSyncCard from '@/components/RosterSyncCard.jsx'
import HoursReviewPanel from '@/components/HoursReviewPanel.jsx'
import ApprovalHistoryPanel from '@/components/ApprovalHistoryPanel.jsx'
import GroupHoursCard from '@/components/GroupHoursCard.jsx'
import ImportHoursCard from '@/components/ImportHoursCard.jsx'
import RejectReportDialog from '@/components/RejectReportDialog.jsx'
import { tr } from '@/lib/i18n.js'
import CaseloadEditor from '@/components/CaseloadEditor.jsx'
import { caseloadSummary } from '@/lib/caseload.js'
import CaseloadPrompt from '@/components/CaseloadPrompt.jsx'

import EmbedWidgetCard from '@/components/EmbedWidgetCard.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import ReactivatePin from '@/components/ReactivatePin.jsx'
import { StudentUsernameEditor } from '@/components/StudentUsername.jsx'
import StudentChatsCard from '@/components/StudentChatsCard.jsx'
import SchoolAssistantCard from '@/components/SchoolAssistantCard.jsx'
import { DOCUMENT_ACCEPT, documentType } from '@/lib/documentTypes.js'
import Skeleton from '@/components/Skeleton.jsx'
const DocumentPreview = lazy(() => import('@/components/DocumentPreview.jsx'))
const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Left to right, as the tab buttons are drawn.
const SCHOOL_TAB_ORDER = ['students', 'pdfs', 'volunteer', 'setup', 'chat']

const SCHOOL_TOUR_STEPS = [
  { selector: '[data-tour="tab-students"]', title: tr('Students'), description: tr('See everyone linked to your school, and invite students by email.') },
  { selector: '[data-tour="tab-reports"]', title: tr('Reports'), description: tr('Review the PDF proof documents students upload and approve or reject each one — and export every student\'s hours for a date range.') },
  { selector: '[data-tour="tab-chat"]', title: tr('Messages'), description: tr('Answer students who write to your school, or send a message to every student at once.') },
  { selector: '[data-tour="tab-students"]', title: tr('Clubs, assignments and hours to check'), description: tr('Under Students: put students in clubs and give assignments, check hours no one confirmed (or let rules approve them), and copy a widget that shows your events on your website.') },
  { selector: '[data-tour="nav-whats-new"], [data-tour="nav-more"]', title: tr("What's new"), description: tr('New features show up here, with a dot when there is something you haven\'t seen.') },
]

// School setup is only rendered for the primary school-admin role, not
// school_staff — so its tour step only applies there too.
// Each section's own page header (#952), like the organization dashboard's.
const SCHOOL_TAB_HEADERS = {
  pdfs: { title: tr('Reports'), subtitle: tr('Review student uploads') },
  students: { title: tr('Students'), subtitle: tr('Hours, progress and your student list') },
  volunteer: { title: tr('Volunteer tasks'), subtitle: tr('Post tasks for your students') },
  setup: { title: tr('School setup'), subtitle: tr('Staff, rules, sign-in and billing') },
  chat: { title: tr('Messages'), subtitle: tr('Messages from students, and announcements to all of them') },
}

const SCHOOL_ADMIN_ONLY_TOUR_STEP = { selector: '[data-tour="tab-staff"]', title: tr('School setup'), description: tr('Add school helpers and give a counselor just their own students, keep proof files in your own storage (S3, SharePoint or Google Drive), let students sign in with your school account, and see your invoices under Billing.') }

// How full a free club is, and how to upgrade (#506). The club's own adviser
// can type an upgrade code from us (#892); without one, Contact us.
function ClubPlanCard({ count, limit, canUpgrade, onUpgraded }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (count == null || !limit) return null
  const full = count >= limit
  const near = !full && count >= limit * 0.8

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const res = await fetch(`${apiUrl}/school/upgrade-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ code }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      onUpgraded?.(d)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold">{tr('Free club plan')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">
            {count} of {limit} students. {full ? tr('Your club is full, so new students can’t join.') : near ? tr('You’re close to the limit.') : tr('Every school feature is included.')}
          </p>
        </div>
        {canUpgrade ? (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={full || near ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}>{tr('Upgrade to a school plan')}</button>
        ) : (
          <Link to="/contact?topic=school" className={full || near ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}>{tr('Upgrade to a school plan')}</Link>
        )}
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-earth-100 dark:bg-earth-800 overflow-hidden">
        <div className={`progress-fill h-full rounded-full ${full ? 'bg-amber-500' : 'bg-brand-500'}`} style={{ width: `${Math.min(100, (count / limit) * 100)}%` }} />
      </div>
      {open && canUpgrade && (
        <form onSubmit={submit} className="mt-4 space-y-2">
          <label className="label" htmlFor="upgrade-code">{tr('Upgrade code from VolunTrack')}</label>
          <div className="flex flex-wrap gap-2">
            <input
              id="upgrade-code" className="input flex-1 min-w-[12rem] font-mono uppercase tracking-wider" autoComplete="off" spellCheck={false}
              maxLength={20} placeholder="XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" disabled={busy || code.replace(/[^a-z0-9]/gi, '').length < 6 || code.replace(/[^a-z0-9]/gi, '').length > 16} className="btn-primary btn-sm">{busy ? tr('Upgrading…') : tr('Upgrade')}</button>
          </div>
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <p className="text-xs text-earth-500 dark:text-earth-400">
            {tr('Don’t have a code?')}{' '}<Link to="/contact?topic=school" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('Contact us')}</Link>
          </p>
        </form>
      )}
    </Card>
  )
}

// The last week of a free trial (#894): when it ends and what happens then.
function TrialEndingNotice({ info }) {
  if (!info?.trialEndsAt) return null
  const ends = new Date(info.trialEndsAt)
  const msLeft = ends.getTime() - Date.now()
  if (msLeft <= 0 || msLeft > 7 * 24 * 60 * 60 * 1000) return null
  return (
    <div role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
      <p className="font-medium">{tr('Your free trial ends on {date}.', { date: fmtDate(String(info.trialEndsAt).slice(0, 10)) })}</p>
      <p className="text-earth-600 dark:text-earth-300 mt-0.5">
        {info.trialBackToClub
          ? tr('After that, your school goes back to the free club plan (up to 50 students).')
          : tr('After that, your school is locked until payment is made.')}
      </p>
    </div>
  )
}

export default function SchoolDashboard() {
  const { user, refreshUser } = useAuth()
  const nav = useNavigate()
  const isSchoolAdmin = user?.role === 'school' || user?.role === 'school_staff'
  // The tab and sub-tab live in the address (#579): /school/dashboard/setup/requirements.
  const { tab: tabParam, sub: subParam } = useParams()
  const location = useLocation()
  const tabsSettled = useRef(false)
  const [tab, setTab] = useState(() => schoolTabsFromPath(tabParam, subParam).tab)
  // The tab's content slides in from the side its button is on (#1396).
  const tabSlideRef = useSlideDirection(SCHOOL_TAB_ORDER, tab)
  const [pdfs, setPdfs] = useState([])
  const [students, setStudents] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [uploading, setUploading] = useState(false)
  // A document picked but not sent yet, shown first (#1233).
  const [pendingDoc, setPendingDoc] = useState(null) // { file, type }
  const [selectedPdf, setSelectedPdf] = useState(null)
  // The open document is in the address too (#1298): ?doc=<id>.
  const [docParam, setDocParam] = useQueryParam('doc')
  const [rejecting, setRejecting] = useState(null)
  const [addEmail, setAddEmail] = useState('')
  const [adding, setAdding] = useState(false)
  const [addErr, setAddErr] = useState('')
  const [subTab, setSubTab] = useState(() => schoolTabsFromPath(tabParam, subParam).subTab)
  // Reports and School setup each group what used to be their own top-level
  // tabs, so they carry their own sub-tab state rather than sharing subTab
  // (which the students list/add toggle already owns).
  const [reportTab, setReportTab] = useState(() => schoolTabsFromPath(tabParam, subParam).reportTab)
  const [setupTab, setSetupTab] = useState(() => schoolTabsFromPath(tabParam, subParam).setupTab)

  // A tab's own address (#1193), so it can be opened in a new browser tab.
  // Students reach this page without tab addresses, so theirs stay buttons.
  const tabHref = (o) => (isSchoolAdmin ? schoolPathFor({ tab, subTab, reportTab, setupTab, ...o }) : null)

  // Back/forward (or a link) changed the address: show that tab.
  useEffect(() => {
    const s = schoolTabsFromPath(tabParam, subParam)
    setTab(s.tab)
    setSubTab(s.subTab)
    setReportTab(s.reportTab)
    setSetupTab(s.setupTab)
  }, [tabParam, subParam])
  // A tab was picked: put it in the address, so a reload or a shared link lands
  // here. An address that only spelled the tab differently is tidied in place.
  // Students reach this page for their upload card and keep the plain address.
  useEffect(() => {
    if (!isSchoolAdmin) return
    // School setup is the main admin's; a co-admin following a link to it
    // gets Reports rather than an empty page.
    if (tab === 'setup' && user?.role !== 'school') { setTab('pdfs'); return }
    const path = schoolPathFor({ tab, subTab, reportTab, setupTab })
    // Tidying the address the page opened at replaces it; every tab picked
    // after that is its own history entry, so Back steps through them.
    if (path !== location.pathname) nav(path, { replace: !tabsSettled.current || location.pathname.toLowerCase() === path })
    tabsSettled.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, subTab, reportTab, setupTab, isSchoolAdmin])
  const [taskForm, setTaskForm] = useState({ title: '', description: '', location: '', date: '', time: '', slotsTotal: 1, phone: '', importantInfo: '' })
  const [taskBusy, setTaskBusy] = useState(false)
  const [messages, setMessages] = useState([])
  const [messageText, setMessageText] = useState('')
  const [sendingMsg, setSendingMsg] = useState(false)
  const [schoolInfo, setSchoolInfo] = useState(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const [adminNotifs, setAdminNotifs] = useState([])
  const [confirmRef, setConfirmRef] = useState('')
  // When they paid (#1320).
  const [confirmPaidOn, setConfirmPaidOn] = useState(() => todayLocal())
  const [confirmPaidTime, setConfirmPaidTime] = useState('')
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [staff, setStaff] = useState([])
  const [handoverStaffId, setHandoverStaffId] = useState(null)
  // The co-admin whose caseload is being edited (#972), and the draft.
  const [caseloadFor, setCaseloadFor] = useState(null)
  const [caseloadDraft, setCaseloadDraft] = useState({ ranges: [], grades: [] })
  const [caseloadError, setCaseloadError] = useState('')
  // Private adviser notes (#567): which student's are open, and how many each has.
  // In the address (#1298): ?notes=<student id>, so a reload keeps them open.
  const [notesParam, setNotesParam] = useQueryParam('notes')
  const notesFor = notesParam || null
  const setNotesFor = setNotesParam
  // A student's grade, set by the adviser (#581), from the school's own grades.
  const schoolRequirements = useMyRequirements()
  const schoolGradeOptions = schoolRequirements.policy?.goals?.grades?.length ? schoolRequirements.policy.goals.grades : SCHOOL_GRADES
  const setStudentGrade = async (id, grade) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/students/${encodeURIComponent(id)}/grade`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ grade: grade || null }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save the grade.')
      setStudents((list) => list.map((st) => (st.id === id ? { ...st, grade: data.grade } : st)))
    } catch (e) { setToastMsg(e.message); setToast(true) }
  }
  // Inactive accounts (#1170): hidden from the list until asked for; the
  // school can make one active again.
  const [inactiveParam, setInactiveParam] = useQueryParam('inactive')
  const showInactive = inactiveParam === '1'
  const setShowInactive = (fn) => setInactiveParam((typeof fn === 'function' ? fn(showInactive) : fn) ? '1' : '')
  const [reactivating, setReactivating] = useState(null) // student id with the PIN box open
  const [usernameFor, setUsernameFor] = useState(null) // student id with the username box open (#1619)
  const reactivated = (st) => {
    setStudents((list) => list.map((x) => (x.id === st.id ? { ...x, inactive: false } : x)))
    setReactivating(null)
    setToastMsg(tr('Account made active. They were emailed.')); setToast(true)
  }
  const inactiveCount = students.filter((st) => st.inactive).length
  const listedStudents = showInactive ? students : students.filter((st) => !st.inactive)
  const [noteCounts, setNoteCounts] = useState({})
  useEffect(() => {
    if (tab === 'students' && subTab === 'list') fetchNoteCounts().then(setNoteCounts)
  }, [tab, subTab])
  const [staffForm, setStaffForm] = useState({ name: '', email: '', password: '' })
  const [addingStaff, setAddingStaff] = useState(false)
  const [staffErr, setStaffErr] = useState('')
  const [invoices, setInvoices] = useState([])
  const [payTogether, setPayTogether] = useState(false) // #1312
  // Coming back to the tab re-reads the invoices, so one VolunTrack has marked
  // paid in the meantime shows Paid (#970).
  const reloadInvoices = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/invoices/mine`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      if (res.ok) { const d = await res.json(); setInvoices(d.invoices || []); setPayTogether(Boolean(d.payTogether)) }
    } catch { /* offline: keep what's shown */ }
  }, [])
  useEffect(() => {
    if (user?.role !== 'school') return undefined
    const onVisible = () => { if (document.visibilityState === 'visible') reloadInvoices() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [user?.role, reloadInvoices])
  const [accountCode, setAccountCode] = useState(null)
  // Invoice currently open in the preview overlay, or null.
  const [previewInvoice, setPreviewInvoice] = useState(null)
  // Students at another school asking to move here (#143 step 5). Nothing
  // moves until someone on this side accepts.
  const [transfers, setTransfers] = useState([])
  const [transferBusy, setTransferBusy] = useState('')

  useEffect(() => {
    if (!user) return
    loadData()
    // Reload when the account changes; loadData is a new function every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const loadMessages = async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) { const d = await res.json(); setMessages(d.messages || []) }
    } catch {}
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!messageText.trim()) return
    setSendingMsg(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: messageText.trim() }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setMessageText('')
      loadMessages()
    } catch (e) { setToastMsg(e.message); setToast(true) } finally { setSendingMsg(false) }
  }

  // Messages load whenever that tab opens, including from its address.
  useEffect(() => {
    if (tab === 'chat') loadMessages()
  }, [tab])

  const handleAddStaff = async (e) => {
    e.preventDefault()
    setStaffErr('')
    setAddingStaff(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(staffForm),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to add school helper')
      setToastMsg(tr('School helper added!'))
      setToast(true)
      setStaffForm({ name: '', email: '', password: '' })
      loadData()
    } catch (e) { setStaffErr(e.message) } finally { setAddingStaff(false) }
  }

  const handleRemoveStaff = async (id) => {
    if (!confirm(tr('Remove this school helper? They will lose access immediately.'))) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/staff/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed')
      setToastMsg(tr('School helper removed'))
      setToast(true)
      loadData()
    } catch { setToastMsg(tr('Failed to remove school helper')); setToast(true) }
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const headers = { Authorization: `Bearer ${token}` }

      const [pdfRes, taskRes, infoRes] = await Promise.all([
        fetch(`${apiUrl}/school/pdfs`, { headers }),
        fetch(`${apiUrl}/school/public-tasks`),
        fetch(`${apiUrl}/school/info?id=${user.schoolId}`, { headers }),
      ])
      if (infoRes.ok) { const d = await infoRes.json(); setSchoolInfo(d.school) }
      // Payment notices are for the school's admins; a linked student only
      // sees the upload card here.
      if (isSchoolAdmin) {
        const notifRes = await fetch(`${apiUrl}/school/admin/notifications?schoolId=${user.schoolId}`, { headers })
        if (notifRes.ok) { const d = await notifRes.json(); setAdminNotifs(d.notifications || []) }
      }
      if (pdfRes.ok) {
        const data = await pdfRes.json()
        setPdfs(data.pdfs || [])
      }
      if (taskRes.ok) {
        const data = await taskRes.json()
        setTasks(data.tasks || [])
      }

      if (isSchoolAdmin) {
        const stuRes = await fetch(`${apiUrl}/school/students`, { headers })
        if (stuRes.ok) {
          const data = await stuRes.json()
          setStudents(data.students || [])
        }
        const staffRes = await fetch(`${apiUrl}/school/staff`, { headers })
        if (staffRes.ok) {
          const data = await staffRes.json()
          setStaff(data.staff || [])
        }
        const invoiceRes = await fetch(`${apiUrl}/invoices/mine`, { headers })
        if (invoiceRes.ok) {
          const data = await invoiceRes.json()
          setInvoices(data.invoices || [])
          setPayTogether(Boolean(data.payTogether))
          setAccountCode(data.accountCode || null)
        }
        const transferRes = await fetch(`${apiUrl}/school/transfers`, { headers })
        if (transferRes.ok) {
          const data = await transferRes.json()
          setTransfers(data.transfers || [])
        }
      }
    } catch (e) {
      console.error('Load failed:', e)
    } finally {
      setLoading(false)
    }
  }

  const copyCode = async () => {
    if (!schoolInfo?.pin) return
    try {
      await navigator.clipboard.writeText(schoolInfo.pin)
      setCodeCopied(true)
      setTimeout(() => setCodeCopied(false), 2000)
    } catch { /* clipboard blocked — the code is selectable on screen */ }
  }

  const handleSubmitConfirmation = async (e) => {
    e.preventDefault()
    if (!confirmRef.trim() || !confirmPaidOn || !confirmPaidTime) return
    setConfirmBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/submit-payment-confirmation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reference: confirmRef.trim(), paidOn: confirmPaidOn, paidTime: confirmPaidTime }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed to submit') }
      setToastMsg(tr('Confirmation submitted — please allow 3–5 business days for verification. We\'ll email you once approved.'))
      setToast(true)
      setConfirmRef('')
      await refreshUser()
      loadData()
    } catch (e) {
      setToastMsg(e.message)
      setToast(true)
    } finally {
      setConfirmBusy(false)
    }
  }

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setToastMsg(tr('File too large. Max 10MB.'))
      setToast(true)
      return
    }
    const type = documentType(file.type, file.name)
    if (!type) {
      setToastMsg(tr('That kind of file can’t be attached. Use a picture, PDF, spreadsheet (Numbers, Excel or CSV), Word or text file.'))
      setToast(true)
      return
    }
    setPendingDoc({ file, type })
  }

  const sendPendingDoc = async () => {
    if (!pendingDoc) return
    setUploading(true)
    try {
      // Uploads to the school's own storage where one is configured, so the
      // document never passes through us (#143 step 6).
      await submitDocumentToSchool(pendingDoc.file, { fileType: pendingDoc.type })
      setPendingDoc(null)
      setToastMsg(tr('Document sent to your school.'))
      setToast(true)
      loadData()
    } catch (e) {
      setToastMsg(e.message)
      setToast(true)
    } finally {
      setUploading(false)
    }
  }

  // Accepting moves the student's account to this school; declining leaves
  // them exactly where they are. Either way the request is spent, so the list
  // is reloaded rather than patched locally.
  const decideTransfer = async (id, decision) => {
    setTransferBusy(id)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/transfers/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ decision }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not record the decision.')
      setToastMsg(decision === 'accept' ? 'Student transferred in.' : 'Transfer declined.')
      setToast(true)
      loadData()
    } catch (e) {
      setToastMsg(e.message)
      setToast(true)
    } finally {
      setTransferBusy('')
    }
  }

  // Approving is one tap; rejecting opens RejectReportDialog for the reason
  // the student will see (#583), and that dialog shows any error itself.
  const sendReview = async (id, status, notes) => {
    const token = localStorage.getItem('voluntrack:auth_token')
    const res = await fetch(`${apiUrl}/school/pdf/${id}/review`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status, notes }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Failed to update')
    setToastMsg(status === 'approved' ? 'Approved. The student has been told.' : 'Sent back. The student can see why.')
    setToast(true)
    if (selectedPdf?.id === id) setSelectedPdf((p) => (p ? { ...p, status, notes } : p))
    loadData()
  }
  const reviewPdf = async (id, status) => {
    if (status === 'rejected') {
      setRejecting(pdfs.find((p) => p.id === id) || selectedPdf || { id })
      return
    }
    try {
      await sendReview(id, status)
    } catch (e) {
      setToastMsg(e.message)
      setToast(true)
    }
  }

  const viewPdf = async (id) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/pdf/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed to load')
      const data = await res.json()
      // A document in the school's own storage comes back as a short-lived
      // URL instead of base64; older rows still carry fileData (#143 step 6).
      setSelectedPdf(data.pdf)
      setDocParam(id)
    } catch (e) {
      setDocParam('')
      setToastMsg(e.message)
      setToast(true)
    }
  }

  // Open the document named in the address once, after a reload or a shared link.
  const docOpened = useRef(false)
  useEffect(() => {
    if (docOpened.current || !docParam) return
    docOpened.current = true
    viewPdf(docParam)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, [docParam])

  const statusIcon = (status) => {
    if (status === 'approved') return <CheckCircle className="w-4 h-4 text-emerald-400" />
    if (status === 'rejected') return <XCircle className="w-4 h-4 text-red-400" />
    return <Clock className="w-4 h-4 text-amber-400" />
  }

  if (selectedPdf) {
    return (
      <AppLayout title={tr('Document preview')} subtitle={selectedPdf.filename}>
        <div className="max-w-4xl mx-auto">
          <Card className="mb-4">
            <button onClick={() => { setSelectedPdf(null); setDocParam('') }} className="btn-ghost mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" />{' '}{tr('Back')}
            </button>
            <div className="flex items-center gap-2 mb-4">
              {statusIcon(selectedPdf.status)}
              <span className="text-sm font-medium capitalize">{selectedPdf.status}</span>
            </div>
            <div className="bg-white rounded-xl overflow-hidden" style={{ height: '80vh' }}>
              {/* Documents in the school's own storage arrive as a short-lived
                  URL; rows still held by us arrive as base64 (#143 step 6). */}
              <SubmittedDocument doc={selectedPdf} />
            </div>
            {isSchoolAdmin && selectedPdf.status === 'pending' && (
              <div className="flex gap-2 mt-4">
                <button onClick={() => reviewPdf(selectedPdf.id, 'approved')} className="btn-primary flex-1">
                  <CheckCircle className="w-4 h-4 mr-2" />{' '}{tr('Approve')}
                </button>
                <button onClick={() => reviewPdf(selectedPdf.id, 'rejected')} className="btn-danger flex-1">
                  <XCircle className="w-4 h-4 mr-2" />{' '}{tr('Reject')}
                </button>
              </div>
            )}
            {selectedPdf.status !== 'pending' && selectedPdf.notes && (
              <p className="text-sm text-earth-500 dark:text-earth-400 mt-4"><span className="font-medium">{tr('Note to the student:')}</span> {selectedPdf.notes}</p>
            )}
          </Card>
        </div>
      {rejecting && (
        <RejectReportDialog
          report={rejecting}
          onClose={() => setRejecting(null)}
          onReject={async (reason) => { await sendReview(rejecting.id, 'rejected', reason); setRejecting(null) }}
        />
      )}
      </AppLayout>
    )
  }

  // Source of truth is the authenticated user's schoolPaymentStatus (set at
  // login/me and refreshed via loadData below) — NOT the /school/info fetch.
  // That fetch can fail (network error, rate limit) and must never fail the
  // gate open; schoolInfo is only used below for supplementary display.
  const billingTab = tab === 'setup' && setupTab === 'billing' && user?.role === 'school'
  // A free club (#506) is never locked on its own, whatever its payment status.
  const isClub = user?.schoolPlan === 'club'
  const paymentStatus = isClub ? 'paid' : user?.schoolPaymentStatus
  const lock = schoolLock(user)
  // A school in an organization is paid for by it (#962): until the
  // organization pays, the school waits, and there's nothing for it to pay.
  if (isSchoolAdmin && lock === 'organization') {
    return (
      <AppLayout title={tr('Waiting for your organization')} subtitle={tr('Your school unlocks when your organization pays')}>
        <div className="max-w-lg mx-auto space-y-4">
          <AnnouncementBanner />
          <Card>
            <h3 className="font-semibold mb-2">{tr('{org} hasn’t paid yet', { org: user?.schoolOrgName || tr('Your organization') })}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400">
              {tr('Your school is part of {org}, which pays for its schools. Until its payment is verified, student uploads and school management are paused. Nothing is lost, and everything unlocks by itself as soon as it pays.', { org: user?.schoolOrgName || tr('your organization') })}
            </p>
            {user?.schoolOrgLockReason === 'cancelled' && (
              <p className="text-sm text-red-500 mt-2" data-testid="lock-reason">{tr('{org} cancelled its plan, so its schools are paused.', { org: user?.schoolOrgName || tr('Your organization') })}</p>
            )}
            {user?.schoolOrgLockReason === 'pay_ahead_missed' && (
              <p className="text-sm text-red-500 mt-2" data-testid="lock-reason">{tr('{org} didn’t pay its pay-ahead invoices in time, so its schools are paused until it pays.', { org: user?.schoolOrgName || tr('Your organization') })}</p>
            )}
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">{tr('If you think this is a mistake, contact the person who runs {org}.', { org: user?.schoolOrgName || tr('your organization') })}</p>
          </Card>
        </div>
      </AppLayout>
    )
  }
  if (isSchoolAdmin && lock === 'school') {
    return (
      <AppLayout title={tr('Payment Required')} subtitle={tr('Your school\'s account is locked until payment is verified')}>
        <div className="max-w-lg mx-auto space-y-4">
          <AnnouncementBanner />
          {adminNotifs.length > 0 && (
            <div className="space-y-2">
              {adminNotifs.map((n) => (
                <div key={n.id} className="text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <p>{n.message}</p>
                  <p className="text-xs text-earth-500 mt-1">{new Date(n.created_at).toLocaleDateString()}</p>
                </div>
              ))}
            </div>
          )}
          <Card>
            <h3 className="font-semibold mb-2">
              {paymentStatus === 'pending' ? tr('Confirmation submitted') : paymentStatus === 'rejected' ? tr('Confirmation rejected') : tr('Payment required')}
            </h3>
            {paymentStatus === 'pending' && (
              <p className="text-sm text-earth-500 mb-3">{tr('We received your bank confirmation number. Please allow 3–5 business days for our team to verify it — you\'ll get an approval email once it\'s confirmed, and student uploads and management will unlock automatically.')}</p>
            )}
            {paymentStatus === 'rejected' && (
              <p className="text-sm text-red-500 mb-3">{schoolInfo?.paymentNotes || tr('Your confirmation could not be verified.')}{' '}{tr('Please double-check the number and resubmit.')}</p>
            )}
            {paymentStatus === 'unpaid' && user?.schoolLockReason === 'cancelled' && (
              <p className="text-sm text-red-500 mb-3" data-testid="lock-reason">{tr('You cancelled your plan, so your account is locked. If you were owed a refund, it’s on its way. To start again, contact us.')}</p>
            )}
            {paymentStatus === 'unpaid' && user?.schoolLockReason === 'pay_ahead_missed' && (
              <p className="text-sm text-red-500 mb-3" data-testid="lock-reason">
                {tr('Your pay-ahead invoices {invoices} were cancelled because we didn’t get a bank confirmation number within 14 days, so your account is paused until it’s paid. Nothing is lost.', { invoices: user?.schoolLockInvoices || '' })}{' '}{tr('If you already paid, contact us.')}
              </p>
            )}
            {paymentStatus === 'unpaid' && (
              <p className="text-sm text-earth-500 mb-3">{tr('Please complete payment using the details below, then enter the bank confirmation number.')}</p>
            )}
            <PaymentDetails accountCode={accountCode} className="mb-3 text-left" />
            {paymentStatus !== 'pending' && user?.role === 'school' && (
              <form onSubmit={handleSubmitConfirmation} className="space-y-3">
                <label htmlFor="confirmRef" className="text-sm text-earth-500">{tr('Please enter your bank confirmation / reference number')}</label>
                <input
                  id="confirmRef"
                  type="text"
                  placeholder={tr('e.g. WIRE-12345 or check #4821')}
                  value={confirmRef}
                  onChange={(e) => setConfirmRef(e.target.value)}
                  className="input"
                />
                <div className="flex flex-wrap gap-2">
                  <label className="flex-1 min-w-[9rem] text-sm text-earth-500">
                    {tr('Day you paid')}
                    <input type="date" className="input mt-1" value={confirmPaidOn} max={todayLocal()} onChange={(e) => setConfirmPaidOn(e.target.value)} required />
                  </label>
                  <label className="flex-1 min-w-[7rem] text-sm text-earth-500">
                    {tr('Time you paid')}
                    <input type="time" className="input mt-1" value={confirmPaidTime} onChange={(e) => setConfirmPaidTime(e.target.value)} required />
                  </label>
                </div>
                <button type="submit" className="btn-primary w-full" disabled={confirmBusy || !confirmRef.trim() || !confirmPaidOn || !confirmPaidTime}>
                  {confirmBusy ? tr('Submitting…') : tr('Submit confirmation')}
                </button>
              </form>
            )}
            {paymentStatus !== 'pending' && user?.role === 'school_staff' && (
              <p className="text-sm text-earth-500">{tr('Only the school\'s primary admin account can submit a payment confirmation.')}</p>
            )}
          </Card>
        </div>
        <Toast show={toast} message={toastMsg} onClose={() => setToast(false)} />
      </AppLayout>
    )
  }

  return (
    <AppLayout
      title={isSchoolAdmin ? (SCHOOL_TAB_HEADERS[tab] || SCHOOL_TAB_HEADERS.pdfs).title : tr('My Documents')}
      subtitle={
        <span className="flex items-center gap-2">
          {isSchoolAdmin ? (SCHOOL_TAB_HEADERS[tab] || SCHOOL_TAB_HEADERS.pdfs).subtitle : tr('Upload verification documents')}
          {schoolInfo?.plan === 'club' ? (
            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/15 text-brand-700 dark:text-brand-300">{tr('Free club')}</span>
          ) : schoolInfo?.paymentStatus && (
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
              schoolInfo.paymentStatus === 'paid'
                ? 'bg-emerald-500/20 text-emerald-600'
                : 'bg-amber-500/20 text-amber-600'
            }`}>
              {schoolInfo.paymentStatus === 'paid' ? (schoolInfo.trialEndsAt ? tr('Free trial until {date}', { date: fmtDate(String(schoolInfo.trialEndsAt).slice(0, 10)) }) : tr('Paid')) : tr('Unpaid')}
            </span>
          )}
        </span>
      }
      action={
        // Students reach this page too and have no section menu.
        <div className={`native-tab-row relative flex flex-wrap gap-2 ${isSchoolAdmin ? 'md:hidden' : ''}`}>
          <SlidingHighlight selector=":scope > .is-active" watch={`${tab}|${subTab}|${reportTab}|${setupTab}`} className="rounded-xl bg-brand-600 shadow-soft" />
          {isSchoolAdmin && (
            <TabLink data-tour="tab-students" to={tabHref({ tab: 'students', subTab: 'list' })} onSelect={() => { setTab('students'); setSubTab('list') }} className={`btn-sm relative z-[1] ${tab === 'students' ? 'is-active text-white' : 'btn-ghost'}`}>{tr('Students')}</TabLink>
          )}
          <TabLink data-tour="tab-reports" to={tabHref({ tab: 'pdfs' })} onSelect={() => { setTab('pdfs') }} className={`btn-sm relative z-[1] ${tab === 'pdfs' ? 'is-active text-white' : 'btn-ghost'}`}>{tr('Reports')}</TabLink>
          <TabLink to={tabHref({ tab: 'volunteer' })} onSelect={() => { setTab('volunteer') }} className={`btn-sm relative z-[1] ${tab === 'volunteer' ? 'is-active text-white' : 'btn-ghost'}`}>
            <Users className="w-3.5 h-3.5 mr-1" />{' '}{tr('Volunteer')}
          </TabLink>
          {user?.role === 'school' && (
            <TabLink data-tour="tab-staff" to={tabHref({ tab: 'setup' })} onSelect={() => { setTab('setup') }} className={`btn-sm relative z-[1] ${tab === 'setup' ? 'is-active text-white' : 'btn-ghost'}`}>
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />{' '}{tr('School setup')}
            </TabLink>
          )}
          {/* Messages (student chats + announcements) are a quick action, not a section of the dashboard —
              an icon keeps the tab row down to the four places you actually work. */}
          {isSchoolAdmin && (
            <TabLink
              data-tour="tab-chat" to={tabHref({ tab: 'chat' })} onSelect={() => { setTab('chat') }}
              className={`btn-sm relative z-[1] ${tab === 'chat' ? 'is-active text-white' : 'btn-ghost'}`}
              title={tr('Messages')}
              aria-label={tr('Messages')}
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </TabLink>
          )}
        </div>
      }
    >
      {isSchoolAdmin && (
        <SpotlightTour
          storageKey="voluntrack:tour-seen:school"
          steps={user?.role === 'school' ? [...SCHOOL_TOUR_STEPS.slice(0, -1), SCHOOL_ADMIN_ONLY_TOUR_STEP, SCHOOL_TOUR_STEPS[SCHOOL_TOUR_STEPS.length - 1]] : SCHOOL_TOUR_STEPS}
        />
      )}
      <div ref={tabSlideRef} className="max-w-4xl mx-auto space-y-4">
        {isSchoolAdmin && <AnnouncementBanner />}
        {isSchoolAdmin && user?.schoolLimited && <PendingLimitedNotice />}
        {isSchoolAdmin && <TrialEndingNotice info={schoolInfo} />}
        {/* Asked once after a co-admin joins (#972). */}
        {user?.role === 'school_staff' && user?.caseloadAsked === false && (
          <CaseloadPrompt gradeOptions={schoolInfo?.grades} onDone={() => { refreshUser?.(); loadData() }} />
        )}
        {/* Billing used to render on every tab, which buried whichever tab you
            were actually on. It lives under School setup -> Billing now. */}
        {/* Each sub-tab bar sits at the top of the tab it belongs to. */}
        {tab === 'pdfs' && isSchoolAdmin && (
          <div className="native-tab-row relative flex flex-wrap gap-2 mb-4">
            <SlidingHighlight selector=":scope > .is-active" watch={`${tab}|${subTab}|${reportTab}|${setupTab}`} className="rounded-xl bg-brand-600 shadow-soft" />
            <TabLink to={tabHref({ tab: 'pdfs', reportTab: 'documents' })} onSelect={() => { setReportTab('documents') }} className={`btn-sm relative z-[1] ${reportTab === 'documents' ? 'is-active text-white' : 'btn-ghost'}`}>
              <FileText className="w-3.5 h-3.5 mr-1" />{' '}{tr('Documents')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'pdfs', reportTab: 'hours' })} onSelect={() => { setReportTab('hours') }} className={`btn-sm relative z-[1] ${reportTab === 'hours' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Download className="w-3.5 h-3.5 mr-1" />{' '}{tr('Hours')}
            </TabLink>
          </div>
        )}

        {tab === 'setup' && user?.role === 'school' && (
          <div className="native-tab-row relative flex flex-wrap gap-2 mb-4">
            <SlidingHighlight selector=":scope > .is-active" watch={`${tab}|${subTab}|${reportTab}|${setupTab}`} className="rounded-xl bg-brand-600 shadow-soft" />
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'staff' })} onSelect={() => { setSetupTab('staff') }} className={`btn-sm relative z-[1] ${setupTab === 'staff' ? 'is-active text-white' : 'btn-ghost'}`}>
              <ShieldCheck className="w-3.5 h-3.5 mr-1" />{' '}{tr('School helpers')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'requirements' })} onSelect={() => { setSetupTab('requirements') }} className={`btn-sm relative z-[1] ${setupTab === 'requirements' ? 'is-active text-white' : 'btn-ghost'}`}>
              <ClipboardList className="w-3.5 h-3.5 mr-1" />{' '}{tr('Requirements')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'sso' })} onSelect={() => { setSetupTab('sso') }} className={`btn-sm relative z-[1] ${setupTab === 'sso' ? 'is-active text-white' : 'btn-ghost'}`}>
              <KeyRound className="w-3.5 h-3.5 mr-1" />{' '}{tr('Sign-in')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'domain' })} onSelect={() => { setSetupTab('domain') }} className={`btn-sm relative z-[1] ${setupTab === 'domain' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Globe className="w-3.5 h-3.5 mr-1" />{' '}{tr('Domain')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'storage' })} onSelect={() => { setSetupTab('storage') }} className={`btn-sm relative z-[1] ${setupTab === 'storage' ? 'is-active text-white' : 'btn-ghost'}`}>
              <HardDrive className="w-3.5 h-3.5 mr-1" />{' '}{tr('Storage')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'branding' })} onSelect={() => { setSetupTab('branding') }} className={`btn-sm relative z-[1] ${setupTab === 'branding' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Palette className="w-3.5 h-3.5 mr-1" />{' '}{tr('Branding')}
            </TabLink>
            <TabLink to={tabHref({ tab: 'setup', setupTab: 'billing' })} onSelect={() => { setSetupTab('billing') }} className={`btn-sm relative z-[1] ${setupTab === 'billing' ? 'is-active text-white' : 'btn-ghost'}`}>
              <Receipt className="w-3.5 h-3.5 mr-1" />{' '}{tr('Billing')}
            </TabLink>
          </div>
        )}

        {billingTab && adminNotifs.length > 0 && (
          <Card>
            <h3 className="font-semibold text-sm flex items-center gap-2 mb-3"><Bell className="w-4 h-4 text-brand-600" />{' '}{tr('Payment notices')}</h3>
            <div className="space-y-2">
              {adminNotifs.map((n) => (
                <div key={n.id} className="text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <p>{n.message}</p>
                  <p className="text-xs text-earth-500 mt-1">{new Date(n.created_at).toLocaleDateString()}</p>
                </div>
              ))}
            </div>
          </Card>
        )}
        {billingTab && schoolInfo?.paymentDueDate && (() => {
          const daysLeft = Math.ceil((new Date(schoolInfo.paymentDueDate) - new Date()) / (1000 * 60 * 60 * 24))
          if (daysLeft <= 10 && daysLeft >= 0) {
            return (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-sm">
                <Calendar className="w-4 h-4 inline mr-1" />
                {tr('Payment due in')}{' '}<strong>{daysLeft} day{daysLeft === 1 ? '' : 's'}</strong>
              </div>
            )
          }
          return null
        })()}
        {billingTab && <ReferralCard />}
        {billingTab && <CouponCard onRedeemed={() => { refreshUser?.(); loadData() }} />}
        {billingTab && user?.role === 'school' && <PayAheadCard onCreated={reloadInvoices} />}
        {billingTab && user?.role === 'school' && <RenewalCard className="mt-4" />}
        {/* How paying works (#1800): bank transfer, "I've paid this", we mark it Paid; card only when on. Not for a free club with nothing to pay. */}
        {billingTab && (!isClub || invoices.length > 0) && (
          <Card>
            <HowPaymentWorks canPay={user?.role === 'school'} />
          </Card>
        )}
        {/* How to pay only when something is owed (#952): a free club never pays. */}
        {billingTab && accountCode && (
          invoices.some((inv) => inv.status !== 'paid' && inv.status !== 'void')
          || adminNotifs.length > 0
          || (!isClub && paymentStatus !== 'paid')
        ) && (
          <Card>
            <PaymentDetails accountCode={accountCode} />
          </Card>
        )}
        {billingTab && <PayTogetherCard invoices={invoices} allowed={payTogether} canClaim={user?.role === 'school'} onChanged={reloadInvoices} />}
        {billingTab && invoices.length > 0 && (
          <Card>
            <h3 className="font-semibold text-sm flex items-center gap-2 mb-3"><Receipt className="w-4 h-4 text-brand-600" />{' '}{tr('Invoices')}</h3>
            <CardPaymentReturn onPaid={reloadInvoices} />
            <div className="space-y-2">
              {invoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 text-sm p-3 rounded-xl bg-earth-500/5">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {inv.invoice_number}{' '}
                      {inv.discount_label && Number(inv.subtotal) > Number(inv.amount) && (
                        <span className="text-earth-400 font-normal line-through mr-1">${Number(inv.subtotal).toFixed(2)}</span>
                      )}
                      <span className="text-earth-500 font-normal">${Number(inv.amount).toFixed(2)}</span>
                    </p>
                    {inv.discount_label && (
                      <p className="text-xs text-brand-600 dark:text-brand-400 mt-0.5">{inv.discount_label}</p>
                    )}
                    <PayAheadLine invoice={inv} canCancel={user?.role === 'school'} onChanged={reloadInvoices} />
                    <PaidClaimLine invoice={inv} canClaim={user?.role === 'school'} onChanged={reloadInvoices} />
                    <p className="text-xs text-earth-500 mt-0.5">
                      {inv.due_date ? tr('Due {date}', { date: fmtDate(String(inv.due_date).slice(0, 10)) }) : new Date(inv.created_at).toLocaleDateString()}
                      {inv.po_number && ` · ${poLabel(inv.po_number)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      inv.status === 'paid'
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : inv.status === 'void'
                        ? 'bg-earth-500/20 text-earth-500'
                        : 'bg-amber-500/20 text-amber-600'
                    }`}>
                      {inv.status === 'paid' ? (inv.paid_via === 'card' ? tr('Paid by card') : tr('Paid')) : inv.status === 'void' ? tr('Void') : tr('Not paid yet')}
                    </span>
                    <PayByCardButton invoice={inv} canPay={user?.role === 'school'} />
                    <button
                      onClick={() => setPreviewInvoice(inv)}
                      className="p-1.5 text-earth-400 hover:text-earth-300"
                      title={tr('Preview invoice')}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => generateInvoicePDF({
                        invoiceNumber: inv.invoice_number,
                        poNumber: inv.po_number,
                        entityName: schoolInfo?.name,
                        accountCode,
                        amount: inv.amount,
                        subtotal: inv.subtotal,
                        discountLabel: inv.discount_label,
                        billingPeriod: inv.billing_period,
                        description: inv.description,
                        dueDate: inv.due_date,
                        createdAt: inv.created_at,
                        charges: inv.charges || null,
                        status: inv.status,
                        paidAt: inv.paid_at || null,
                      })}
                      className="p-1.5 text-earth-400 hover:text-earth-300"
                      title={tr('Download PDF')}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <CardPaymentNote invoices={invoices} />
          </Card>
        )}
        {tab === 'chat' && isSchoolAdmin && (
          <div className="space-y-4">
            <StudentChatsCard />
            <SchoolAssistantCard />
            <Card>
              <h3 className="font-semibold mb-3 flex items-center gap-2"><MessageSquare className="w-4 h-4 text-brand-600" />{' '}{tr('Send announcement')}</h3>
              <form onSubmit={handleSendMessage} className="space-y-3">
                <textarea
                  className="input" rows={3} placeholder={tr('Write a message to all students…')}
                  value={messageText} onChange={(e) => setMessageText(e.target.value)} maxLength={2000} required
                />
                <button type="submit" className="btn-primary" disabled={sendingMsg || !messageText.trim()}>
                  {sendingMsg ? tr('Sending…') : tr('Send to all students')}
                </button>
              </form>
            </Card>
            <div className="space-y-3">
              <h3 className="font-semibold text-sm text-earth-400 uppercase tracking-wider">{tr('Previously sent')}</h3>
              {messages.length === 0 ? (
                <Card><p className="text-center text-earth-500 py-6 text-sm">{tr('No messages sent yet.')}</p></Card>
              ) : messages.map((m) => (
                <Card key={m.id} padded={false} className="p-4">
                  <p className="text-sm">{m.message}</p>
                  <p className="text-xs text-earth-500 mt-2">
                    {m.sender_name} · {new Date(m.created_at).toLocaleString()}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        )}

        {user?.role === 'student' && (
          <Card>
            <h3 className="font-semibold mb-3 flex items-center gap-2"><Upload className="w-4 h-4 text-brand-600" />{' '}{tr('Upload verification document')}</h3>
            {paymentStatus && paymentStatus !== 'paid' ? (
              <p className="text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400">
                {tr('Your school hasn\'t completed payment yet — submissions are paused until payment is verified.')}
              </p>
            ) : (
              <>
                <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">{tr('Upload volunteer hour verification documents for your school to review.')}</p>
                {!pendingDoc ? (
                  <label className="btn-primary inline-flex items-center cursor-pointer">
                    <Upload className="w-4 h-4 mr-2" />{' '}{tr('Choose a file')}
                    <input type="file" accept={DOCUMENT_ACCEPT} className="hidden" onChange={handleFileUpload} disabled={uploading} />
                  </label>
                ) : (
                  <div className="space-y-3" data-testid="pending-document">
                    <p className="text-sm font-medium truncate">{pendingDoc.file.name}</p>
                    <Suspense fallback={null}>
                      <DocumentPreview blob={pendingDoc.file} type={pendingDoc.type} name={pendingDoc.file.name} />
                    </Suspense>
                    <div className="flex gap-2">
                      <button type="button" className="btn-primary" onClick={sendPendingDoc} disabled={uploading}>
                        {uploading ? tr('Uploading…') : tr('Send to my school')}
                      </button>
                      <button type="button" className="btn-ghost" onClick={() => setPendingDoc(null)} disabled={uploading}>{tr('Cancel')}</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        )}

        {tab === 'students' && isSchoolAdmin && (
          <>
            {/* Students at another school asking to move here. Accepting is
                what actually moves them; their hours and approvals come with
                the account rather than being re-entered (#143 step 5). */}
            {transfers.length > 0 && (
              <Card className="mb-4">
                <h3 className="font-semibold mb-1 flex items-center gap-2">
                  <Users className="w-4 h-4 text-brand-600" />{' '}{tr('Transfer requests ({n})', { n: transfers.length })}
                </h3>
                <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                  {tr('These students asked to move to your school. Their volunteer record moves with them.')}
                </p>
                <div className="divide-y divide-white/10">
                  {transfers.map((t) => (
                    <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{t.student_name}</div>
                        <div className="text-xs text-earth-500 dark:text-earth-400 truncate">
                          {t.student_email}{t.grade ? ` · ${tr('Grade {grade}', { grade: t.grade })}` : ''}
                          {t.from_school_name ? ` · currently at ${t.from_school_name}` : ''}
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => decideTransfer(t.id, 'accept')}
                          disabled={transferBusy === t.id}
                          className="btn-sm btn-primary"
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> {transferBusy === t.id ? tr('Working…') : tr('Accept')}
                        </button>
                        <button
                          onClick={() => decideTransfer(t.id, 'decline')}
                          disabled={transferBusy === t.id}
                          className="btn-sm btn-ghost"
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1" />{' '}{tr('Decline')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <div className="native-tab-row relative flex flex-wrap gap-2 mb-4">
              <SlidingHighlight selector=":scope > .is-active" watch={`${tab}|${subTab}|${reportTab}|${setupTab}`} className="rounded-xl bg-brand-600 shadow-soft" />
              <TabLink to={tabHref({ tab: 'students', subTab: 'list' })} onSelect={() => { setSubTab('list') }} className={`btn-sm relative z-[1] ${subTab === 'list' ? 'is-active text-white' : 'btn-ghost'}`}>
                <Search className="w-3.5 h-3.5 mr-1" />{' '}{tr('Student list ({n})', { n: students.length })}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'review' })} onSelect={() => { setSubTab('review') }} className={`btn-sm relative z-[1] ${subTab === 'review' ? 'is-active text-white' : 'btn-ghost'}`}>
                <CheckCircle className="w-3.5 h-3.5 mr-1" />{' '}{tr('Hours to check')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'history' })} onSelect={() => { setSubTab('history') }} className={`btn-sm relative z-[1] ${subTab === 'history' ? 'is-active text-white' : 'btn-ghost'}`}>
                <History className="w-3.5 h-3.5 mr-1" />{' '}{tr('Approval history')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'clubs' })} onSelect={() => { setSubTab('clubs') }} className={`btn-sm relative z-[1] ${subTab === 'clubs' ? 'is-active text-white' : 'btn-ghost'}`}>
                <Users className="w-3.5 h-3.5 mr-1" />{' '}{tr('Clubs')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'activities' })} onSelect={() => { setSubTab('activities') }} className={`btn-sm relative z-[1] ${subTab === 'activities' ? 'is-active text-white' : 'btn-ghost'}`}>
                <Trophy className="w-3.5 h-3.5 mr-1" />{' '}{tr('Activities')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'progress' })} onSelect={() => { setSubTab('progress') }} className={`btn-sm relative z-[1] ${subTab === 'progress' ? 'is-active text-white' : 'btn-ghost'}`}>
                <Clock className="w-3.5 h-3.5 mr-1" />{' '}{tr('Hours progress')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'graduation' })} onSelect={() => { setSubTab('graduation') }} className={`btn-sm relative z-[1] ${subTab === 'graduation' ? 'is-active text-white' : 'btn-ghost'}`}>
                <GraduationCap className="w-3.5 h-3.5 mr-1" />{' '}{tr('Graduation report')}
              </TabLink>
              <TabLink to={tabHref({ tab: 'students', subTab: 'add' })} onSelect={() => { setSubTab('add') }} className={`btn-sm relative z-[1] ${subTab === 'add' ? 'is-active text-white' : 'btn-ghost'}`}>
                <Upload className="w-3.5 h-3.5 mr-1" />{' '}{tr('Invite student')}
              </TabLink>
            </div>

            {subTab === 'review' && (
              <HoursReviewPanel onSetPlaces={user?.role === 'school' ? () => { setTab('setup'); setSetupTab('requirements') } : null} />
            )}

            {subTab === 'history' && <ApprovalHistoryPanel students={students} />}

            {subTab === 'clubs' && <ClubsPanel students={students} />}
            {subTab === 'clubs' && <ClubLeadersCard className="mt-4" />}

            {subTab === 'progress' && (
              <StudentProgressPanel onSetRequirement={user?.role === 'school' ? () => { setTab('setup'); setSetupTab('requirements') } : null} />
            )}

            {subTab === 'graduation' && (
              <>
                <GraduationReportPanel onSetRequirement={user?.role === 'school' ? () => { setTab('setup'); setSetupTab('requirements') } : null} />
                {/* After the report, so seniors are printed before they become Graduated (#481). */}
                {user?.role === 'school' && (
                  <GradeRolloverCard onChanged={loadData} onOpenGraduationReport={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
                )}
              </>
            )}

            {/* Sub-page content comes first; these cards used to sit above the
                sub-page buttons and pushed every page ~2,700px down (#952). */}
            {subTab === 'activities' && (
              <>
              <GroupHoursCard students={students} onDone={loadData} />
              <ImportHoursCard onDone={loadData} />

              <ChallengeCard manage />
              <SpotlightPickCard />
              <SchoolVsSchoolCard />

              <LeaderboardSettingsCard canEdit={user?.role === 'school'} />
              </>
            )}

            {subTab === 'add' && (
              <>
              {schoolInfo?.pin && (
                <Card className="mb-4">
                  <h3 className="font-semibold mb-1 flex items-center gap-2"><Hash className="w-4 h-4 text-brand-600" />{' '}{tr('School code')}</h3>
                  <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                    {tr('Students enter this in Settings → Join school to link themselves to you, or use the join link in the starter kit below.')}
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 overflow-x-auto rounded-lg bg-earth-100 dark:bg-earth-800 px-3 py-2 font-mono text-sm">{schoolInfo.pin}</code>
                    <button type="button" onClick={copyCode} className="btn-sm btn-ghost shrink-0" title={tr('Copy school code')}>
                      {codeCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  {user?.role === 'school' && (
                    <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">
                      {tr('To change it, go to')}{' '}<Link to="/settings" className="text-brand-400 hover:underline">{tr('Settings')}</Link>.
                    </p>
                  )}
                </Card>
              )}

              <FoundingClubCard number={schoolInfo?.foundingNumber} listed={schoolInfo?.foundingListed} canChange={user?.role === 'school'} />

              <PreviewStudentView who="students" />
              {schoolInfo?.plan === 'club' && <ClubPlanCard count={schoolInfo.studentCount} limit={schoolInfo.studentLimit} canUpgrade={user?.role === 'school'} onUpgraded={() => { refreshUser?.(); loadData() }} />}

              {schoolInfo?.pin && (
                <SchoolStarterKit
                  pin={schoolInfo.pin}
                  schoolName={schoolInfo.name}
                  onOpenSetup={user?.role === 'school' ? (t) => { setTab('setup'); setSetupTab(t) } : null}
                />
              )}

              <EmbedWidgetCard />
              </>
            )}

            {subTab === 'add' && <StudentAppCodesCard />}
            {subTab === 'add' && <RosterSyncCard onDone={loadData} />}
            {subTab === 'add' && <InviteClassCard onDone={loadData} />}

            {subTab === 'add' && (
              <Card>
                <h3 className="font-semibold mb-1">{tr('Invite a student by email')}</h3>
                <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">{tr('They get an email and accept in their Settings. You\'ll see them in your student list once they do. Students can also join with your school code.')}</p>
                <form onSubmit={async (e) => {
                  e.preventDefault()
                  setAddErr('')
                  setAdding(true)
                  try {
                    const token = localStorage.getItem('voluntrack:auth_token')
                    const res = await fetch(`${apiUrl}/school/add-student`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                      body: JSON.stringify({ email: addEmail }),
                    })
                    const data = await res.json()
                    if (!res.ok) throw new Error(data.error || 'Failed')
                    setToastMsg(tr('Invite sent. They\'ll appear once they accept.'))
                    setToast(true)
                    setAddEmail('')
                    loadData()
                  } catch (e) { setAddErr(e.message) } finally { setAdding(false) }
                }} className="space-y-3">
                  <div className="flex gap-2">
                    <input type="email" className="input flex-1" placeholder="student@school.edu" value={addEmail} onChange={(e) => setAddEmail(e.target.value)} required />
                    <button type="submit" className="btn-primary" disabled={adding}>{adding ? tr('Sending…') : tr('Invite')}</button>
                  </div>
                  {addErr && <p className="text-sm text-red-500">{addErr}</p>}
                </form>
              </Card>
            )}

            {subTab === 'list' && (
              <Card>
                <h3 className="font-semibold mb-3 flex items-center gap-2"><Search className="w-4 h-4 text-brand-600" />{' '}{tr('Students ({n})', { n: students.length - inactiveCount })}</h3>
                {inactiveCount > 0 && (
                  <div className="mb-3 text-sm">
                    <button type="button" className="btn-ghost btn-sm" onClick={() => setShowInactive((v) => !v)} aria-expanded={showInactive}>
                      {showInactive ? tr('Hide inactive students') : tr('Show inactive students ({n})', { n: inactiveCount })}
                    </button>
                    {showInactive && <p className="text-xs text-earth-500 mt-1">{tr('Inactive accounts: nobody signed in for 18 months. They can’t sign in until you make them active.')}</p>}
                  </div>
                )}
                {students.length === 0 ? (
                  <p className="text-sm text-earth-500">{tr('No students linked to your school yet.')}</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {listedStudents.map((s) => (
                      <div key={s.id} className="py-3">
                        <div className="flex flex-wrap justify-between items-center gap-2">
                          <div className="min-w-0 flex-1 basis-56 flex items-center gap-3">
                            <StudentAvatar student={s} />
                            <div className="min-w-0">
                              <p className="font-medium text-sm">{s.name}{s.inactive && <span className="ml-2 text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">{tr('Inactive')}</span>}</p>
                              <p className="text-xs text-earth-400 truncate">{s.email}{s.username && <span className="ml-2 font-mono text-earth-300">@{s.username}</span>}</p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {s.inactive && <button type="button" className="btn-primary btn-sm" onClick={() => setReactivating(reactivating === s.id ? null : s.id)} aria-expanded={reactivating === s.id}>{tr('Make active')}</button>}
                            <select
                              className="input py-1 text-xs w-auto"
                              value={gradeKey(s.grade) || ''}
                              onChange={(e) => setStudentGrade(s.id, e.target.value)}
                              aria-label={`Grade for ${s.name}`}
                            >
                              <option value="">{!s.grade ? tr('No grade') : schoolGradeOptions.includes(gradeKey(s.grade)) ? tr('No grade') : /^(graduated|moved on)$/i.test(s.grade) ? s.grade : `${gradeLabel(s.grade)} (fix)`}</option>
                              {schoolGradeOptions.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
                            </select>
                            <span className="text-xs text-earth-500 hidden sm:inline">{new Date(s.created_at).toLocaleDateString()}</span>
                            {!s.sso && <button type="button" className="btn-ghost btn-sm" onClick={() => setUsernameFor(usernameFor === s.id ? null : s.id)} aria-expanded={usernameFor === s.id}>{tr('Username')}</button>}
                            <button type="button" className="btn-ghost btn-sm" onClick={() => setNotesFor(String(notesFor) === String(s.id) ? null : s.id)} aria-expanded={String(notesFor) === String(s.id)}>
                              {tr('Notes')}{noteCounts[s.id] ? ` (${noteCounts[s.id]})` : ''}
                            </button>
                          </div>
                        </div>
                        {usernameFor === s.id && (
                          <StudentUsernameEditor student={s} onSaved={(name) => setStudents((list) => list.map((x) => (x.id === s.id ? { ...x, username: name } : x)))} />
                        )}
                        {s.inactive && reactivating === s.id && (
                          <ReactivatePin path={`/school/students/${encodeURIComponent(s.id)}/reactivate`} onDone={() => reactivated(s)} />
                        )}
                        {String(notesFor) === String(s.id) && (
                          <StudentNotes studentId={s.id} onCount={(n) => setNoteCounts((c) => ({ ...c, [s.id]: n }))} />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </>
        )}

        {tab === 'pdfs' && reportTab === 'hours' && isSchoolAdmin && (
          <Card>
            <h2 className="text-lg font-semibold mb-1">{tr('Hour reports')}</h2>
            <p className="text-sm text-slate-500 mb-4">
              {tr('Export every student\'s logged hours for a date range — for administrators, service-hour compliance, or grant reporting.')}
            </p>
            <HoursReportPanel title={tr('Volunteer hours report')} />
          </Card>
        )}
        {tab === 'pdfs' && reportTab === 'hours' && isSchoolAdmin && <ImpactReportCard scope="school" className="mt-4" />}
        {tab === 'pdfs' && reportTab === 'hours' && <div className="mt-4"><YearEndPacketCard kind="school" /></div>}
        {tab === 'pdfs' && reportTab === 'hours' && <div className="mt-4"><ImpactMapCard /></div>}

        {tab === 'setup' && setupTab === 'requirements' && user?.role === 'school' && (
          <RequirementsSettings scope="school" />
        )}

        {tab === 'setup' && setupTab === 'sso' && user?.role === 'school' && (
          <Card>
            <h2 className="text-lg font-semibold mb-1">{tr('Single sign-on')}</h2>
            <p className="text-sm text-slate-500 mb-4">
              {tr('Let students sign in with your school\'s Google or Microsoft account instead of a VolunTrack password.')}
            </p>
            <SsoSettings />
          </Card>
        )}

        {tab === 'setup' && setupTab === 'storage' && user?.role === 'school' && <OwnStorageCard />}

        {tab === 'setup' && setupTab === 'domain' && user?.role === 'school' && (
          <Card>
            <h2 className="text-lg font-semibold mb-1">{tr('Custom domain')}</h2>
            <p className="text-sm text-slate-500 mb-4">
              {tr('Serve VolunTrack to your students on your own web address instead of the shared one.')}
            </p>
            <TenantDomainSettings />
          </Card>
        )}

        {/* Branding only renders on a tenant hostname, so its tab sits
            directly after the Custom domain tab that makes one exist. */}
        {tab === 'setup' && setupTab === 'branding' && user?.role === 'school' && (
          <Card>
            <h2 className="text-lg font-semibold mb-1">{tr('Branding')}</h2>
            <p className="text-sm text-slate-500 mb-4">
              {tr('Put your school\'s logo and colour on the sign-in page students see at your own web address.')}
            </p>
            <TenantBrandingSettings />
          </Card>
        )}
        {tab === 'setup' && setupTab === 'branding' && user?.role === 'school' && (
          <div className="mt-4"><SchoolContactEmailCard /></div>
        )}

        {tab === 'setup' && setupTab === 'staff' && user?.role === 'school' && (
          <div className="space-y-4">
            <Card>
              <h3 className="font-semibold mb-1 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Add a school helper')}</h3>
              <p className="text-sm text-earth-500 mb-3">
                {tr('School helpers can review uploads, manage students, and send announcements — {n}/10 used.', { n: staff.length })}
              </p>
              {staff.length >= 10 ? (
                <p className="text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400">
                  {tr('You\'ve reached the limit of 10 school helpers. Remove one below to add another.')}
                </p>
              ) : (
                <form onSubmit={handleAddStaff} className="space-y-3">
                  <input type="text" className="input" placeholder={tr('Name')} value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} required />
                  <input type="email" className="input" placeholder={tr('Email')} value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} required />
                  <PasswordInput className="input" placeholder={tr('Temporary password (min 8 chars)')} value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} minLength={8} required />
                  <button type="submit" className="btn-primary" disabled={addingStaff}>{addingStaff ? tr('Adding…') : tr('Add school helper')}</button>
                  {staffErr && <p className="text-sm text-red-500">{staffErr}</p>}
                </form>
              )}
            </Card>

            <Card>
              <h3 className="font-semibold mb-3 flex items-center gap-2"><Users className="w-4 h-4 text-brand-600" />{' '}{tr('School helpers ({n})', { n: staff.length })}</h3>
              {staff.length === 0 ? (
                <p className="text-sm text-earth-500">{tr('No school helpers added yet.')}</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {staff.map((m) => (
                    <div key={m.id}>
                      <div className="py-3 flex justify-between items-center">
                        <div>
                          <p className="font-medium text-sm">{m.name}</p>
                          <p className="text-xs text-earth-400">{m.email}</p>
                          {caseloadSummary(m.scope_ranges, m.scope_grades) && (
                            <p className="text-xs text-brand-600 dark:text-brand-400">{caseloadSummary(m.scope_ranges, m.scope_grades)}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {user?.role === 'school' && (
                            <label className="text-xs flex items-center gap-1.5 mr-2 cursor-pointer" title={tr('They see only students in the clubs they advise: student list, hours to check, progress and reports.')}>
                              <input
                                type="checkbox"
                                checked={Boolean(m.club_scoped)}
                                onChange={async (e) => {
                                  const on = e.target.checked
                                  try {
                                    const res = await fetch(`${apiUrl}/school/staff/${m.id}/club-scope`, {
                                      method: 'PUT',
                                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
                                      body: JSON.stringify({ clubScoped: on }),
                                    })
                                    if (res.ok) setStaff((list) => list.map((x) => (x.id === m.id ? { ...x, club_scoped: on } : x)))
                                  } catch { /* stays as it was */ }
                                }}
                              />
                              {tr('Only their clubs')}
                            </label>
                          )}
                          {user?.role === 'school' && (
                            <button
                              onClick={() => {
                                if (caseloadFor === m.id) { setCaseloadFor(null); return }
                                setCaseloadFor(m.id)
                                setCaseloadError('')
                                const cap = (v) => (v ? v[0].toUpperCase() + v.slice(1) : '')
                                setCaseloadDraft({ ranges: m.scope_ranges?.length ? m.scope_ranges.map((r) => ({ from: cap(r.from), to: cap(r.to) })) : [{ from: '', to: '' }], grades: m.scope_grades || [] })
                              }}
                              className="btn-ghost btn-sm"
                            >
                              {tr('Their students')}
                            </button>
                          )}
                          <button onClick={() => setHandoverStaffId(handoverStaffId === m.id ? null : m.id)} className="btn-ghost btn-sm">
                            {tr('Make main admin')}
                          </button>
                          <button onClick={() => handleRemoveStaff(m.id)} className="text-red-400 hover:text-red-300 p-2" title={tr('Remove school helper')}>
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {caseloadFor === m.id && (
                        <div className="pb-4 space-y-3">
                          <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Limit {name} to the students they help, such as a counselor’s last names. Leave it empty and they see every student.', { name: m.name })}</p>
                          <CaseloadEditor value={caseloadDraft} onChange={setCaseloadDraft} gradeOptions={schoolInfo?.grades} idPrefix={`caseload-${m.id}`} />
                          {caseloadError && <p className="text-sm text-red-500">{tr(caseloadError)}</p>}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              onClick={async () => {
                                setCaseloadError('')
                                try {
                                  const res = await fetch(`${apiUrl}/school/staff/${m.id}/club-scope`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
                                    body: JSON.stringify({ ranges: caseloadDraft.ranges, grades: caseloadDraft.grades }),
                                  })
                                  const data = await res.json().catch(() => ({}))
                                  if (!res.ok) { setCaseloadError(data.error || tr('Could not save that.')); return }
                                  setStaff((list) => list.map((x) => (x.id === m.id ? { ...x, scope_ranges: data.ranges, scope_grades: data.grades } : x)))
                                  setCaseloadFor(null)
                                } catch { setCaseloadError(tr('Could not save that.')) }
                              }}
                            >
                              {tr('Save')}
                            </button>
                            <button type="button" className="btn-ghost btn-sm" onClick={() => setCaseloadFor(null)}>{tr('Cancel')}</button>
                          </div>
                        </div>
                      )}
                      {handoverStaffId === m.id && (
                        <div className="pb-3">
                          <HandoverForm path={HANDOVER_ENDPOINTS.school()} preset={m} onCancel={() => setHandoverStaffId(null)} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h3 className="font-semibold mb-1 flex items-center gap-2"><UserCog className="w-4 h-4 text-brand-600" />{' '}{tr('New principal?')}</h3>
              <p className="text-sm text-earth-500 mb-3">
                {tr('Hand this school’s main account to the person taking over. They get an email to accept and set their own password. You stay on as a school helper until they remove you, and you’ll be signed out when they accept.')}
              </p>
              <HandoverForm path={HANDOVER_ENDPOINTS.school()} />
            </Card>
          </div>
        )}

        {tab === 'volunteer' && (
          <div className="space-y-4">
            <Card>
              <h3 className="font-semibold mb-3">{tr('Post a volunteer task')}</h3>
              <form onSubmit={async (e) => {
                e.preventDefault(); setTaskBusy(true)
                try {
                  const token = localStorage.getItem('voluntrack:auth_token')
                  const res = await fetch(`${apiUrl}/school/public-tasks`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                    body: JSON.stringify(taskForm),
                  })
                  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
                   setTaskForm({ title: '', description: '', location: '', date: '', time: '', slotsTotal: 1, phone: '', importantInfo: '' })
                  setToastMsg(tr('Task posted!')); setToast(true); loadData()
                } catch (e) { setToastMsg(e.message); setToast(true) } finally { setTaskBusy(false) }
              }} className="space-y-3">
                <input className="input" maxLength={200} placeholder={`${tr('Task title')} *`} value={taskForm.title} onChange={(e) => setTaskForm({...taskForm, title: e.target.value})} required />
                <textarea className="input" rows={2} maxLength={5000} placeholder={`${tr('Description — what volunteers will do')} *`} value={taskForm.description} onChange={(e) => setTaskForm({...taskForm, description: e.target.value})} required />
                <input className="input" maxLength={300} placeholder={`${tr('Location — where it happens')} *`} value={taskForm.location} onChange={(e) => setTaskForm({...taskForm, location: e.target.value})} required />
                <textarea className="input" rows={2} maxLength={2000} placeholder={tr('Important info — only shown to approved volunteers (e.g. what to bring, parking, contact details)')} value={taskForm.importantInfo} onChange={(e) => setTaskForm({...taskForm, importantInfo: e.target.value})} />
                <input className="input" type="tel" maxLength={30} placeholder={`${tr('Phone number — shown to approved volunteers')} *`} value={taskForm.phone} onChange={(e) => setTaskForm({...taskForm, phone: e.target.value})} required />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="label text-xs">{tr('Date *')}</label>
                    <input type="date" className="input" value={taskForm.date} onChange={(e) => setTaskForm({...taskForm, date: e.target.value})} required />
                  </div>
                  <div>
                    <label className="label text-xs">{tr('Time *')}</label>
                    <input type="time" className="input" value={taskForm.time} onChange={(e) => setTaskForm({...taskForm, time: e.target.value})} required />
                  </div>
                  <div>
                    <label className="label text-xs">{tr('Volunteers needed *')}</label>
                    <input type="number" className="input" min={1} placeholder={tr('Slots')} value={taskForm.slotsTotal} onChange={(e) => setTaskForm({...taskForm, slotsTotal: e.target.value})} required />
                  </div>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={Boolean(taskForm.serviceDay)} onChange={(e) => setTaskForm({...taskForm, serviceDay: e.target.checked})} />
                  <span>{tr('School service day')}<span className="block text-xs text-earth-500">{tr('Your students get a notification and see it on their dashboard.')}</span></span>
                </label>
                <button type="submit" className="btn-primary w-full" disabled={taskBusy}>{taskBusy ? tr('Posting…') : tr('Post task')}</button>
              </form>
            </Card>

            {tasks.length === 0 ? (
              <Card><p className="text-center text-earth-500 py-8">{tr('No volunteer tasks yet.')}</p></Card>
            ) : tasks.map((t) => {
              const filled = Number(t.slots_filled)
              const total = Number(t.slots_total)
              const full = filled >= total
              const approved = t.my_signup_status === 'approved'
              return (
                <Card key={t.id} padded={false} className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t.title}</p>
                      <p className="text-sm text-earth-400 mt-1">{t.description}</p>
                      <div className="flex flex-wrap gap-3 mt-2 text-xs text-earth-500">
                        <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {t.location}</span>
                        <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {fmtDate(t.date)}{t.time ? ` · ${t.time}` : ''}</span>
                        <span>{filled}/{total} filled</span>
                      </div>
                      {approved && t.phone && (
                        <p className="text-xs text-emerald-400 mt-1 font-medium">{tr('Contact:')}{' '}{t.phone}</p>
                      )}
                      {approved && t.important_info && (
                        <div className="mt-2 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                          <p className="text-xs font-semibold text-emerald-300 mb-0.5">{tr('Important info')}</p>
                          <p className="text-xs text-emerald-200/80">{t.important_info}</p>
                        </div>
                      )}
                      {t.my_signup_status === 'pending' && (
                        <p className="text-xs text-amber-400 mt-1">{tr('Awaiting Task Maker approval')}</p>
                      )}
                      {t.my_signup_status === 'rejected' && (
                        <p className="text-xs text-red-400 mt-1">{tr('Signup rejected')}</p>
                      )}
                    </div>
                    <div className="shrink-0">
                      {t.my_signup_status === 'approved' ? (
                        <span className="text-xs text-emerald-400 font-medium">{tr('Approved')}</span>
                      ) : t.my_signup_status === 'pending' ? (
                        <span className="text-xs text-amber-400 font-medium">{tr('Pending')}</span>
                      ) : t.my_signup_status === 'rejected' ? (
                        <span className="text-xs text-red-400 font-medium">{tr('Rejected')}</span>
                      ) : full ? (
                        <span className="text-xs text-red-400 font-medium">{tr('Full')}</span>
                      ) : (
                        <button onClick={async () => {
                          // Minimum age (#426): confirmed by the student, as on Opportunities.
                          if (t.min_age != null && !window.confirm(tr('This task is for volunteers {n} or older. Are you {n} or older?', { n: t.min_age }))) return
                        // A parent must come with K–5 volunteers (#649).
                        const parentPart = askParentComing(t, user)
                        if (parentPart === null) return
                          try {
                            const token = localStorage.getItem('voluntrack:auth_token')
                            const res = await fetch(`${apiUrl}/school/public-tasks/${t.id}/signup`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                              body: JSON.stringify({ ...(t.min_age != null ? { ageConfirmed: true } : {}), ...parentPart }),
                            })
                            if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
                            setToastMsg(tr('Signed up — awaiting Task Maker approval')); setToast(true); loadData()
                          } catch (e) { setToastMsg(e.message); setToast(true) }
                        }} className="btn-primary text-sm">{tr('Sign up')}</button>
                      )}
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )}

        {tab === 'pdfs' && reportTab === 'documents' && (
        <div className="space-y-3">
          {loading ? (
            <Skeleton rows={3} />
          ) : pdfs.length === 0 ? (
            <Card><p className="text-center text-earth-500 py-8">{tr('No documents yet.')}</p></Card>
          ) : pdfs.map((pdf) => (
            <Card key={pdf.id} padded={false} className="p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <FileText className="w-8 h-8 text-brand-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{pdf.filename}</p>
                    <p className="text-xs text-earth-400">
                      {pdf.user_name && `${pdf.user_name} · `}
                      {new Date(pdf.created_at).toLocaleDateString()}
                    </p>
                    {pdf.status === 'rejected' && pdf.notes && (
                      <p className="text-xs text-red-500 dark:text-red-400 mt-0.5 line-clamp-2">{tr('Sent back:')}{' '}{pdf.notes}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {statusIcon(pdf.status)}
                  <button onClick={() => viewPdf(pdf.id)} className="btn-ghost text-sm p-2">
                    <FileText className="w-4 h-4" />
                  </button>
                  {isSchoolAdmin && pdf.status === 'pending' && (
                    <>
                      <button onClick={() => reviewPdf(pdf.id, 'approved')} className="text-emerald-400 hover:text-emerald-300 p-1" title={tr('Approve')}>
                        <CheckCircle className="w-5 h-5" />
                      </button>
                      <button onClick={() => reviewPdf(pdf.id, 'rejected')} className="text-red-400 hover:text-red-300 p-1" title={tr('Reject')}>
                        <XCircle className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
        )}
      </div>

      {rejecting && (
        <RejectReportDialog
          report={rejecting}
          onClose={() => setRejecting(null)}
          onReject={async (reason) => { await sendReview(rejecting.id, 'rejected', reason); setRejecting(null) }}
        />
      )}
      <Toast open={toast} onClose={() => setToast(false)}>{toastMsg}</Toast>

      {previewInvoice && (
        <PdfPreview
          title={`Invoice ${previewInvoice.invoice_number}`}
          filename={`${previewInvoice.invoice_number}.pdf`}
          getBlob={(opts) => generateInvoicePDF({
            ...opts,
            invoiceNumber: previewInvoice.invoice_number,
            poNumber: previewInvoice.po_number,
            entityName: schoolInfo?.name,
            accountCode,
            amount: previewInvoice.amount,
            subtotal: previewInvoice.subtotal,
            discountLabel: previewInvoice.discount_label,
            billingPeriod: previewInvoice.billing_period,
            description: previewInvoice.description,
            dueDate: previewInvoice.due_date,
            createdAt: previewInvoice.created_at,
            charges: previewInvoice.charges || null,
            status: previewInvoice.status,
            paidAt: previewInvoice.paid_at || null,
            returnBlob: true,
          })}
          onClose={() => setPreviewInvoice(null)}
        />
      )}
    </AppLayout>
  )
}
