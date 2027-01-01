import SlidingHighlight from '@/components/SlidingHighlight.jsx'
import { useState, useEffect, useCallback, useRef } from 'react'
import { Tablet, ChevronDown, ChevronUp, MapPin, Calendar as CalIcon, Users, Clock, Phone, CheckCircle, XCircle, MinusCircle, Plus, Send, GraduationCap, Pencil, Lock, Unlock, Mail, Ban, Heart, BarChart3, Download, FileSpreadsheet, QrCode, Copy, Printer, FileSignature, FileText, Share2 } from 'lucide-react'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import BudgetCard from '@/components/BudgetCard.jsx'
import MicroTasksCard from '@/components/MicroTasksCard.jsx'
import MentorChatCard from '@/components/MentorChatCard.jsx'
import Toast from '@/components/Toast.jsx'
import SignaturePad from '@/components/SignaturePad.jsx'
import LocationPicker from '@/components/LocationPicker.jsx'
import { useData } from '@/hooks/useData.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import { csvCell } from '@/lib/csv.js'
import { todayLocal, fmtClock, fmtDate } from '@/utils/date.js'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import CheckinQrModal from '@/components/CheckinQrModal.jsx'
import KioskDevicesModal from '@/components/KioskDevicesModal.jsx'
import ShareEventModal from '@/components/ShareEventModal.jsx'
import VolunteerLocationsModal from '@/components/VolunteerLocationsModal.jsx'
import EventChatButton from '@/components/EventChatButton.jsx'
import TaskJobsPanel from '@/components/TaskJobsPanel.jsx'
import OrganizerStats from '@/components/OrganizerStats.jsx'
import TaskDetailFields, { OnlineToggle } from '@/components/TaskDetailFields.jsx'
import LateBadge from '@/components/LateBadge.jsx'
import TaskDetailBadges from '@/components/TaskDetailBadges.jsx'
import TaskQuestions from '@/components/TaskQuestions.jsx'
import TaskCohosts from '@/components/TaskCohosts.jsx'
import { EMPTY_TASK_DETAILS, taskDetailsFromRow } from '@/lib/taskDetails.js'
import { guestSummary } from '@/lib/guests.js'
import { tr } from '@/lib/i18n.js'
import TaskPhotoPicker from '@/components/TaskPhotoPicker.jsx'
import ShiftsEditor from '@/components/ShiftsEditor.jsx'
import { shiftText, shiftHours, starterShifts, shiftsFromRow, shiftsPayload } from '@/lib/taskShifts.js'
import { uploadTaskPhoto, fetchTaskPhoto } from '@/lib/taskPhoto.js'

import PaperAttendance from '@/components/PaperAttendance.jsx'
import InvitePastVolunteers from '@/components/InvitePastVolunteers.jsx'
import ActionMenu from '@/components/ActionMenu.jsx'
import { useQueryParam, scrollToWhenReady } from '@/lib/useQueryParam.js'
import { studentMayPostTasks } from '@/lib/clubLeader.js'
import Skeleton from '@/components/Skeleton.jsx'
import TaskCalendar from '@/components/TaskCalendar.jsx'
import TaskPeople from '@/components/TaskPeople.jsx'
import { draftKey, draftHasContent, readDraft, writeDraft } from '@/lib/taskDraft.js'
import { Link } from 'react-router-dom'
import { usePullRefresh } from '@/lib/pullRefresh.js'
import OrganizerExtras from '@/components/extras/OrganizerExtras.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { RescheduleBadge, RescheduleForm } from '@/components/EventExtras.jsx'
import { useTaskStatuses } from '@/lib/eventExtras.js'
const apiUrl = import.meta.env.VITE_API_URL || '/api'
// The device's own date, as YYYY-MM-DD: a task is "past" once its day is.
const localToday = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const THANKS_MAX = 500
const defaultThanks = (title) => tr('Thank you so much for volunteering at {title}! Your time and effort made a real difference, and we hope to see you again soon.', { title })
const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

const EMPTY_TASK_FORM = { title: '', description: '', location: '', date: '', time: '', slotsTotal: 1, phone: '', importantInfo: '', latitude: null, longitude: null, category: '', repeatWeeks: 1, shifts: null, waiverText: '', meetingUrl: '', ...EMPTY_TASK_DETAILS }
// The organizer's time zone, saved with the task so the volunteers' join page
// (#1075) counts down to the right moment wherever they are.
const myTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { return '' } }

// Online tasks (#1075): the meeting link is private. Approved volunteers get
// a join page that shows it 10 minutes before the start.
function MeetingLinkField({ value, onChange }) {
  return (
    <div>
      <label className="label text-xs" htmlFor="task-meeting-url">{tr('Meeting link (Zoom, Google Meet…), private')}</label>
      <input id="task-meeting-url" className="input" type="url" inputMode="url" maxLength={500} placeholder="https://zoom.us/j/…" value={value} onChange={(e) => onChange(e.target.value)} />
      <p className="text-xs text-earth-500 mt-1">{tr('Only approved volunteers get it, on their own join page, which shows it 10 minutes before the start. Joining checks them in. Needs a start time.')}</p>
    </div>
  )
}

// Hours between QR check-in and check-out, in quarter hours like the entry
// the server makes (scannedHours), or null if they haven't checked out.
function qrHours(s) {
  if (!s.checked_in_at || !s.checked_out_at) return null
  const quarters = Math.round((new Date(s.checked_out_at) - new Date(s.checked_in_at)) / (15 * 60 * 1000))
  return Math.min(24, Math.max(1, quarters) / 4)
}

function hoursLabel(n) {
  return n === 1 ? '1 hour' : `${n} hours`
}

// A volunteer's entry for this task on the roster (#681): the hours from
// check-out (or logged), whether they're signed, and a Sign button.
function TaskLogHours({ log, canSign, onSign }) {
  const hours = Math.round(Number(log.hours) * 100) / 100
  if (log.status === 'approved') {
    return <span className="text-xs px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 whitespace-nowrap" title={tr('Signed')}>{hours} h ✓</span>
  }
  if (log.status === 'rejected') {
    return <span className="text-xs px-2 py-1 rounded-lg bg-red-500/10 text-red-400 whitespace-nowrap" title={tr('Rejected')}>{hours} h ✕</span>
  }
  return (
    <span className="flex items-center gap-1">
      <span className="text-xs px-2 py-1 rounded-lg bg-amber-500/10 text-amber-300 whitespace-nowrap" title={tr('Waiting for your signature')}>{hours} h</span>
      {canSign && <button type="button" onClick={onSign} className="btn-sm text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-2 py-1">{tr('Sign')}</button>}
    </span>
  )
}

// A Volunteer Task Maker's first-visit tour (#708). It lived on the student
// Dashboard until My Tasks became their home (#867).
const ORGANIZER_TOUR_STEPS = [
  { selector: '[data-tour="nav-my-tasks"], [data-tour="nav-more"]', title: tr('Run your events'), description: tr('Post events on My Tasks. On the day, use the check-in QR code, the kiosk, a check-out PIN or the paper sheet. Everyone\'s hours come to you to sign at once.') },
  { selector: '[data-tour="nav-whats-new"], [data-tour="nav-more"]', title: tr("What's new"), description: tr('New features show up here, with a dot when there is something you haven\'t seen.') },
]

export default function MyTasks() {
  const { refreshLogs } = useData()
  const { user } = useAuth()
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  // In the address (#1298): /my-tasks?task=<id> opens that task, ?view=stats
  // the numbers, ?sign=<id> the event whose hours are being signed.
  const [expanded, setExpandedParam] = useQueryParam('task')
  const setExpanded = (id) => setExpandedParam(id || '')
  const [logForm, setLogForm] = useState({ volunteerId: '', taskId: '', hours: '', date: '' })
  const [showLogForm, setShowLogForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [showPostTask, setShowPostTask] = useState(false)
  const [taskForm, setTaskForm] = useState(EMPTY_TASK_FORM)
  // The title of the task the form was copied from by "Post again", if any.
  const [postAgainFrom, setPostAgainFrom] = useState(null)
  // Cover photo for the new task, uploaded once it's posted (TaskPhotoPicker).
  const [taskPhoto, setTaskPhoto] = useState(null)
  // "Repeat weekly" ticked: taskForm.repeatWeeks more copies, 7 days apart.
  const [repeatWeekly, setRepeatWeekly] = useState(false)
  const [taskBusy, setTaskBusy] = useState(false)
  const [batchHours, setBatchHours] = useState({})
  const [batchDate, setBatchDate] = useState('')
  const [batchBusy, setBatchBusy] = useState(false)
  // Sign hours by event (#865): the events with entries to sign, the one
  // picked, and its entries grouped by volunteer (names only, no emails).
  const [eventsToSign, setEventsToSign] = useState([])
  const [signEventId, setSignEventIdState] = useState(null)
  const [signParam, setSignParam] = useQueryParam('sign')
  const signEventRef = useRef(signParam || null)
  const setSignParamRef = useRef(setSignParam)
  setSignParamRef.current = setSignParam
  // Stable, since loadStudents (a useCallback) calls it.
  const setSignEventId = useCallback((id) => { setSignEventIdState(id); setSignParamRef.current(id || '') }, [])
  const [students, setStudents] = useState([])
  const [studentsLoading, setStudentsLoading] = useState(true)
  // Editing, cancelling and messaging are all per-task panels rather than
  // modals: the organizer is looking at the task they mean to act on.
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState(null)
  const [cancellingId, setCancellingId] = useState(null)
  const [checkinTask, setCheckinTask] = useState(null)
  const [kioskTask, setKioskTask] = useState(null)
  const [shareTask, setShareTask] = useState(null)
  const [locationsTask, setLocationsTask] = useState(null)
  const [paperFor, setPaperFor] = useState(null)
  const [cancelReason, setCancelReason] = useState('')
  // Postpone / reschedule (#1839).
  const rescheduleOn = useFeature('event_reschedule')
  const [reschedulingId, setReschedulingId] = useState(null)
  const [statusTick, setStatusTick] = useState(0)
  const taskStatuses = useTaskStatuses([...tasks.map((t) => t.id), statusTick ? `r${statusTick}` : null])
  const [messagingId, setMessagingId] = useState(null)
  const [messageDraft, setMessageDraft] = useState('')
  // The thank-you note panel (POST /public-tasks/:id/thanks): one per task.
  const [thankingId, setThankingId] = useState(null)
  const [thanksDraft, setThanksDraft] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [report, setReport] = useState(null)
  const [reportRange, setReportRange] = useState({ from: '', to: '' })
  const [reportBusy, setReportBusy] = useState(false)
  const [showReport, setShowReport] = useState(false)
  // 'tasks' (the list) or 'stats' (OrganizerStats + the impact report).
  const [view, setView] = useQueryParam('view', 'tasks')

  const loadReport = useCallback(async (range) => {
    setReportBusy(true)
    try {
      const params = new URLSearchParams()
      if (range?.from) params.set('from', range.from)
      if (range?.to) params.set('to', range.to)
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/mine/report?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) setReport(await res.json())
    } catch {
      // The report is a read of data already on screen elsewhere; a failure
      // here should not disturb the task list.
    } finally { setReportBusy(false) }
  }, [])

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}`,
  })

  const reportCSV = () => {
    if (!report) return
    const rows = [
      ['Date', 'Event', 'Location', 'Status', 'Approved', 'Guests', 'Present', 'Absent', 'Excused', 'Hours'],
      ...report.tasks.map((t) => [
        String(t.date || '').slice(0, 10),
        t.title || '',
        t.location || '',
        t.status, t.approved, t.guests || 0, t.present, t.absent, t.excused, t.hours,
      ]),
    ]
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `volunteer-impact-${todayLocal()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const reportPDF = async () => {
    if (!report) return
    const { schoolHoursPDF } = await import('@/lib/export.js')
    await schoolHoursPDF({
      title: 'Volunteer impact report',
      range: [report.from, report.to].filter(Boolean).join(' to ') || 'All time',
      // schoolHoursPDF draws a per-row table; an event maps onto the same
      // shape as a student (a name, a count, two hour columns).
      students: report.tasks.map((t) => ({
        name: `${String(t.date || '').slice(0, 10)} · ${t.title}`,
        grade: t.status,
        logCount: t.approved,
        approvedHours: t.hours,
        pendingHours: 0,
      })),
      totals: { students: report.totals.volunteers, logs: report.totals.events, hours: report.totals.hours },
    })
  }

  // A paper sign-in sheet for events where volunteers don't have phones:
  // approved volunteers by name only, plus blank rows for walk-ins. Built in
  // the browser from the task already on screen — nothing new is fetched.
  const [sheetBusyId, setSheetBusyId] = useState(null)
  const signInSheet = async (t) => {
    setSheetBusyId(t.id)
    try {
      const { generateSignInSheetPDF } = await import('@/lib/export.js')
      await generateSignInSheetPDF(t, { organizerName: t.is_cohost ? t.creator_name : user?.name })
    } catch {
      setToastMsg('Could not create the sign-in sheet'); setToast(true)
    } finally { setSheetBusyId(null) }
  }

  const startEdit = (t) => {
    setEditingId(t.id)
    setCancellingId(null)
    setMessagingId(null)
    setEditForm({
      title: t.title || '',
      description: t.description || '',
      location: t.location || '',
      // The row carries a timestamp; the date input wants a plain day.
      date: String(t.date || '').slice(0, 10),
      time: t.time || '',
      slotsTotal: Number(t.slots_total) || 1,
      phone: t.phone || '',
      importantInfo: t.important_info || '',
      latitude: t.latitude ?? null,
      longitude: t.longitude ?? null,
      category: t.category || '',
      waiverText: t.waiver_text || '',
      meetingUrl: t.meeting_url || '',
      timeZone: t.time_zone || '',
      shifts: shiftsFromRow(t),
      ...taskDetailsFromRow(t),
    })
  }

  const saveEdit = async (taskId) => {
    setActionBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}`, {
        method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ ...editForm, timeZone: editForm.timeZone || myTimeZone(), shifts: shiftsPayload(editForm.shifts) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save the changes')
      setEditingId(null)
      setEditForm(null)
      setToastMsg('Task updated')
      setToast(true)
      loadTasks()
    } catch (e) {
      setToastMsg(e.message); setToast(true)
    } finally { setActionBusy(false) }
  }

  const setTaskStatus = async (taskId, status) => {
    setActionBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/status`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ status }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not change the status')
      setToastMsg(status === 'closed' ? 'Signups closed' : 'Signups reopened')
      setToast(true)
      loadTasks()
    } catch (e) {
      setToastMsg(e.message); setToast(true)
    } finally { setActionBusy(false) }
  }

  const cancelTask = async (taskId) => {
    setActionBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/cancel`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ reason: cancelReason.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not cancel the task')
      setCancellingId(null)
      setCancelReason('')
      setToastMsg(data.notified ? `Cancelled — ${data.notified} volunteer${data.notified === 1 ? '' : 's'} notified` : 'Task cancelled')
      setToast(true)
      loadTasks()
    } catch (e) {
      setToastMsg(e.message); setToast(true)
    } finally { setActionBusy(false) }
  }

  const messageVolunteers = async (taskId) => {
    setActionBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/message`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ message: messageDraft.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not send your message')
      setMessagingId(null)
      setMessageDraft('')
      setToastMsg(data.sent === 1 ? tr('Sent to 1 volunteer') : tr('Sent to {n} volunteers', { n: data.sent }))
      setToast(true)
    } catch (e) {
      setToastMsg(e.message); setToast(true)
    } finally { setActionBusy(false) }
  }

  const sendThanks = async (taskId) => {
    setActionBusy(true)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/thanks`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ message: thanksDraft.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || tr('Could not send your thank-you'))
      setThankingId(null)
      setThanksDraft('')
      setToastMsg(data.recipients === 1 ? tr('Thank-you sent to 1 volunteer') : tr('Thank-you sent to {n} volunteers', { n: data.recipients }))
      setToast(true)
      loadTasks()
    } catch (e) {
      setToastMsg(e.message); setToast(true)
    } finally { setActionBusy(false) }
  }

  const loadTasks = useCallback(async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) { const d = await res.json(); setTasks(d.tasks || []) }
    } catch {} finally { setLoading(false) }
  }, [])

  const groupEntries = (entries) => {
    const byStudent = new Map()
    for (const e of entries) {
      const st = byStudent.get(e.studentId) || { id: e.studentId, name: e.name, logs: [] }
      st.logs.push({ id: e.id, date: e.date, activity: e.activity, hours: e.hours, verification_status: e.status })
      byStudent.set(e.studentId, st)
    }
    return [...byStudent.values()]
  }
  // `pick` (optional) switches to that event first.
  const loadStudents = useCallback(async (pick) => {
    setStudentsLoading(true)
    const headers = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }
    try {
      const res = await fetch(`${apiUrl}/school/my-events-to-sign`, { headers })
      const events = res.ok ? ((await res.json()).events || []) : []
      setEventsToSign(events)
      const want = pick ?? signEventRef.current
      const chosen = events.some((e) => e.id === want) ? want : (events.length === 1 ? events[0].id : null)
      signEventRef.current = chosen
      setSignEventId(chosen)
      if (!chosen) { setStudents([]); return [] }
      const r2 = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(chosen)}/entries-to-sign`, { headers })
      const list = r2.ok ? groupEntries((await r2.json()).entries || []) : []
      setStudents(list)
      return list
    } catch { return [] } finally { setStudentsLoading(false) }
  }, [setSignEventId])

  useEffect(() => { loadTasks(); loadStudents() }, [loadTasks, loadStudents])
  usePullRefresh(() => Promise.all([loadTasks(), loadStudents()]))
  useEffect(() => (loading ? undefined : scrollToWhenReady(expanded && `task-${expanded}`)), [loading]) // eslint-disable-line react-hooks/exhaustive-deps -- once, when the list first shows

  // The log whose Approve was clicked: approving is a sign-off, so it waits
  // for the organizer's signature. { logId, signature }
  const [signing, setSigning] = useState(null)

  // Optimistic (#861): an entry shows its new status as soon as it's decided;
  // a failed request puts the old one back, and loadStudents() has the last word.
  const setLogStatuses = (ids, status) => setStudents((list) => list.map((st) => ({
    ...st,
    logs: (st.logs || []).map((l) => (ids.has(l.id) ? { ...l, verification_status: status } : l)),
  })))

  const handleVerifyLog = async (studentId, logId, status, signature = null) => {
    const prev = students.find((st) => st.id === studentId)?.logs?.find((l) => l.id === logId)?.verification_status ?? 'pending'
    setLogStatuses(new Set([logId]), status)
    setSigning(null)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/students/${studentId}/logs/${logId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, ...(signature ? { signature } : {}) }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setToastMsg(status === 'approved' ? 'Hours signed and approved' : 'Hours rejected'); setToast(true)
      setSigning(null)
      // Both reload: a fully signed event drops out of Sign hours, and its
      // card switches to counts only (#865).
      loadStudents()
      loadTasks()
    } catch (e) { setLogStatuses(new Set([logId]), prev); setToastMsg(e.message); setToast(true) }
  }

  // Bulk approve/reject: the ticked pending logs ({ [logId]: studentId }) and
  // the open confirm panel ({ status, signature }) — one signature covers
  // every approval in the batch.
  const [selectedLogs, setSelectedLogs] = useState({})
  const [bulk, setBulk] = useState(null)
  const [bulkBusy, setBulkBusy] = useState(false)

  const pendingLogs = students.flatMap((s) => s.logs
    .filter((l) => l.verification_status !== 'approved' && l.verification_status !== 'rejected')
    .map((l) => ({ studentId: s.id, logId: l.id })))
  // Only what is still pending counts, so a row decided elsewhere drops out.
  const selectedPending = pendingLogs.filter((p) => selectedLogs[p.logId])
  const allPendingSelected = pendingLogs.length > 0 && selectedPending.length === pendingLogs.length

  const toggleLog = (studentId, logId) => setSelectedLogs((cur) => {
    const next = { ...cur }
    if (next[logId]) delete next[logId]; else next[logId] = studentId
    return next
  })
  const toggleAllPending = () => setSelectedLogs(
    allPendingSelected ? {} : Object.fromEntries(pendingLogs.map((p) => [p.logId, p.studentId])),
  )

  // "Sign" on a roster row (#681): pick just that entry and open the
  // sign-once panel under My Students.
  const signOne = async (taskId, studentId, logId) => {
    await loadStudents(taskId)
    setSelectedLogs({ [logId]: studentId })
    setSigning(null)
    setBulk({ status: 'approved', signature: '' })
    setTimeout(() => document.getElementById('sign-pending')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  const handleBulkVerify = async () => {
    if (!bulk || selectedPending.length === 0) return
    const { status, signature } = bulk
    setBulkBusy(true)
    setLogStatuses(new Set(selectedPending.map((p) => p.logId)), status)
    let ok = 0
    let failed = 0
    let firstError = ''
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      // The server takes at most 100 per request.
      for (let i = 0; i < selectedPending.length; i += 100) {
        const items = selectedPending.slice(i, i + 100)
        const res = await fetch(`${apiUrl}/school/logs/verify-bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ items, status, ...(status === 'approved' ? { signature } : {}) }),
        })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) {
          failed += items.length
          firstError ||= d.error || tr('Could not update these hours.')
          continue
        }
        for (const r of d.results || []) {
          if (r.ok) ok += 1
          else { failed += 1; firstError ||= r.error || '' }
        }
      }
    } catch (e) {
      firstError ||= e.message
      failed = selectedPending.length - ok
    }
    const summary = status === 'approved'
      ? (failed ? tr('Approved {ok}, {failed} failed', { ok, failed }) : tr('Approved {ok}', { ok }))
      : (failed ? tr('Rejected {ok}, {failed} failed', { ok, failed }) : tr('Rejected {ok}', { ok }))
    setToastMsg(failed && firstError ? `${summary} — ${firstError}` : summary)
    setToast(true)
    setBulk(null)
    setSelectedLogs({})
    setBulkBusy(false)
    loadStudents()
    loadTasks()
  }

  const handleMarkAttendance = async (taskId, userId, status) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/attendance/${userId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setToastMsg({ present: tr('Marked present'), absent: tr('Marked absent'), excused: tr('Marked excused') }[status] || tr('Saved.')); setToast(true)
      loadTasks()
    } catch (e) { setToastMsg(e.message); setToast(true) }
  }

  const handleLogHours = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${logForm.taskId}/log-hours`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ volunteerId: logForm.volunteerId, hours: logForm.hours, date: logForm.date || undefined }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setToastMsg('Hours logged!'); setToast(true)
      setShowLogForm(false); setLogForm({ volunteerId: '', taskId: '', hours: '', date: '' })
      refreshLogs(); loadTasks()
    } catch (e) { setToastMsg(e.message); setToast(true) } finally { setBusy(false) }
  }

  const handleApprove = async (taskId, userId) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/approve/${userId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setToastMsg('Signup approved — contact info shared'); setToast(true); loadTasks()
    } catch (e) { setToastMsg(e.message); setToast(true) }
  }

  const handleReject = async (taskId, userId) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/reject/${userId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      setToastMsg('Signup rejected'); setToast(true); loadTasks()
    } catch (e) { setToastMsg(e.message); setToast(true) }
  }

  const openLogForm = (taskId, volunteerId, taskDate) => {
    setLogForm({ volunteerId, taskId, hours: '', date: taskDate || '' })
    setShowLogForm(true)
  }

  const handleBatchLog = async (taskId, taskDate) => {
    const entries = Object.entries(batchHours)
      .filter(([, hrs]) => hrs && Number(hrs) > 0)
      .map(([volunteerId, hours]) => ({ volunteerId, hours: Number(hours) }))
    if (entries.length === 0) { setToastMsg('Enter hours for at least one volunteer'); setToast(true); return }
    setBatchBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/log-hours-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ entries, date: batchDate || taskDate || undefined }),
      })
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
      const d = await res.json()
      setToastMsg(`${d.logged === 1 ? tr('Logged hours for 1 volunteer') : tr('Logged hours for {n} volunteers', { n: d.logged })}${d.skipped ? ` · ${tr('{n} already had hours for that day', { n: d.skipped })}` : ''}`); setToast(true)
      setBatchHours({}); setBatchDate('')
      refreshLogs(); loadTasks()
    } catch (e) { setToastMsg(e.message); setToast(true) } finally { setBatchBusy(false) }
  }

  const handlePostTask = async (e) => {
    e.preventDefault(); setTaskBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...taskForm, timeZone: myTimeZone(), shifts: shiftsPayload(taskForm.shifts), repeatWeeks: repeatWeekly ? Number(taskForm.repeatWeeks) : 0 }),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || 'Failed')
      // Each week of a series gets its own copy of the photo.
      let photoError = ''
      if (taskPhoto) {
        try {
          const blob = taskPhoto.blob || await fetchTaskPhoto(taskPhoto.photoId)
          for (const created of d.tasks || [{ id: d.id }]) await uploadTaskPhoto(created.id, blob)
        } catch (err) { photoError = err.message }
      }
      setTaskForm(EMPTY_TASK_FORM); setPostAgainFrom(null); setRepeatWeekly(false); setTaskPhoto(null)
      try { localStorage.removeItem(draftKey(user?.id)) } catch { /* ignore */ }
      setDraftNote(null); setShowAdvanced(false)
      setShowPostTask(false); loadTasks()
      const posted = d.createdCount > 1 ? `Posted ${d.createdCount} tasks, one a week` : 'Task posted!'
      setToastMsg(photoError ? `${posted} ${tr('The photo was not saved: {error}', { error: photoError })}` : posted); setToast(true)
    } catch (e) { setToastMsg(e.message); setToast(true) } finally { setTaskBusy(false) }
  }

  const togglePostForm = () => {
    // Closing a copied form drops the copy, so "Post a task" starts blank.
    if (showPostTask && postAgainFrom) { setPostAgainFrom(null); setTaskForm(EMPTY_TASK_FORM); setTaskPhoto(null) }
    setView('tasks')
    if (!showPostTask && !postAgainFrom) restoreDraft()
    if (showPostTask) setDraftNote(null)
    setShowPostTask((s) => !s)
  }

  // "Post again": the create form, filled in from an earlier task. The date
  // is left empty so it can't go out on the old day by mistake, and nothing
  // about who signed up or showed up carries over — it's a new task.
  const postAgain = (t) => {
    setTaskForm({
      ...EMPTY_TASK_FORM,
      title: t.title || '',
      description: t.description || '',
      location: t.location || '',
      time: t.time || '',
      slotsTotal: Number(t.slots_total) || 1,
      phone: t.phone || '',
      importantInfo: t.important_info || '',
      latitude: t.latitude ?? null,
      longitude: t.longitude ?? null,
      category: t.category || '',
      waiverText: t.waiver_text || '',
      // Same shifts, as new ones: nobody's sign-up carries over.
      shifts: shiftsFromRow(t)?.map(({ label, start, end, slots }) => ({ label, start, end, slots })) || null,
      ...taskDetailsFromRow(t),
    })
    setPostAgainFrom(t.title || 'an earlier task')
    setDraftNote(null)
    setShowAdvanced(true)
    // Copied as a new upload when posted, never shared between the two tasks.
    setTaskPhoto(t.cover_photo_id ? { photoId: t.cover_photo_id } : null)
    setShowPostTask(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Club leaders (#1801): a student posts events only once their adviser made
  // them a club leader, or if they already ran one. Their events keep working.
  const postingBlocked = !loading && !studentMayPostTasks({
    role: user?.role,
    clubLeader: user?.clubLeader,
    postedBefore: tasks.some((t) => !t.is_cohost),
  })

  // From Calendar or People: back to the list with that task open.
  const openTask = (id) => {
    setView('tasks')
    setExpanded(id)
    setTimeout(() => document.getElementById(`task-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  // Draft autosave (#1796): what's typed in Post a task stays on this device
  // until it's posted or discarded (a "Post again" copy becomes the draft).
  const DRAFT_KEY = draftKey(user?.id)
  const [draftNote, setDraftNote] = useState(null) // savedAt of a restored draft
  useEffect(() => {
    if (!showPostTask) return undefined
    const id = setTimeout(() => {
      try {
        if (draftHasContent(taskForm)) localStorage.setItem(DRAFT_KEY, writeDraft(taskForm))
        else localStorage.removeItem(DRAFT_KEY)
      } catch { /* storage full or blocked: the form still works */ }
    }, 600)
    return () => clearTimeout(id)
  }, [taskForm, showPostTask, DRAFT_KEY])
  const restoreDraft = () => {
    try {
      const d = readDraft(localStorage.getItem(DRAFT_KEY), EMPTY_TASK_FORM)
      if (d) { setTaskForm(d.form); setDraftNote(d.savedAt || new Date().toISOString()); if (d.form.shifts || d.form.importantInfo || d.form.category || d.form.waiverText) setShowAdvanced(true) }
    } catch { /* nothing to restore */ }
  }
  const discardDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
    setTaskForm(EMPTY_TASK_FORM); setDraftNote(null); setShowAdvanced(false)
  }
  const [showAdvanced, setShowAdvanced] = useState(false)

  return (
    <AppLayout
      title={tr('My Tasks')}
      subtitle="Needed Volunteers"
      action={postingBlocked ? null : (
        <button onClick={togglePostForm} className="btn-primary">
          <Plus className="w-4 h-4" /> {showPostTask ? 'Cancel' : 'Post a task'}
        </button>
      )}
    >
      {user?.role === 'volunteer' && <SpotlightTour storageKey="voluntrack:tour-seen:organizer" steps={ORGANIZER_TOUR_STEPS} />}
      <div className="max-w-3xl mx-auto space-y-4">
        <div role="tablist" aria-label={tr('My Tasks view')} className="relative inline-flex gap-1 p-1 rounded-xl bg-earth-100 dark:bg-white/5">
          <SlidingHighlight watch={view} selector='[aria-selected="true"]' className="rounded-lg bg-white dark:bg-[#1b2a22] shadow-sm" />
          {[['tasks', tr('Tasks')], ['calendar', tr('Calendar')], ['people', tr('People')], ['stats', tr('Stats')]].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => setView(id)}
              className={`relative z-[1] px-4 py-1.5 rounded-lg text-sm ${view === id ? 'font-medium' : 'text-earth-500 hover:text-earth-800 dark:hover:text-earth-200'}`}
            >
              {id === 'stats' && <BarChart3 className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />}{label}
            </button>
          ))}
        </div>

        <Link to="/settings?section=profile" className="ml-3 text-xs text-brand-500 hover:underline">{tr('Edit your public profile')}</Link>

        {view === 'stats' && <OrganizerStats />}
        {view === 'tasks' && <><MicroTasksCard /><BudgetCard /><MentorChatCard /></>}
        {view === 'calendar' && <TaskCalendar tasks={tasks} onOpen={openTask} />}
        {view === 'people' && <TaskPeople tasks={tasks} onOpen={openTask} onMessage={(id) => { openTask(id); setMessagingId(id); setMessageDraft(''); setEditingId(null); setCancellingId(null) }} />}

        {view === 'tasks' && postingBlocked && (
          <Card>
            <h3 className="font-semibold mb-1">{tr('Posting events is for club leaders')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Posting events is for club leaders and Task Makers. Ask your school or club adviser to make you a club leader.')}</p>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">{tr('You can still find events and sign up on Opportunities.')}</p>
          </Card>
        )}

        {view === 'tasks' && showPostTask && !postingBlocked && (
          <Card>
            <h3 className="font-semibold mb-3">{tr('Post a volunteer opportunity')}</h3>
            {postAgainFrom && (
              <p className="text-xs text-earth-500 -mt-2 mb-3">Copied from “{postAgainFrom}”. Pick a new date, check the details and post.</p>
            )}
            <form onSubmit={handlePostTask} className="space-y-3">
              {draftNote && (
                <p className="text-xs text-earth-500 flex flex-wrap items-center gap-2">
                  {tr('Draft restored from {when}.', { when: new Date(draftNote).toLocaleString() })}
                  <button type="button" className="text-brand-500 hover:underline" onClick={discardDraft}>{tr('Discard draft')}</button>
                </p>
              )}
              <p className="text-xs text-earth-500">{tr('Step 1: the basics. Everything else is optional, under More options. Your draft saves on this device as you type.')}</p>
              <input className="input" maxLength={200} placeholder={`${tr('Task title')} *`} value={taskForm.title} onChange={(e) => setTaskForm({...taskForm, title: e.target.value})} required />
              <textarea className="input" rows={2} maxLength={5000} placeholder={`${tr('Description — what volunteers will do')} *`} value={taskForm.description} onChange={(e) => setTaskForm({...taskForm, description: e.target.value})} required />
              <OnlineToggle checked={taskForm.isOnline} onChange={(isOnline) => setTaskForm((f) => ({ ...f, isOnline }))} />
              {taskForm.isOnline ? (
                <>
                <input className="input" maxLength={300} aria-label={tr('Where to join (optional)')} placeholder={tr('Where to join (optional), e.g. Zoom link sent after approval')} value={taskForm.location} onChange={(e) => setTaskForm({ ...taskForm, location: e.target.value })} />
                <MeetingLinkField value={taskForm.meetingUrl} onChange={(meetingUrl) => setTaskForm((f) => ({ ...f, meetingUrl }))} />
                </>
              ) : (
              <div>
                <label className="label text-xs">{tr('Location — where it happens *')}</label>
                <LocationPicker
                  address={taskForm.location}
                  lat={taskForm.latitude}
                  lng={taskForm.longitude}
                  placeholder={tr('Location — where it happens')}
                  onChange={({ address, lat, lng }) => setTaskForm((f) => ({ ...f, location: address, latitude: lat, longitude: lng }))}
                />
              </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="label text-xs">{tr('Date *')}</label>
                  <input type="date" className="input" value={taskForm.date} onChange={(e) => setTaskForm({...taskForm, date: e.target.value})} required />
                </div>
                {!taskForm.shifts && (
                  <>
                    <div>
                      <label className="label text-xs">{tr('Time *')}</label>
                      <input type="time" className="input" value={taskForm.time} onChange={(e) => setTaskForm({...taskForm, time: e.target.value})} required />
                    </div>
                    <div>
                      <label className="label text-xs">{tr('Volunteers needed *')}</label>
                      <input type="number" className="input" min={1} placeholder="Slots" value={taskForm.slotsTotal} onChange={(e) => setTaskForm({...taskForm, slotsTotal: e.target.value})} required />
                    </div>
                  </>
                )}
              </div>
              <input className="input" type="tel" maxLength={30} placeholder={`${tr('Phone number — shown to approved volunteers')} *`} value={taskForm.phone} onChange={(e) => setTaskForm({...taskForm, phone: e.target.value})} required />
              {!taskForm.isOnline && !(taskForm.latitude && taskForm.longitude) && (
                <p className="text-xs text-earth-500">{tr('Pick a pin on the map above so this task can be sorted by distance.')}</p>
              )}
              <button type="button" className="btn-sm btn-ghost" aria-expanded={showAdvanced} onClick={() => setShowAdvanced((v) => !v)}>
                {showAdvanced ? <ChevronUp className="w-4 h-4 mr-1" /> : <ChevronDown className="w-4 h-4 mr-1" />}
                {showAdvanced ? tr('Fewer options') : tr('More options: photo, shifts, waiver, repeat and more')}
              </button>
              {showAdvanced && (
                <div className="space-y-3 border-l-2 border-earth-200 dark:border-white/10 pl-3">
                <TaskPhotoPicker value={taskPhoto} onChange={setTaskPhoto} />
                <textarea className="input" rows={2} maxLength={2000} placeholder={tr('Important info — only shown to approved volunteers (e.g. what to bring, parking, contact details)')} value={taskForm.importantInfo} onChange={(e) => setTaskForm({...taskForm, importantInfo: e.target.value})} />
                <div>
                  <label className="label text-xs" htmlFor="task-category">{tr('Category')}</label>
                  <select id="task-category" className="input" value={taskForm.category} onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}>
                    <option value="">{tr('No category')}</option>
                    {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
                  </select>
                </div>
                <TaskDetailFields idPrefix="new-task" value={taskForm} onChange={(patch) => setTaskForm((f) => ({ ...f, ...patch }))} />
                <WaiverField id="new-task-waiver" value={taskForm.waiverText} onChange={(waiverText) => setTaskForm((f) => ({ ...f, waiverText }))} />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" checked={Boolean(taskForm.shifts)} onChange={(e) => setTaskForm((f) => ({ ...f, shifts: e.target.checked ? starterShifts(f.time) : null }))} />
                  <span>{tr('Split into shifts')}<span className="block text-xs text-earth-500 dark:text-earth-400">{tr('Several time slots or roles, each with its own spots. Volunteers pick one.')}</span></span>
                </label>
                {taskForm.shifts && (
                  <ShiftsEditor idPrefix="new-shift" value={taskForm.shifts} onChange={(shifts) => setTaskForm((f) => ({ ...f, shifts }))} />
                )}
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={repeatWeekly} onChange={(e) => setRepeatWeekly(e.target.checked)} />
                    {tr('Repeat weekly')}
                  </label>
                  {repeatWeekly && (
                    <span className="flex items-center gap-2 text-earth-400">
                      — every week for
                      <input type="number" className="input w-20 py-1" min={1} max={12} aria-label={tr('More weeks')} value={taskForm.repeatWeeks} onChange={(e) => setTaskForm({ ...taskForm, repeatWeeks: e.target.value })} required />
                      more week{Number(taskForm.repeatWeeks) === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                </div>
              )}
              <button type="submit" className="btn-primary w-full" disabled={taskBusy}>{taskBusy ? 'Posting…' : 'Post task — no paperwork needed'}</button>
            </form>
          </Card>
        )}

        {/* What an organizer needs at grant time. Every figure was already in
            the tasks and their signups; nothing could read it back out. */}
        {/* Optional extras (#1838): shoutouts and event photos. */}
        {view === 'stats' && <OrganizerExtras />}
        {view === 'stats' && <Card>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold flex items-center gap-2"><BarChart3 className="w-4 h-4 text-brand-600" /> {tr('Impact report')}</h3>
            <button
              onClick={() => { const next = !showReport; setShowReport(next); if (next && !report) loadReport(reportRange) }}
              className="btn-sm btn-ghost"
            >
              {showReport ? 'Hide' : 'Show'}
            </button>
          </div>
          {showReport && (
            <div className="mt-3">
              <div className="flex flex-wrap items-end gap-2 mb-3">
                <div>
                  <label htmlFor="report-from" className="block text-[0.6875rem] text-earth-400 mb-1">{tr('From')}</label>
                  <input id="report-from" type="date" className="input w-[145px]" value={reportRange.from} onChange={(e) => setReportRange((r) => ({ ...r, from: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="report-to" className="block text-[0.6875rem] text-earth-400 mb-1">{tr('To')}</label>
                  <input id="report-to" type="date" className="input w-[145px]" value={reportRange.to} onChange={(e) => setReportRange((r) => ({ ...r, to: e.target.value }))} />
                </div>
                <button onClick={() => loadReport(reportRange)} className="btn-sm btn-ghost" disabled={reportBusy}>
                  {reportBusy ? 'Loading…' : 'Apply'}
                </button>
                <div className="flex-1" />
                <button onClick={reportPDF} className="btn-sm btn-ghost disabled:opacity-40" disabled={!report || report.tasks.length === 0}>
                  <Download className="w-3.5 h-3.5 mr-1" /> PDF
                </button>
                <button onClick={reportCSV} className="btn-sm btn-ghost disabled:opacity-40" disabled={!report || report.tasks.length === 0}>
                  <FileSpreadsheet className="w-3.5 h-3.5 mr-1" /> CSV
                </button>
              </div>

              {!report ? (
                <Skeleton rows={2} />
              ) : report.tasks.length === 0 ? (
                <p className="text-sm text-earth-500">{tr('No events in that range.')}</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                    <ReportStat label={tr('Events')} value={report.totals.events} />
                    <ReportStat label={tr('Volunteers')} value={report.totals.volunteers} />
                    <ReportStat label={tr('Hours logged')} value={report.totals.hours} />
                    <ReportStat
                      label={tr('Attendance')}
                      value={report.totals.attendanceRate == null ? 'Not marked' : `${Math.round(report.totals.attendanceRate * 100)}%`}
                    />
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-earth-500">
                        <tr>
                          <th className="text-left py-2">{tr('Date')}</th>
                          <th className="text-left py-2">{tr('Event')}</th>
                          <th className="text-right py-2">{tr('Approved')}</th>
                          <th className="text-right py-2">{tr('Present')}</th>
                          <th className="text-right py-2">{tr('Hours')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.tasks.map((t) => (
                          <tr key={t.id} className="border-t border-white/10">
                            <td className="py-2 whitespace-nowrap">{String(t.date || '').slice(0, 10)}</td>
                            <td className="py-2">{t.title}{t.status === 'cancelled' && <span className="text-xs text-red-400"> · cancelled</span>}</td>
                            <td className="py-2 text-right">{t.approved}{t.guests > 0 && <span className="text-xs text-earth-500"> +{t.guests}</span>}</td>
                            <td className="py-2 text-right">{t.present}</td>
                            <td className="py-2 text-right">{t.hours}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </Card>}

        {view !== 'tasks' ? null : loading ? (
          <Card><Skeleton rows={2} /></Card>
        ) : tasks.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <p className="text-earth-500">{tr("You haven't posted any tasks yet.")}</p>
              {!showPostTask && !postingBlocked && (
                <button type="button" className="btn-primary mt-4" onClick={() => { restoreDraft(); setShowPostTask(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{tr('Post your first task')}</button>
              )}
            </div>
          </Card>
        ) : tasks.map((t) => {
          const filled = Number(t.slots_filled)
          const total = Number(t.slots_total)
          const shifts = Array.isArray(t.shifts) ? t.shifts : []
          const shiftById = new Map(shifts.map((sh) => [sh.id, sh]))
          // With shifts (#589), the roster is grouped by shift, in shift order.
          const shiftOrder = new Map(shifts.map((sh, i) => [sh.id, i]))
          const signups = shifts.length
            ? [...(t.signups || [])].sort((a, b) => (shiftOrder.get(a.shift_id) ?? 99) - (shiftOrder.get(b.shift_id) ?? 99))
            : (t.signups || [])
          const isExpanded = expanded === t.id
          return (
            <Card key={t.id} id={`task-${t.id}`} padded={false} className="p-4">
              <div
                className="flex items-start justify-between gap-4 cursor-pointer"
                onClick={() => setExpanded(isExpanded ? null : t.id)}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {t.title}
                    {t.is_cohost && <span className="ml-2 align-middle text-xs px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-300">{tr('Co-hosting')}</span>}
                  </p>
                  <p className="text-sm text-earth-400 mt-1">{t.description}</p>
                  <RescheduleBadge status={taskStatuses[t.id]} className="mt-1" />
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-earth-500">
                    {!(t.is_online && t.location === 'Online') && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {t.location}</span>}
                    <span className="flex items-center gap-1"><CalIcon className="w-3 h-3" /> {fmtDate(t.date)}{t.time ? ` · ${fmtClock(t.time)}` : ''}</span>
                    <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {filled}/{total} signed up</span>
                    {shifts.map((sh) => (
                      <span key={sh.id} className="flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5">
                        <Clock className="w-3 h-3" /> {shiftText(sh)}: {sh.filled}/{sh.slots}{sh.waitlist ? ` · ${sh.waitlist} waiting` : ''}
                      </span>
                    ))}
                    {t.rating_count > 0 && (
                      <span className="flex items-center gap-1 text-amber-400" title={tr('Average rating from volunteers who came')}>
                        ★ {Number(t.rating_avg).toFixed(1)} <span className="text-earth-500">({t.rating_count} {t.rating_count === 1 ? 'rating' : 'ratings'})</span>
                      </span>
                    )}
                  </div>
                  <TaskDetailBadges task={t} className="mt-2" />
                  {t.phone && (
                    <p className="text-xs text-earth-500 mt-1 flex items-center gap-1"><Phone className="w-3 h-3" /> {t.phone}</p>
                  )}
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${
                    t.status === 'open' ? 'bg-emerald-500/10 text-emerald-300'
                      : t.status === 'cancelled' ? 'bg-red-500/10 text-red-300'
                        : 'bg-earth-800 text-earth-400'
                  }`}>
                    {t.status}
                  </span>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-earth-400" /> : <ChevronDown className="w-4 h-4 text-earth-400" />}
                </div>
              </div>

              {t.status === 'cancelled' && t.cancelled_reason && (
                <p className="mt-2 text-xs text-red-300">Cancelled: {t.cancelled_reason}</p>
              )}

              {/* Volunteers' comments from their ratings — no names, by design. */}
              {t.rating_comments?.length > 0 && (
                <details className="mt-2 text-xs group">
                  <summary className="cursor-pointer text-earth-400 hover:text-earth-200 select-none">
                    {t.rating_comments.length === 1 ? '1 comment' : `${t.rating_comments.length} comments`} from volunteers
                  </summary>
                  <ul className="mt-2 space-y-2">
                    {t.rating_comments.map((c, i) => (
                      <li key={i} className="p-2 rounded-lg bg-earth-100 dark:bg-[#15211b]">
                        <p className="flex items-center gap-2 text-earth-500">
                          <span className="text-amber-400">{'★'.repeat(c.stars)}<span className="text-earth-600">{'★'.repeat(5 - c.stars)}</span></span>
                          <span>{fmtDate(c.date)}</span>
                        </p>
                        <p className="mt-1 text-earth-700 dark:text-earth-200 whitespace-pre-wrap break-words">{c.comment}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-earth-500">{tr('Comments are anonymous. If one breaks the rules, contact us from Help.')}</p>
                </details>
              )}

              <TaskQuestions task={t} organizer className="mt-2" />

              {isExpanded && (
                <div className="mt-4 pt-4 border-t border-white/10">
                  {/* Main actions stay in view; the rest sit under More (#1627). */}
                  <div className="flex flex-wrap items-center gap-2 mb-4">
                    {t.status !== 'cancelled' && !t.closed_out && (
                      <button onClick={() => setCheckinTask(t)} className="btn-sm btn-primary" disabled={actionBusy}>
                        <QrCode className="w-3.5 h-3.5 mr-1" /> {tr('Check-in QR')}
                      </button>
                    )}
                    {t.status !== 'cancelled' && !t.closed_out && <EventChatButton taskId={t.id} />}
                    {/* Live location on the event day (#1629). */}
                    {t.status !== 'cancelled' && !t.closed_out && !t.is_online && t.date === localToday() && (
                      <button onClick={() => setLocationsTask(t)} className="btn-sm btn-secondary" disabled={actionBusy}>
                        <MapPin className="w-3.5 h-3.5 mr-1" /> {tr('Where volunteers are')}
                      </button>
                    )}
                    {t.status === 'open' && (
                      <button onClick={() => setShareTask(t)} className="btn-sm btn-secondary" disabled={actionBusy}>
                        <Share2 className="w-3.5 h-3.5 mr-1" /> {tr('Share')}
                      </button>
                    )}
                    {!t.is_cohost && t.status !== 'cancelled' && (
                      <button onClick={() => (editingId === t.id ? setEditingId(null) : startEdit(t))} className="btn-sm btn-ghost" disabled={actionBusy}>
                        <Pencil className="w-3.5 h-3.5 mr-1" /> {editingId === t.id ? tr('Cancel edit') : tr('Edit')}
                      </button>
                    )}
                    {!t.is_cohost && t.status !== 'cancelled' && t.date < localToday() && !t.thanks_sent_at && (
                      <button
                        onClick={() => {
                          if (thankingId === t.id) { setThankingId(null); return }
                          setThankingId(t.id); setThanksDraft(defaultThanks(t.title)); setEditingId(null); setMessagingId(null); setCancellingId(null)
                        }}
                        className="btn-sm btn-ghost text-rose-300"
                        disabled={actionBusy}
                      >
                        <Heart className="w-3.5 h-3.5 mr-1" /> {tr('Send thank-you')}
                      </button>
                    )}
                    {!t.is_cohost && t.status === 'open' && <InvitePastVolunteers task={t} onDone={(m) => { setToastMsg(m); setToast(true) }} />}
                    <ActionMenu
                      disabled={actionBusy}
                      items={[
                        t.status !== 'cancelled' && !t.closed_out && !t.is_online && {
                          key: 'kiosk', icon: Tablet, label: tr('Kiosk'), onClick: () => setKioskTask(t),
                          title: tr('A tablet at the door: volunteers tap their name and enter the PIN from their approval email.'),
                        },
                        t.status !== 'cancelled' && !t.closed_out && {
                          key: 'sheet', icon: Printer, label: sheetBusyId === t.id ? tr('Preparing…') : tr('Sign-in sheet (PDF)'),
                          onClick: () => signInSheet(t), disabled: sheetBusyId === t.id,
                        },
                        t.status !== 'cancelled' && !t.closed_out && {
                          key: 'paper', icon: FileText, label: tr('Enter paper sheet'), onClick: () => setPaperFor(paperFor === t.id ? null : t.id),
                        },
                        t.status !== 'cancelled' && {
                          key: 'message', icon: Mail, label: tr('Message volunteers'),
                          onClick: () => { setMessagingId(messagingId === t.id ? null : t.id); setEditingId(null); setCancellingId(null) },
                        },
                        !t.is_cohost && t.status !== 'cancelled' && {
                          key: 'status', icon: t.status === 'open' ? Lock : Unlock,
                          label: t.status === 'open' ? tr('Close signups') : tr('Reopen signups'),
                          onClick: () => setTaskStatus(t.id, t.status === 'open' ? 'closed' : 'open'),
                        },
                        !t.is_cohost && { key: 'again', icon: Copy, label: tr('Post again'), onClick: () => postAgain(t) },
                        rescheduleOn && !t.is_cohost && t.status !== 'cancelled' && !t.closed_out && {
                          key: 'reschedule', icon: CalIcon, label: tr('Postpone or move'),
                          onClick: () => { setReschedulingId(reschedulingId === t.id ? null : t.id); setEditingId(null); setMessagingId(null); setCancellingId(null) },
                        },
                        !t.is_cohost && t.status !== 'cancelled' && {
                          key: 'cancel', icon: Ban, label: tr('Cancel event'), danger: true,
                          onClick: () => { setCancellingId(cancellingId === t.id ? null : t.id); setEditingId(null); setMessagingId(null) },
                        },
                      ]}
                    />
                  </div>
                  {paperFor === t.id && (
                    <PaperAttendance task={t} onClose={() => setPaperFor(null)} onSaved={(m) => { setPaperFor(null); setToastMsg(m); setToast(true); loadTasks() }} />
                  )}

                  <TaskCohosts
                    task={t}
                    userId={user?.id}
                    onLeft={() => { setExpanded(null); loadTasks(); loadStudents() }}
                    onMessage={(msg) => { setToastMsg(msg); setToast(true) }}
                  />

                  {t.status !== 'cancelled' && <TaskJobsPanel task={t} onMessage={(msg) => { setToastMsg(msg); setToast(true) }} />}

                  {t.thanks_sent_at && (
                    <p className="mb-4 text-xs text-rose-300 flex items-center gap-1">
                      <Heart className="w-3.5 h-3.5" aria-hidden="true" /> {tr('Thank-you sent on {date}', { date: fmtDate(t.thanks_sent_at) })}
                    </p>
                  )}

                  {thankingId === t.id && !t.thanks_sent_at && (
                    <div className="mb-4 p-3 rounded-xl border border-rose-500/30">
                      <label htmlFor={`thanks-${t.id}`} className="label text-xs">{tr('Thank the volunteers who came')}</label>
                      <textarea id={`thanks-${t.id}`} className="input" rows={3} maxLength={THANKS_MAX} value={thanksDraft} onChange={(e) => setThanksDraft(e.target.value)} />
                      <p className="text-xs text-earth-500 mt-1">
                        {tr('Goes to everyone marked present or checked in, as a notification and an email. You can send one per task.')}
                        {' '}<span className="tabular-nums">{thanksDraft.length}/{THANKS_MAX}</span>
                      </p>
                      <div className="flex gap-2 mt-2">
                        <button onClick={() => sendThanks(t.id)} className="btn-primary btn-sm" disabled={actionBusy || !thanksDraft.trim()}>
                          {actionBusy ? tr('Sending…') : tr('Send thank-you')}
                        </button>
                        <button onClick={() => setThankingId(null)} className="btn-sm btn-ghost" disabled={actionBusy}>{tr('Cancel')}</button>
                      </div>
                    </div>
                  )}

                  {editingId === t.id && editForm && (
                    <div className="mb-4 p-3 rounded-xl border border-white/10 space-y-2">
                      <input className="input" maxLength={200} value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} placeholder={`${tr('Task title')} *`} />
                      <textarea className="input" rows={2} maxLength={5000} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} placeholder="Description" />
                      <TaskPhotoPicker taskId={t.id} photoId={t.cover_photo_id} onSaved={(id) => setTasks((ts) => ts.map((x) => (x.id === t.id ? { ...x, cover_photo_id: id } : x)))} />
                      <OnlineToggle checked={editForm.isOnline} onChange={(isOnline) => setEditForm((f) => ({ ...f, isOnline, ...(isOnline || f.location !== 'Online' ? {} : { location: '' }) }))} />
                      {editForm.isOnline ? (
                        <>
                        <input className="input" maxLength={300} aria-label={tr('Where to join (optional)')} placeholder={tr('Where to join (optional), e.g. Zoom link sent after approval')} value={editForm.location === 'Online' ? '' : editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} />
                        <MeetingLinkField value={editForm.meetingUrl || ''} onChange={(meetingUrl) => setEditForm((f) => ({ ...f, meetingUrl }))} />
                        </>
                      ) : (
                        <LocationPicker
                          address={editForm.location}
                          lat={editForm.latitude}
                          lng={editForm.longitude}
                          placeholder="Location"
                          onChange={({ address, lat, lng }) => setEditForm((f) => ({ ...f, location: address, latitude: lat, longitude: lng }))}
                        />
                      )}
                      <select className="input" value={editForm.category} onChange={(e) => setEditForm({ ...editForm, category: e.target.value })} aria-label="Category">
                        <option value="">{tr('No category')}</option>
                        {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
                      </select>
                      <TaskDetailFields idPrefix={`edit-${t.id}`} value={editForm} onChange={(patch) => setEditForm((f) => ({ ...f, ...patch }))} />
                      <WaiverField id={`edit-${t.id}-waiver`} value={editForm.waiverText} onChange={(waiverText) => setEditForm((f) => ({ ...f, waiverText }))} hasSignups={(t.signup_summary?.total || (t.signups || []).length) > 0} />
                      <textarea className="input" rows={2} maxLength={2000} value={editForm.importantInfo} onChange={(e) => setEditForm({ ...editForm, importantInfo: e.target.value })} placeholder={tr('Important info — approved volunteers only')} />
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <input type="date" className="input" value={editForm.date} onChange={(e) => setEditForm({ ...editForm, date: e.target.value })} aria-label="Date" />
                        {!editForm.shifts && <input type="time" className="input" value={editForm.time} onChange={(e) => setEditForm({ ...editForm, time: e.target.value })} aria-label="Time" />}
                        {!editForm.shifts && <input type="number" min={1} className="input" value={editForm.slotsTotal} onChange={(e) => setEditForm({ ...editForm, slotsTotal: e.target.value })} aria-label={tr('Volunteers needed')} />}
                        <input type="tel" className="input" maxLength={30} value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} aria-label="Phone" />
                      </div>
                      {/* Shifts can be added only before anyone signs up (server/taskShifts.js). */}
                      {(editForm.shifts || !(t.signup_summary?.total || (t.signups || []).length)) && (
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" className="mt-1" checked={Boolean(editForm.shifts)} disabled={Boolean(editForm.shifts?.some((sh) => sh.filled > 0))} onChange={(e) => setEditForm((f) => ({ ...f, shifts: e.target.checked ? starterShifts(/^\d{2}:\d{2}$/.test(f.time) ? f.time : '') : null }))} />
                          <span>{tr('Split into shifts')}</span>
                        </label>
                      )}
                      {editForm.shifts && (
                        <ShiftsEditor idPrefix={`edit-${t.id}-shift`} value={editForm.shifts} onChange={(shifts) => setEditForm((f) => ({ ...f, shifts }))} />
                      )}
                      <button onClick={() => saveEdit(t.id)} className="btn-primary btn-sm" disabled={actionBusy}>
                        {actionBusy ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  )}

                  {messagingId === t.id && (
                    <div className="mb-4 p-3 rounded-xl border border-white/10">
                      <label htmlFor={`msg-${t.id}`} className="label text-xs">{tr('Message every approved volunteer')}</label>
                      <textarea id={`msg-${t.id}`} className="input" rows={3} maxLength={2000} value={messageDraft} onChange={(e) => setMessageDraft(e.target.value)} placeholder={tr('Bring gloves and water. Park at the back of the lot.')} />
                      <p className="text-xs text-earth-500 mt-1">{tr("Sent one message per person — volunteers never see each other's addresses.")}</p>
                      <button onClick={() => messageVolunteers(t.id)} className="btn-primary btn-sm mt-2" disabled={actionBusy || !messageDraft.trim()}>
                        {actionBusy ? 'Sending…' : 'Send'}
                      </button>
                    </div>
                  )}

                  {reschedulingId === t.id && (
                    <RescheduleForm
                      task={t}
                      onCancel={() => setReschedulingId(null)}
                      onDone={(m) => { setReschedulingId(null); setToastMsg(m); setToast(true); setStatusTick((n) => n + 1); loadTasks() }}
                    />
                  )}

                  {cancellingId === t.id && (
                    <div className="mb-4 p-3 rounded-xl border border-red-500/30">
                      <label htmlFor={`cancel-${t.id}`} className="label text-xs">{tr('Cancel this event')}</label>
                      <input id={`cancel-${t.id}`} className="input" maxLength={500} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={tr('Reason (optional) — included in the email')} />
                      <p className="text-xs text-earth-500 mt-1">{tr('Everyone signed up is emailed. Attendance already recorded is kept, and the event cannot be reopened.')}</p>
                      <div className="flex gap-2 mt-2">
                        <button onClick={() => cancelTask(t.id)} className="btn-sm bg-red-600 hover:bg-red-500 text-white rounded-lg px-3 py-1.5" disabled={actionBusy}>
                          {actionBusy ? 'Cancelling…' : 'Yes, cancel it'}
                        </button>
                        <button onClick={() => { setCancellingId(null); setCancelReason('') }} className="btn-sm btn-ghost" disabled={actionBusy}>{tr('Keep it')}</button>
                      </div>
                    </div>
                  )}

                  {!t.closed_out && (t.email_signups || []).length > 0 && (
                    // Signed up from the public page without an account.
                    <div className="space-y-2 mb-3">
                      <p className="text-xs font-medium text-earth-400 uppercase tracking-wider">{tr('Signed up without an account')}</p>
                      {t.email_signups.map((g) => (
                        <EmailSignupRow key={g.id} taskId={t.id} taskDate={t.date} signup={g} onSaved={loadTasks} />
                      ))}
                    </div>
                  )}
                  {t.closed_out ? (
                    // Signed off (#865): counts only, never who.
                    <p className="text-sm text-earth-500 text-center py-4">
                      {tr('Signed off · {came} came · {signed} signed', { came: Math.max(0, (t.signup_summary?.approved || 0) - (t.signup_summary?.absent || 0)), signed: t.signup_summary?.signed || 0 })}
                      {t.signup_summary?.absent ? ` · ${tr('{n} absent', { n: t.signup_summary.absent })}` : ''}
                      <span className="block text-xs mt-1">{tr("Volunteers' details are no longer shown.")}</span>
                    </p>
                  ) : signups.length === 0 ? (
                    (t.email_signups || []).length ? null : <p className="text-sm text-earth-500 text-center py-4">{tr('No one has signed up yet.')}</p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-earth-400 uppercase tracking-wider">{tr('Volunteers signed up')}</p>
                        <WaiverSummary signups={signups} />
                        {shifts.length > 0 && signups.some((s) => s.status === 'approved' && s.attendance_status !== 'absent' && shiftHours(shiftById.get(s.shift_id))) && (
                          <button
                            type="button"
                            className="btn-ghost btn-sm text-xs"
                            onClick={() => setBatchHours((h) => {
                              const next = { ...h }
                              for (const s of signups) {
                                const len = shiftHours(shiftById.get(s.shift_id))
                                if (s.status === 'approved' && s.attendance_status !== 'absent' && len && !next[s.id]) next[s.id] = String(len)
                              }
                              return next
                            })}
                          >
                            {tr('Fill in shift lengths')}
                          </button>
                        )}
                      </div>
                      {signups.map((s) => {
                        const isApproved = s.status === 'approved'
                        const isAbsent = s.attendance_status === 'absent'
                        return (
                          <div key={s.id} className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{s.name}</p>
                              <p className="text-xs text-earth-400 truncate">{s.email}</p>
                              {shiftById.get(s.shift_id) && <p className="text-xs text-sky-300 truncate">{shiftText(shiftById.get(s.shift_id))}</p>}
                              {s.came_with && <p className="text-xs text-brand-400 truncate">came with {s.came_with}</p>}
                              <LateBadge signup={s} />
                              {s.guest_count > 0 && <p className="text-xs text-brand-400 truncate">{guestSummary(s.guest_count, s.guest_names)}</p>}
                              {s.parent_coming_name && <p className="text-xs text-amber-400 truncate">{tr('Parent coming: {name}', { name: s.parent_coming_name })}</p>}
                              <WaiverStatus signup={s} />
                              {s.status === 'approved' && <p className="text-xs text-emerald-400 mt-0.5">{tr('Approved')}{s.walk_in ? ` · ${tr('Walk-in')}` : ''}</p>}
                              {s.status === 'rejected' && <p className="text-xs text-red-400 mt-0.5">{tr('Rejected')}</p>}
                              {s.status === 'pending' && <p className="text-xs text-amber-400 mt-0.5">{tr('Pending approval')}</p>}
                              {s.status === 'waitlisted' && (
                                <p className="text-xs text-sky-300 mt-0.5">
                                  Waitlist #{signups.filter((w) => w.status === 'waitlisted' && (w.shift_id || null) === (s.shift_id || null)).indexOf(s) + 1} · moves up when a spot opens
                                </p>
                              )}
                              {isApproved && s.attendance_status && (
                                <p className={`text-xs mt-0.5 capitalize ${s.attendance_status === 'present' ? 'text-emerald-400' : s.attendance_status === 'absent' ? 'text-red-400' : 'text-amber-400'}`}>
                                  Attendance: {s.attendance_status}
                                </p>
                              )}
                              {isApproved && s.missed_checkout ? (
                                <p className="text-xs text-amber-300 mt-0.5">
                                  Checked in at {clock(s.checked_in_at)} but didn&apos;t check out ·{' '}
                                  <button onClick={() => openLogForm(t.id, s.id, t.date)} className="underline hover:text-white">log their hours</button>
                                </p>
                              ) : isApproved && s.checked_in_at && (
                                <p className="text-xs text-earth-400 mt-0.5">
                                  QR: in {clock(s.checked_in_at)}{s.checked_out_at ? ` · out ${clock(s.checked_out_at)} · ${hoursLabel(qrHours(s))}` : ' · still here'}
                                </p>
                              )}
                            </div>
                            {isApproved && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="flex items-center gap-0.5" title={tr('Mark attendance')}>
                                  <button onClick={() => handleMarkAttendance(t.id, s.id, 'present')} className={`p-1 rounded-lg hover:bg-white/10 ${s.attendance_status === 'present' ? 'text-emerald-400' : 'text-earth-500'}`} title={tr('Present')}>
                                    <CheckCircle className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => handleMarkAttendance(t.id, s.id, 'absent')} className={`p-1 rounded-lg hover:bg-white/10 ${s.attendance_status === 'absent' ? 'text-red-400' : 'text-earth-500'}`} title={tr('Absent')}>
                                    <XCircle className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => handleMarkAttendance(t.id, s.id, 'excused')} className={`p-1 rounded-lg hover:bg-white/10 ${s.attendance_status === 'excused' ? 'text-amber-400' : 'text-earth-500'}`} title={tr('Excused')}>
                                    <MinusCircle className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                {s.task_log ? (
                                  <TaskLogHours
                                    log={s.task_log}
                                    canSign={['none', 'pending'].includes(s.task_log.status)}
                                    onSign={() => signOne(t.id, s.id, s.task_log.id)}
                                  />
                                ) : (
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0.5"
                                  className="input w-16 text-center text-xs py-1 disabled:opacity-40 disabled:cursor-not-allowed"
                                  placeholder={isAbsent ? 'absent' : qrHours(s) ? String(qrHours(s)) : (shiftHours(shiftById.get(s.shift_id)) ? String(shiftHours(shiftById.get(s.shift_id))) : 'hrs')}
                                  value={batchHours[s.id] || ''}
                                  onChange={(e) => setBatchHours((h) => ({ ...h, [s.id]: e.target.value }))}
                                  disabled={isAbsent}
                                  title={isAbsent ? 'Cannot log hours for a volunteer marked absent' : undefined}
                                />
                                )}
                                <button
                                  onClick={() => openLogForm(t.id, s.id, t.date)}
                                  className="text-xs text-earth-400 hover:text-white px-1.5 py-1 rounded-lg hover:bg-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                  title={isAbsent ? 'Cannot log hours for a volunteer marked absent' : 'Log specific hours'}
                                  disabled={isAbsent}
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                            {!isApproved && (
                              <div className="flex gap-1.5 shrink-0">
                                {s.status === 'pending' && (
                                  <>
                                    <button onClick={() => handleApprove(t.id, s.id)} className="btn-sm text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-2 py-1">
                                      <CheckCircle className="w-3 h-3 mr-1" /> {tr('Approve')}
                                    </button>
                                    <button onClick={() => handleReject(t.id, s.id)} className="btn-sm text-xs bg-red-600 hover:bg-red-500 text-white rounded-lg px-2 py-1">
                                      <XCircle className="w-3 h-3 mr-1" /> {tr('Reject')}
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                      {signups.some((s) => s.status === 'approved') && (
                        <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                          <input
                            type="date"
                            className="input text-xs flex-1"
                            value={batchDate}
                            onChange={(e) => setBatchDate(e.target.value)}
                            placeholder="Date"
                          />
                          <button
                            onClick={() => handleBatchLog(t.id, t.date)}
                            disabled={batchBusy}
                            className="btn-primary text-xs shrink-0"
                          >
                            <Send className="w-3 h-3 mr-1" />
                            {batchBusy ? 'Saving…' : 'Log all hours'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Card>
          )
        })}

        <div className={view === 'tasks' ? 'pt-2' : 'hidden'}>
          <p className="text-xs font-medium text-earth-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" /> {tr('Sign hours')}
          </p>
          {eventsToSign.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label={tr('Pick an event to sign')}>
              {eventsToSign.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  aria-pressed={signEventId === ev.id}
                  onClick={() => { setSelectedLogs({}); setBulk(null); setSigning(null); loadStudents(ev.id) }}
                  className={`btn-sm text-xs ${signEventId === ev.id ? 'btn-primary' : 'btn-ghost border border-white/10'}`}
                >
                  {ev.title} · {fmtDate(ev.date)} · {tr('{n} to sign', { n: ev.pending })}
                </button>
              ))}
            </div>
          )}
          {studentsLoading && students.length === 0 ? (
            <Card><Skeleton rows={2} /></Card>
          ) : eventsToSign.length === 0 ? (
            <Card><p className="text-center text-earth-500 py-8">{tr("Nothing to sign. Once an event's hours are all signed, its volunteers' details are no longer shown.")}</p></Card>
          ) : !signEventId ? (
            <Card><p className="text-center text-earth-500 py-8">{tr('Pick an event to sign its hours.')}</p></Card>
          ) : students.length === 0 ? (
            <Card><p className="text-center text-earth-500 py-8">{tr('Nothing left to sign for this event.')}</p></Card>
          ) : (
            <div className="space-y-3">
              {pendingLogs.length > 0 && (
                <Card padded={false} className="p-3" id="sign-pending">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 text-xs mr-auto cursor-pointer">
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-emerald-600"
                        checked={allPendingSelected}
                        onChange={toggleAllPending}
                        disabled={bulkBusy}
                      />
                      {tr('Select all pending ({n})', { n: pendingLogs.length })}
                    </label>
                    <button
                      disabled={selectedPending.length === 0 || bulkBusy}
                      onClick={() => { setSigning(null); setBulk({ status: 'approved', signature: '' }) }}
                      className="btn-sm text-xs bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg px-2 py-1"
                    >
                      <CheckCircle className="w-3 h-3 mr-1" /> {tr('Approve selected ({n})', { n: selectedPending.length })}
                    </button>
                    <button
                      disabled={selectedPending.length === 0 || bulkBusy}
                      onClick={() => { setSigning(null); setBulk({ status: 'rejected' }) }}
                      className="btn-sm text-xs bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-lg px-2 py-1"
                    >
                      <XCircle className="w-3 h-3 mr-1" /> {tr('Reject selected ({n})', { n: selectedPending.length })}
                    </button>
                  </div>
                  {bulk && selectedPending.length > 0 && (
                    <div className="mt-3 border-t border-white/10 pt-3">
                      {bulk.status === 'approved' ? (
                        <>
                          <p className="text-xs text-earth-400 mb-2">
                            {tr('Sign once to approve {n} entries. Your signature confirms each student did this work.', { n: selectedPending.length })}
                          </p>
                          <SignaturePad
                            value={bulk.signature}
                            onChange={(sig) => setBulk((cur) => (cur?.status === 'approved' ? { ...cur, signature: sig } : cur))}
                          />
                        </>
                      ) : (
                        <p className="text-xs text-earth-400">
                          {tr('Reject {n} entries? Each student will be told in their notifications.', { n: selectedPending.length })}
                        </p>
                      )}
                      <div className="flex gap-2 mt-2">
                        <button
                          disabled={bulkBusy || (bulk.status === 'approved' && !bulk.signature)}
                          onClick={handleBulkVerify}
                          className={`btn-sm text-xs ${bulk.status === 'approved' ? 'btn-primary' : 'btn-danger'}`}
                        >
                          {bulkBusy ? tr('Saving…') : bulk.status === 'approved' ? tr('Confirm approval') : tr('Confirm rejection')}
                        </button>
                        <button onClick={() => setBulk(null)} disabled={bulkBusy} className="btn-sm btn-ghost text-xs">{tr('Cancel')}</button>
                      </div>
                    </div>
                  )}
                </Card>
              )}
              {students.map((student) => (
                <Card key={student.id} padded={false} className="p-4">
                  <p className="text-sm font-medium">{student.name}</p>
                  {student.logs.length === 0 ? (
                    <p className="text-xs text-earth-500 mt-2">{tr('No logged hours yet.')}</p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {student.logs.map((log) => (
                        <div key={log.id} className="rounded-xl bg-white/5 p-2.5">
                        <div className="flex items-center gap-3">
                          {log.verification_status !== 'approved' && log.verification_status !== 'rejected' && (
                            <input
                              type="checkbox"
                              className="w-4 h-4 accent-emerald-600 shrink-0"
                              aria-label={tr('Select {activity} for {name}', { activity: log.activity || '', name: student.name || '' })}
                              checked={!!selectedLogs[log.id]}
                              onChange={() => toggleLog(student.id, log.id)}
                              disabled={bulkBusy}
                            />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium truncate">{log.activity} · {log.hours}h</p>
                            <p className="text-xs text-earth-500">{fmtDate(log.date)}</p>
                          </div>
                          {log.verification_status === 'approved' ? (
                            <span className="text-xs text-emerald-400 shrink-0">{tr('Signed & approved')}</span>
                          ) : log.verification_status === 'rejected' ? (
                            <span className="text-xs text-red-400 shrink-0">{tr('Rejected')}</span>
                          ) : signing?.logId === log.id ? null : (
                            <div className="flex gap-1.5 shrink-0">
                              <button onClick={() => setSigning({ logId: log.id, signature: '' })} className="btn-sm text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-2 py-1">
                                <CheckCircle className="w-3 h-3 mr-1" /> {tr('Sign & approve')}
                              </button>
                              <button onClick={() => handleVerifyLog(student.id, log.id, 'rejected')} className="btn-sm text-xs bg-red-600 hover:bg-red-500 text-white rounded-lg px-2 py-1">
                                <XCircle className="w-3 h-3 mr-1" /> {tr('Reject')}
                              </button>
                            </div>
                          )}
                        </div>
                        {signing?.logId === log.id && (
                          <div className="mt-3">
                            <p className="text-xs text-earth-400 mb-2">Sign to confirm {student.name} did this work.</p>
                            <SignaturePad
                              value={signing.signature}
                              onChange={(sig) => setSigning((cur) => (cur?.logId === log.id ? { ...cur, signature: sig } : cur))}
                            />
                            <div className="flex gap-2 mt-2">
                              <button
                                disabled={!signing.signature}
                                onClick={() => handleVerifyLog(student.id, log.id, 'approved', signing.signature)}
                                className="btn-sm btn-primary text-xs"
                              >
                                {tr('Confirm approval')}
                              </button>
                              <button onClick={() => setSigning(null)} className="btn-sm btn-ghost text-xs">{tr('Cancel')}</button>
                            </div>
                          </div>
                        )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      {showLogForm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowLogForm(false)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-4">{tr('Log hours for volunteer')}</h3>
            <form onSubmit={handleLogHours} className="space-y-3">
              <div>
                <label className="label">{tr('Hours')}</label>
                <input aria-label={tr('Hours')} type="number" step="0.5" min="0.5" className="input" placeholder="e.g. 2" value={logForm.hours} onChange={(e) => setLogForm({...logForm, hours: e.target.value})} required />
              </div>
              <div>
                <label className="label">{tr('Date')}</label>
                <input aria-label={tr('Date')} type="date" className="input" value={logForm.date} onChange={(e) => setLogForm({...logForm, date: e.target.value})} />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowLogForm(false)} className="btn-ghost flex-1">{tr('Cancel')}</button>
                <button type="submit" className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Log hours'}</button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {shareTask && <ShareEventModal task={shareTask} onClose={() => setShareTask(null)} />}
      {locationsTask && <VolunteerLocationsModal task={locationsTask} onClose={() => setLocationsTask(null)} />}
      {kioskTask && <KioskDevicesModal task={kioskTask} onClose={() => setKioskTask(null)} />}
      {checkinTask && <CheckinQrModal task={checkinTask} onClose={() => { setCheckinTask(null); loadTasks() }} />}
      <Toast open={toast} onClose={() => setToast(false)}>{toastMsg}</Toast>
    </AppLayout>
  )
}

function ReportStat({ label, value }) {
  return (
    <div className="rounded-xl bg-white/5 px-3 py-2">
      <div className="text-[0.6875rem] text-earth-400">{label}</div>
      <div className="font-semibold mt-0.5">{value}</div>
    </div>
  )
}

// Event waivers (#595): the organizer's own wording, optional.
function WaiverField({ id, value, onChange, hasSignups = false }) {
  const [open, setOpen] = useState(Boolean(value))
  if (!open) {
    return (
      <button type="button" className="btn-ghost btn-sm self-start" onClick={() => setOpen(true)}>
        <FileSignature className="w-4 h-4" /> {tr('Add a waiver volunteers must agree to')}
      </button>
    )
  }
  return (
    <div>
      <label className="label text-xs" htmlFor={id}>{tr('Waiver (optional)')}</label>
      <textarea id={id} className="input min-h-[120px] text-sm" maxLength={5000} value={value} onChange={(e) => onChange(e.target.value)} placeholder={tr("Paste your organization's waiver or release. Volunteers agree by typing their name; for anyone under 18, a parent or guardian agrees too.")} />
      <p className="text-xs text-earth-500 mt-1">
        VolunTrack shows this text and records who agreed and when. Use your organization&apos;s own wording.
        {hasSignups ? ' If you change it, people who already agreed show as agreeing to an earlier version.' : ''}
      </p>
    </div>
  )
}

const WAIVER_LABELS = {
  agreed: ['text-emerald-400', 'Waiver agreed'],
  waiting_parent: ['text-amber-300', 'Waiver: waiting for a parent'],
  old_version: ['text-amber-300', 'Waiver: agreed to an earlier version'],
  missing: ['text-red-400', 'Waiver not agreed'],
}

// Permission slips (#1839): how many still need the waiver signed, and who.
function WaiverSummary({ signups }) {
  const waiting = signups.filter((s) => s.waiver_status && s.waiver_status !== 'agreed' && !['rejected', 'parent_declined'].includes(s.status))
  if (!signups.some((s) => s.waiver_status)) return null
  if (waiting.length === 0) return <p className="text-xs text-emerald-400 flex items-center gap-1"><FileSignature className="w-3 h-3" />{' '}{tr('Every waiver is signed')}</p>
  return (
    <p className="text-xs text-amber-400 flex items-center gap-1" title={waiting.map((s) => s.name).join(', ')}>
      <FileSignature className="w-3 h-3" />{' '}{tr('{n} still need a signed waiver: {names}', { n: waiting.length, names: waiting.map((s) => s.name).join(', ') })}
    </p>
  )
}

function WaiverStatus({ signup: s }) {
  if (!s.waiver_status) return null
  const [className, label] = WAIVER_LABELS[s.waiver_status] || WAIVER_LABELS.missing
  const who = [s.waiver_name, s.waiver_parent_at && s.waiver_parent_name ? `parent: ${s.waiver_parent_name}` : null].filter(Boolean).join(' · ')
  return (
    <p className={`text-xs ${className} flex items-center gap-1`} title={s.waiver_at ? `Agreed ${new Date(s.waiver_at).toLocaleString()}` : undefined}>
      <FileSignature className="w-3 h-3 shrink-0" /> {label}{who ? ` (${who})` : ''}
    </p>
  )
}

// Someone who signed up without an account (public page). After the event the
// organizer gives their time in and time out, which emails them a certificate
// and a signed service record (PDF), both signed by the organizer and
// VolunTrack; or marks that they didn't come.
// Walk-ins without an account (#1199) checked in and out at the door, so their
// times are filled in from that, and their email (typed at the door) can be
// fixed, then the certificate sent again.
const hhmm = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
function EmailSignupRow({ taskId, taskDate, signup, onSaved }) {
  const [timeIn, setTimeIn] = useState(signup.time_in || hhmm(signup.checked_in_at))
  const [timeOut, setTimeOut] = useState(signup.time_out || hhmm(signup.checked_out_at))
  const [editEmail, setEditEmail] = useState(null)
  // The organizer signs the certificate and service record (#1207).
  const [sig, setSig] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const started = taskDate && taskDate <= new Date().toLocaleDateString('en-CA')
  const send = async (body) => {
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/email-signups/${encodeURIComponent(signup.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify(body),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save the hours.'))
      setMsg(d.absent ? tr('Marked as not there.')
        : d.alreadySent ? tr('Already sent for these times. Didn’t arrive? Press Send again.')
          : d.resent ? tr('Sent again to {email}. Ask them to check their spam folder too.', { email: signup.email })
            : tr('Saved. Their certificate is on its way to {email}.', { email: signup.email }))
      onSaved?.()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }
  const saveEmail = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/email-signups/${encodeURIComponent(signup.id)}/email`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ email: editEmail }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save the email.'))
      setEditEmail(null)
      onSaved?.()
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy(false)
    }
  }
  const canFixEmail = signup.walk_in
  // Already sent for the times on screen: the button sends it again instead.
  const sentForThese = Boolean(signup.certificate_sent_at && signup.time_in === timeIn && signup.time_out === timeOut)
  // A certificate sent before signing existed has no signature to reuse, so
  // Send again needs one drawn too.
  const needsSig = !sentForThese || !signup.signed
  return (
    <div className="rounded-xl bg-white/5 p-3 space-y-2">
      <div>
        <p className="text-sm font-medium truncate">{signup.name}</p>
        {editEmail != null ? (
          <form onSubmit={saveEmail} className="flex flex-wrap items-center gap-2 mt-1">
            <input type="email" required className="input flex-1 min-w-[12rem]" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} aria-label={tr('Email')} />
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>{tr('Save')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setEditEmail(null)}>{tr('Cancel')}</button>
          </form>
        ) : (
          <p className="text-xs text-earth-400 truncate">
            {signup.email}
            {canFixEmail && <button type="button" className="ml-2 underline hover:text-earth-200" onClick={() => setEditEmail(signup.email)}>{tr('Fix email')}</button>}
          </p>
        )}
        {signup.walk_in && (
          <p className="text-xs text-earth-300">
            {signup.checked_out_at
              ? tr('Walk-in · checked in {from} and out {to}', { from: fmtClock(hhmm(signup.checked_in_at)), to: fmtClock(hhmm(signup.checked_out_at)) })
              : signup.checked_in_at ? tr('Walk-in · checked in {from}, not out yet', { from: fmtClock(hhmm(signup.checked_in_at)) }) : tr('Walk-in')}
          </p>
        )}
        {signup.certificate_sent_at && !signup.absent && <p className="text-xs text-brand-400">{tr('Certificate sent for {n} hours', { n: Number(signup.hours) })}{signup.signed_by_name ? ` · ${tr('signed by {name}', { name: signup.signed_by_name })}` : ''}</p>}
        {signup.absent && <p className="text-xs text-amber-400">{tr('Didn’t come')}</p>}
      </div>
      {started && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-earth-400 flex items-center gap-1">{tr('Time in')}
            <input type="time" className="input w-28" value={timeIn} onChange={(e) => setTimeIn(e.target.value)} />
          </label>
          <label className="text-xs text-earth-400 flex items-center gap-1">{tr('Time out')}
            <input type="time" className="input w-28" value={timeOut} onChange={(e) => setTimeOut(e.target.value)} />
          </label>
          {sentForThese ? (
            <button type="button" className="btn-secondary btn-sm" disabled={busy || (needsSig && !sig)} onClick={() => send({ timeIn, timeOut, resend: true, ...(sig ? { signature: sig } : {}) })} title={needsSig && !sig ? tr('Sign below first') : undefined}>{tr('Send again')}</button>
          ) : (
            <button type="button" className="btn-primary btn-sm" disabled={busy || !timeIn || !timeOut || !sig} onClick={() => send({ timeIn, timeOut, signature: sig })} title={!sig ? tr('Sign below first') : undefined}>{tr('Save and send certificate')}</button>
          )}
          <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => send({ absent: true })}>{tr('Didn’t come')}</button>
        </div>
      )}
      {started && needsSig && (
        <div>
          <p className="text-xs text-earth-400 mb-1">{tr('Sign to confirm these hours. Your signature goes on their certificate and service record.')}</p>
          <SignaturePad value={sig} onChange={setSig} />
        </div>
      )}
      {msg && <p className="text-xs text-earth-300">{msg}</p>}
    </div>
  )
}
