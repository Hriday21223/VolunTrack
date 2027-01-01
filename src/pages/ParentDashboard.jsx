import LiquidHeart from '@/components/LiquidHeart.jsx'
import { useEffect, useState, useCallback, useMemo } from 'react'
import MentorChatCard from '@/components/MentorChatCard.jsx'
import PreviewStudentView from '@/components/PreviewStudentView.jsx'
import { Bell, Users, AlertTriangle, RefreshCw, Mail, Download, FileSpreadsheet, Calendar as CalIcon, CalendarClock, MapPin, CheckCircle2, Undo2, Search, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import ProgressBar from '@/components/ProgressBar.jsx'
import VerificationBadge from '@/components/VerificationBadge.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import AnnouncementBanner from '@/components/AnnouncementBanner.jsx'
import InstallAppCard from '@/components/InstallAppCard.jsx'
import EmergencyContactCard from '@/components/EmergencyContactCard.jsx'
import { CarpoolBoard } from '@/components/EventExtras.jsx'
import { ParentWeeklyGoal } from '@/components/WeeklyFamilyGoal.jsx'
import { fmtClock, fmtDate, fmtHours, fromNow } from '@/utils/date.js'
import { goalPace, paceSummary, paceStanding } from '@/lib/pace.js'
import { gradeOptionLabel, isYoungGrade } from '@policy'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import { exportLogsCSV } from '@/lib/export.js'
import { filterChildLogs } from '@/lib/parentReports.js'
import { useFamilyData } from '@/lib/useFamilyData.js'
import ReportPdfConfirm from '@/components/ReportPdfConfirm.jsx'
import { countedLogs } from '@/lib/achievements.js'
import { format } from 'date-fns'
import { tr } from '@/lib/i18n.js'

import CalendarFeedCard from '@/components/CalendarFeedCard.jsx'
import LeaveFamilyCode from '@/components/LeaveFamilyCode.jsx'
import ChildAccountHelp from '@/components/ChildAccountHelp.jsx'
import MakeChildAccount from '@/components/MakeChildAccount.jsx'
import { useQueryParam, useSetQuery, scrollToWhenReady } from '@/lib/useQueryParam.js'
import DisabledHint from '@/components/DisabledHint.jsx'
import EventChatButton from '@/components/EventChatButton.jsx'
import ChildLocation from '@/components/ChildLocation.jsx'
import { ChildShoutouts } from '@/components/extras/OrganizerExtras.jsx'
import { usePullRefresh } from '@/lib/pullRefresh.js'
const apiUrl = import.meta.env.VITE_API_URL || '/api'

// family-link and child-card render in mutually exclusive branches (no
// children linked yet vs. at least one linked) — only one is ever on the
// page at a time, so the tour must show whichever one currently applies.
const PARENT_TOUR_STEP_NO_CHILDREN = { selector: '[data-tour="family-link"]', title: 'Link a child', description: 'Ask your child for a link code from their Settings → Family section, then enter it here to see their hours.' }
const PARENT_TOUR_STEP_NOTICES = { selector: '[data-tour="parent-notices"]', title: tr('Event check-in notices'), description: tr('Get a notice when your child checks in and out of a volunteer event, with their hours. Turn it off here any time.') }
const PARENT_TOUR_STEP_WHATS_NEW = { selector: '[data-tour="nav-whats-new"], [data-tour="nav-more"]', title: tr("What's new"), description: tr('New features show up here, with a dot when there is something you haven\'t seen.') }
const PARENT_TOUR_STEP_HAS_CHILDREN = { selector: '[data-tour="child-card"]', title: "Your child's hours", description: 'Each linked child gets a card showing progress toward their school’s requirement, plus every session they’ve logged.' }

// How many entries a card shows before asking to be expanded. A year of
// weekly volunteering is fifty rows, which buries everything under it.
const ROWS_BEFORE_FOLD = 8

const PACE_TONE = {
  behind: 'text-amber-600 dark:text-amber-400',
  overdue: 'text-red-600 dark:text-red-400',
  ahead: 'text-brand-600 dark:text-brand-400',
  'on-track': 'text-earth-500 dark:text-earth-400',
}

const paceHours = (h) => (h < 1 ? `${Math.round(h * 60)}m` : `${Math.round(h * 10) / 10}h`)

// Logs carry a date with no time, and fromNow() reads that as midnight UTC —
// an entry made a minute ago showed as "about 18 hours ago".
function dayFromNow(dateStr) {
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const now = new Date()
  if (dateStr === ymd(now)) return 'Today'
  if (dateStr === ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday'
  return fromNow(dateStr)
}

export default function ParentDashboard() {
  const { children, loading, error, reload: loadData } = useFamilyData()
  const [linkedChild] = useQueryParam('child')
  useEffect(() => (loading ? undefined : scrollToWhenReady(linkedChild && `child-${linkedChild}`)), [loading]) // eslint-disable-line react-hooks/exhaustive-deps -- once, when the list first shows
  const [digest, setDigest] = useState(null)
  const [digestBusy, setDigestBusy] = useState(false)

  const loadDigest = useCallback(async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/parent/digest-preference`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) setDigest(await res.json())
    } catch {
      // The weekly email is a nicety — a backend that can't answer for it
      // shouldn't take the hours table down with it.
    }
  }, [])

  useEffect(() => { loadDigest() }, [loadDigest])
  // Pull to refresh in the apps (#1822).
  usePullRefresh(() => Promise.all([loadData({ quiet: true }), loadDigest()]))

  // body: { enabled } (weekly email), { attendanceAlerts } (#691) or { alerts: { approved | rejected | deadline } } (#1794).
  const setDigestEnabled = async (body) => {
    setDigestBusy(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/parent/digest-preference`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(typeof body === 'boolean' ? { enabled: body } : body),
      })
      if (res.ok) setDigest(await res.json())
    } catch {
      // leave the switch as it was
    } finally { setDigestBusy(false) }
  }

  return (
    <AppLayout title={tr('Family dashboard')} subtitle={tr('Your children\'s volunteer hours')}>
      {!loading && !error && (
        <SpotlightTour
          storageKey="voluntrack:tour-seen:parent"
          steps={[children.length === 0 ? PARENT_TOUR_STEP_NO_CHILDREN : PARENT_TOUR_STEP_HAS_CHILDREN, PARENT_TOUR_STEP_NOTICES, PARENT_TOUR_STEP_WHATS_NEW]}
        />
      )}

      <AnnouncementBanner />
      <InstallAppCard />
      <PreviewStudentView who="child" />

      <TaskApprovals onDecided={loadData} />
      <MentorChatCard />

      {loading ? (
        <Card><p className="text-center text-earth-400 py-8">{tr('Loading…')}</p></Card>
      ) : error ? (
        <Card>
          <div className="text-center py-10">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-amber-500" />
            <p className="font-medium text-earth-900 dark:text-earth-100">{tr('Could not load your children\'s hours')}</p>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{tr('The server did not answer. Your child\'s hours are safe — this page just could not fetch them.')}</p>
            <button onClick={loadData} className="btn-primary inline-flex items-center gap-2 mt-4">
              <RefreshCw className="w-4 h-4" />{' '}{tr('Try again')}
            </button>
          </div>
        </Card>
      ) : children.length === 0 ? (
        <Card data-tour="family-link">
          <div className="text-center py-10">
            <Users className="w-10 h-10 mx-auto mb-3 text-earth-400" />
            <h3 className="font-display font-semibold mb-2">{tr('Get started')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 max-w-md mx-auto">
              {tr('Ask your child for their link code — they\'ll find it in Settings → Family — then enter it to follow their hours.')}
            </p>
            <Link to="/settings" className="btn-primary inline-flex mt-4">{tr('Enter a link code')}</Link>
            <div className="max-w-md mx-auto mt-6"><MakeChildAccount onCreated={() => loadData({ quiet: true })} /></div>
          </div>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <Link to={linkedChild ? `/parent/calendar?child=${encodeURIComponent(linkedChild)}` : '/parent/calendar'} className="btn-ghost btn-sm inline-flex items-center gap-1.5">
              <CalIcon className="w-4 h-4" />{' '}{tr('Family calendar')}
            </Link>
            <Link to={linkedChild ? `/parent/reports?child=${encodeURIComponent(linkedChild)}` : '/parent/reports'} className="btn-ghost btn-sm inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4" />{' '}{tr('Reports')}
            </Link>
          </div>
          {children.map((child) => (
            <div key={child.id} id={`child-${child.id}`} className="space-y-3">
              <ChildCard child={child} owner={linkedChild ? linkedChild === child.id : children.length === 1} highlight={linkedChild === child.id && children.length > 1} />
              <EmergencyContactCard child={child} />
            </div>
          ))}

          <CarpoolBoard />
          <MakeChildAccount onCreated={() => loadData({ quiet: true })} />
          <CalendarFeedCard parent />
          {digest && <NotificationChoices digest={digest} busy={digestBusy} onChange={setDigestEnabled} />}
        </div>
      )}
    </AppLayout>
  )
}

// Notification choices (#1794): the weekly email, check-in notices and each
// child alert the server sends (approved, sent back, deadline). Alerts land in
// the bell and, where push is on (Settings → Notifications, Family), on the
// phone; turning one off here stops both.
function NotificationChoices({ digest, busy, onChange }) {
  const alerts = digest.alerts || { approved: true, rejected: true, deadline: true }
  const rows = [
    {
      key: 'weekly', icon: Mail, title: tr('Weekly progress email'), on: digest.enabled,
      help: tr('Every Monday, a summary of what your children logged last week.'),
      extra: digest.emailConfigured === false ? tr('Email is not configured on this server right now.') : '',
      body: { enabled: !digest.enabled },
    },
    {
      key: 'approved', icon: CheckCircle2, title: tr('Hours approved'), on: alerts.approved,
      help: tr('A notification when a school or supervisor approves your child’s hours.'),
      body: { alerts: { approved: !alerts.approved } },
    },
    {
      key: 'rejected', icon: Undo2, title: tr('Hours sent back'), on: alerts.rejected,
      help: tr('A notification when your child’s hours are sent back to fix.'),
      body: { alerts: { rejected: !alerts.rejected } },
    },
    {
      key: 'deadline', icon: CalendarClock, title: tr('Deadline coming up'), on: alerts.deadline,
      help: tr('A reminder 30, 14 and 3 days before the school’s deadline if your child is still short.'),
      body: { alerts: { deadline: !alerts.deadline } },
    },
    {
      key: 'attendance', icon: Bell, title: tr('Event check-in notices'), on: digest.attendanceAlerts !== false, tour: 'parent-notices',
      help: tr('A notification when your child checks in or out of a volunteer event, with their hours.'),
      body: { attendanceAlerts: digest.attendanceAlerts === false },
    },
  ]
  return (
    <Card>
      <h3 className="font-display font-semibold mb-1">{tr('Notification choices')}</h3>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-3">
        {tr('Pick what you hear about. Notices show in the bell, and on your phone if push is on.')}{' '}
        <Link to="/settings?section=notifications" className="text-brand-600 dark:text-brand-400 hover:underline">{tr('Phone and browser push')}</Link>
      </p>
      <ul className="divide-y divide-earth-100 dark:divide-white/10">
        {rows.map((r) => (
          <li key={r.key} data-tour={r.tour} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <r.icon className="w-4 h-4 mt-1 text-brand-600 shrink-0" />
              <div className="min-w-0">
                <h4 className="font-display font-semibold text-sm">{r.title}</h4>
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
                  {r.on ? r.help : tr('Turned off. You can switch it back on at any time.')}
                  {r.extra && <>{' '}{r.extra}</>}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={r.on}
              aria-label={r.title}
              onClick={() => onChange(r.body)}
              disabled={busy}
              className={`btn-sm shrink-0 ${r.on ? 'btn-ghost' : 'btn-primary'} disabled:opacity-50`}
            >
              {r.on ? tr('Turn off') : tr('Turn on')}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

// /parent?child=<id>&from=…&to=…&category=…&q=…&status=… (#1298, #1794): the
// child the address names (or the only one) keeps its filters there, so a
// reload or a shared link shows the same entries; changing another child's
// filters moves it there.
function ChildCard({ child, owner = false, highlight = false }) {
  const [qFrom] = useQueryParam('from')
  const [qTo] = useQueryParam('to')
  const [qCategory] = useQueryParam('category')
  const [qSearch] = useQueryParam('q')
  const [qStatus] = useQueryParam('status')
  const setQuery = useSetQuery()
  const from = owner ? qFrom : ''
  const to = owner ? qTo : ''
  const category = owner ? qCategory : ''
  const search = owner ? qSearch : ''
  const status = owner ? qStatus : ''
  const keep = (changed) => setQuery({ child: child.id, from, to, category, q: search, status, ...changed })
  const setFrom = (v) => keep({ from: v })
  const setTo = (v) => keep({ to: v })
  const setCategory = (v) => keep({ category: v })
  const setSearch = (v) => keep({ q: v })
  const setStatus = (v) => keep({ status: v })
  const [showAll, setShowAll] = useState(false)
  const [confirmPdf, setConfirmPdf] = useState(false)

  const logs = useMemo(
    () => [...(child.logs || [])].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [child.logs],
  )

  // The filters drive the table *and* the exports, so what a parent hands to a
  // scholarship office is exactly what they were looking at.
  const filtered = useMemo(
    () => filterChildLogs(logs, { from, to, category, q: search, status }),
    [logs, from, to, category, search, status],
  )

  const stats = useMemo(() => {
    const sum = (rows) => rows.reduce((s, l) => s + (Number(l.hours) || 0), 0)
    const now = new Date()
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const today = format(now, 'yyyy-MM-dd')
    // A log can carry a future date — a shift entered ahead of time, or a
    // typo. It is still their total, but it is not something they did this
    // month and it is certainly not when they last volunteered.
    const past = logs.filter((l) => String(l.date || '') <= today)
    // Rejected hours are listed but never counted, same as the school's total.
    const counted = countedLogs(logs)
    return {
      total: sum(counted),
      filtered: sum(countedLogs(filtered)),
      thisMonth: sum(counted.filter((l) => String(l.date || '').slice(0, 7) === monthKey)),
      approved: sum(logs.filter((l) => l.verification_status === 'approved')),
      pending: sum(logs.filter((l) => !l.verification_status || l.verification_status === 'pending')),
      rejected: logs.filter((l) => l.verification_status === 'rejected').length,
      lastDate: past[0]?.date || null,
    }
  }, [logs, filtered])

  const requirement = child.requirement
  const pace = useMemo(() => goalPace({
    target: requirement?.goalHours,
    total: stats.total,
    deadline: requirement?.deadline,
    logs: countedLogs(logs),
  }), [requirement?.goalHours, requirement?.deadline, stats.total, logs])

  // A parent sees only hours logged from the day they linked (#298), so every
  // number here is "since you linked" — say so, or a new link reads as 0 (#901).
  // Unless the child shared their earlier hours too (#905).
  const linkedOn = child.linkedAt && !child.historyShared ? fmtDate(format(new Date(child.linkedAt), 'yyyy-MM-dd')) : null
  const firstName = String(child.name || '').split(/\s+/)[0] || child.name

  const visible = showAll ? filtered : filtered.slice(0, ROWS_BEFORE_FOLD)
  const filtering = Boolean(from || to || category || search || status)

  const exportCsv = () => exportLogsCSV(filtered)

  return (
    <Card data-tour="child-card" className={highlight ? 'ring-2 ring-brand-500' : ''}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-brand-400 to-brand-600 grid place-items-center text-white font-bold" aria-hidden="true">
            {child.avatar ? <img src={child.avatar} alt="" className="w-full h-full object-cover" /> : (String(child.name || '').trim()[0]?.toUpperCase() || '?')}
          </div>
          <div className="min-w-0">
          <h3 className="font-display font-semibold">{child.name}</h3>
          <p className="text-xs text-earth-400">
            {child.username ? tr('Username: {name}', { name: child.username }) : child.email}
            {child.grade && <> · {gradeOptionLabel(child.grade)}</>}
          </p>
        </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-medium text-brand-600">{fmtHours(stats.total)} total</div>
          {linkedOn && <div className="text-xs text-earth-400">{tr('since you linked on {date}', { date: linkedOn })}</div>}
        </div>
      </div>

      <ParentWeeklyGoal child={child} />
      {/* No leave code while the link is locked (under 13, #1103). */}
      {!child.lockedUntil && <LeaveFamilyCode child={child} />}
      <ChildAccountHelp child={child} />

      {requirement?.goalHours != null && (
        <div className="mb-4 p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25]">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
            <p className="text-sm font-medium">
              {requirement.schoolName ? `${requirement.schoolName} requires` : tr('School requirement')} {fmtHours(requirement.goalHours)}
              {requirement.deadline && <span className="text-earth-500 dark:text-earth-400"> by {fmtDate(requirement.deadline)}</span>}
            </p>
            <p className="text-sm font-medium">
              {stats.total >= requirement.goalHours
                ? <span className="text-brand-600">{tr('Requirement met')}</span>
                : `${fmtHours(requirement.goalHours - stats.total)} to go`}
            </p>
          </div>
          <ProgressBar value={stats.total} target={requirement.goalHours} />
          {pace.hasDeadline && !pace.met && (
            <p className={`text-xs mt-2 ${PACE_TONE[pace.status] || 'text-earth-500'}`}>
              {paceSummary(pace, { formatHours: paceHours })}
              {paceStanding(pace, { formatHours: paceHours }) && ` · ${paceStanding(pace, { formatHours: paceHours })}`}
            </p>
          )}
          {requirement.note && <p className="text-xs text-earth-400 mt-1">{requirement.note}</p>}
          {linkedOn && (
            <p className="text-xs text-earth-400 mt-1">
              {tr('Hours from before {date} stay private to {name}. You see what they log from the day you linked.', { date: linkedOn, name: firstName })}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <Stat label={tr('This month')} value={fmtHours(stats.thisMonth)} />
        <Stat label={tr('Last logged')} value={stats.lastDate ? dayFromNow(stats.lastDate) : tr('None yet')} />
        <Stat label={tr('Approved')} value={fmtHours(stats.approved)} />
        <Stat
          label={tr('Awaiting review')}
          value={fmtHours(stats.pending)}
          tone={stats.pending > 0 ? 'amber' : undefined}
        />
      </div>

      {stats.rejected > 0 && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mb-3 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          {stats.rejected === 1
            ? tr('1 entry was rejected — your child can edit and resubmit it.')
            : tr('{n} entries were rejected — your child can edit and resubmit them.', { n: stats.rejected })}
        </p>
      )}

      <ChildLocation childId={child.id} childName={firstName} />
      <ChildTasks tasks={child.tasks} />
      <ChildShoutouts childId={child.id} />

      {logs.length === 0 ? (
        <p className="text-sm text-earth-500 dark:text-earth-400">{linkedOn ? tr('No hours logged since you linked on {date}.', { date: linkedOn }) : tr('No hours logged yet.')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2 mb-3">
            <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[180px]">
              <label htmlFor={`q-${child.id}`} className="block text-[0.6875rem] text-earth-400 mb-1">{tr('Search')}</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-earth-400 pointer-events-none" aria-hidden="true" />
                <input id={`q-${child.id}`} type="search" className="input pl-8 w-full" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr('Activity, place or note')} maxLength={100} />
              </div>
            </div>
            <div>
              <label htmlFor={`from-${child.id}`} className="block text-[0.6875rem] text-earth-400 mb-1">{tr('From')}</label>
              <input id={`from-${child.id}`} type="date" className="input w-[145px]" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`to-${child.id}`} className="block text-[0.6875rem] text-earth-400 mb-1">{tr('To')}</label>
              <input id={`to-${child.id}`} type="date" className="input w-[145px]" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`cat-${child.id}`} className="block text-[0.6875rem] text-earth-400 mb-1">{tr('Category')}</label>
              <select id={`cat-${child.id}`} className="input w-[170px]" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">{tr('All categories')}</option>
                {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`status-${child.id}`} className="block text-[0.6875rem] text-earth-400 mb-1">{tr('Status')}</label>
              <select id={`status-${child.id}`} className="input w-[150px]" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">{tr('Any status')}</option>
                <option value="approved">{tr('Approved')}</option>
                <option value="pending">{tr('Awaiting review')}</option>
                <option value="rejected">{tr('Sent back')}</option>
              </select>
            </div>
            {filtering && (
              <button onClick={() => keep({ from: '', to: '', category: '', q: '', status: '' })} className="btn-sm btn-ghost">{tr('Clear')}</button>
            )}
            <div className="flex-1" />
            <button onClick={() => setConfirmPdf(true)} disabled={filtered.length === 0} className="btn-sm btn-ghost disabled:opacity-40" data-no-success>
              <Download className="w-3.5 h-3.5 mr-1" /> PDF
            </button>
            <button onClick={exportCsv} disabled={filtered.length === 0} className="btn-sm btn-ghost disabled:opacity-40">
              <FileSpreadsheet className="w-3.5 h-3.5 mr-1" /> CSV
            </button>
          </div>
          {confirmPdf && <ReportPdfConfirm child={child} logs={filtered} from={from} to={to} onClose={() => setConfirmPdf(false)} />}
          <DisabledHint when={filtered.length === 0} className="mb-2 -mt-1">{tr('No hours match these filters, so there is nothing to download yet.')}</DisabledHint>

          <p className="text-xs text-earth-400 mb-2 flex items-center gap-1.5">
            <CalIcon className="w-3.5 h-3.5 shrink-0" />
            {filtered.length === logs.length
              ? `${logs.length} ${logs.length === 1 ? 'session' : 'sessions'}, ${fmtHours(stats.total)}`
              : `${filtered.length} of ${logs.length} sessions, ${fmtHours(stats.filtered)}`}
          </p>

          {filtered.length === 0 ? (
            <p className="text-sm text-earth-500 dark:text-earth-400">{tr('No sessions match those filters.')}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-earth-500 dark:text-earth-400">
                    <tr>
                      <th className="text-left py-2">{tr('Date')}</th>
                      <th className="text-left py-2">{tr('Activity')}</th>
                      <th className="text-left py-2">{tr('Status')}</th>
                      <th className="text-right py-2">{tr('Hours')}</th>
                      <th className="py-2"><span className="sr-only">{tr('Cheer')}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((l) => (
                      <tr key={l.id} className="border-t border-earth-100 dark:border-[#1f2e25]">
                        <td className="py-2 whitespace-nowrap">{fmtDate(l.date)}</td>
                        <td className="py-2">{l.activity || '—'}</td>
                        <td className="py-2">
                          <VerificationBadge status={l.verification_status} bySchool={l.reviewedBySchool} />
                          {isYoungGrade(child.grade) && <ParentConfirm log={l} />}
                        </td>
                        <td className="py-2 text-right font-medium">{fmtHours(Number(l.hours) || 0)}</td>
                        <td className="py-2 pl-3 text-right"><CheerButton log={l} childName={child.name} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filtered.length > ROWS_BEFORE_FOLD && (
                <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-xs text-brand-600 hover:underline">
                  {showAll ? tr('Show fewer') : tr('Show all {n} sessions', { n: filtered.length })}
                </button>
              )}
            </>
          )}
        </>
      )}
    </Card>
  )
}

// K–5 (#677): a parent confirms an unconfirmed entry with their typed name.
// It shows beside the entry for the school; it isn't an approval.
function ParentConfirm({ log }) {
  const [done, setDone] = useState(log.parentConfirmedName || '')
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (done) return <p className="text-xs text-sky-600 dark:text-sky-300 mt-1">{tr('You confirmed: {name}', { name: done })}</p>
  if (!['none', 'pending'].includes(log.verification_status)) return null
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${apiUrl}/parent/confirm/${encodeURIComponent(log.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ name }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not confirm that entry.'))
      setDone(d.parentConfirmedName || name)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="block text-xs text-brand-600 dark:text-brand-400 hover:underline mt-1">{tr('Confirm these hours')}</button>
  }
  return (
    <form onSubmit={submit} className="mt-1 space-y-1">
      <p className="text-xs text-earth-500">{tr('I was there or know my child did this. Type your full name:')}</p>
      <div className="flex gap-1">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="input py-1 px-2 text-xs w-36" aria-label={tr('Your full name')} placeholder={tr('Your full name')} />
        <button type="submit" disabled={busy || name.trim().length < 2} className="btn-primary btn-sm text-xs">{tr('Confirm')}</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </form>
  )
}

// "Proud of you" on one entry (#514): the child gets a bell notification.
// Once per entry; the server ignores a repeat. Optimistic (#861): it shows
// "Sent" straight away and only goes back to the button if the server says no.
function CheerButton({ log, childName }) {
  const [state, setState] = useState(log.cheeredByMe ? 'done' : 'idle')
  const [failed, setFailed] = useState(false)
  // Only the tap that just happened plays the fill, not ones from before.
  const [justCheered, setJustCheered] = useState(false)
  const first = String(childName || '').trim().split(/\s+/)[0] || 'them'
  const cheer = async () => {
    setJustCheered(true)
    setState('done')
    setFailed(false)
    let ok = false
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/parent/cheer/${encodeURIComponent(log.id)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      ok = res.ok
    } catch { /* treated as a failure below */ }
    if (!ok) { setState('idle'); setFailed(true) }
  }
  if (state === 'done') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-brand-600 dark:text-brand-400 whitespace-nowrap" title={`${first} got your cheer`}>
        <LiquidHeart filled animate={justCheered} />{tr('Sent')}
      </span>
    )
  }
  return (
    <>
    {failed && <span role="alert" className="block ml-auto max-w-[8rem] text-right whitespace-normal leading-tight text-[0.6875rem] text-red-500 mb-1">{tr('Something went wrong. Try again.')}</span>}
    <button
      type="button"
      onClick={cheer}
      className="text-xs font-medium px-2 py-1 rounded-full border border-earth-200 dark:border-earth-700 hover:bg-brand-50 dark:hover:bg-brand-900/20 whitespace-nowrap"
      title={`Tell ${first} you're proud of them`}
    >
      <span className="inline-flex items-center gap-1"><LiquidHeart />{tr('Proud of you')}</span>
    </button>
    </>
  )
}

const TASK_STATUS_TONE = {
  approved: 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300',
  pending: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300',
  waitlisted: 'bg-earth-100 text-earth-600 dark:bg-[#1f2e25] dark:text-earth-300',
  parent_pending: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300',
}

function taskStatusLabel(t) {
  if (t.checkedOutAt) return 'Checked out'
  if (t.checkedInAt) return 'Checked in'
  if (t.status === 'approved') return 'Approved'
  if (t.status === 'waitlisted') return t.waitlistPosition ? `Waitlist #${t.waitlistPosition}` : 'On the waitlist'
  if (t.status === 'parent_pending') return 'Waiting for your OK'
  return 'Waiting for approval'
}

const TASKS_BEFORE_FOLD = 5

function localToday() {
  return format(new Date(), 'yyyy-MM-dd')
}

// The volunteer tasks a child signed up for on Opportunities. The server
// counts "upcoming" from yesterday in UTC, so re-split on this device's date.
// A task checked out of today is finished, so it's recent, not upcoming.
function ChildTasks({ tasks }) {
  const [showAll, setShowAll] = useState(false)
  const { upcoming, recent } = useMemo(() => {
    if (!tasks) return { upcoming: [], recent: [] }
    const today = localToday()
    const all = [...(tasks.upcoming || []), ...(tasks.recent || [])]
    const done = (t) => t.date < today || Boolean(t.checkedOutAt)
    return {
      upcoming: all.filter((t) => !done(t)),
      recent: all.filter(done)
        .sort((a, b) => b.date.localeCompare(a.date) || String(b.checkedOutAt || '').localeCompare(String(a.checkedOutAt || '')))
        .slice(0, 3),
    }
  }, [tasks])

  return (
    <div className="mb-4 p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25]">
      <h4 className="text-sm font-medium flex items-center gap-1.5 mb-2">
        <CalendarClock className="w-4 h-4 text-brand-600 shrink-0" />{' '}{tr('Upcoming tasks')}
      </h4>
      {tasks == null ? (
        <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Could not load their volunteer tasks right now.')}</p>
      ) : upcoming.length === 0 ? (
        <p className="text-sm text-earth-500 dark:text-earth-400">{tr('No upcoming tasks.')}</p>
      ) : (
        <ul className="divide-y divide-earth-100 dark:divide-[#1f2e25]">
          {(showAll ? upcoming : upcoming.slice(0, TASKS_BEFORE_FOLD)).map((t) => <TaskRow key={t.signupId} task={t} />)}
        </ul>
      )}
      {upcoming.length > TASKS_BEFORE_FOLD && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-2 text-xs text-brand-600 hover:underline">
          {showAll ? tr('Show fewer') : tr('Show all {n} upcoming tasks', { n: upcoming.length })}
        </button>
      )}
      {recent.length > 0 && (
        <>
          <p className="text-[0.6875rem] text-earth-400 mt-3 mb-1">{tr('Recently')}</p>
          <ul className="divide-y divide-earth-100 dark:divide-[#1f2e25] opacity-80">
            {recent.map((t) => <TaskRow key={t.signupId} task={t} />)}
          </ul>
        </>
      )}
    </div>
  )
}

function TaskRow({ task }) {
  const tone = task.checkedInAt || task.checkedOutAt ? TASK_STATUS_TONE.approved : TASK_STATUS_TONE[task.status] || TASK_STATUS_TONE.pending
  return (
    <li className="py-2 flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium break-words">{task.title}</p>
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
          {task.date === localToday() ? tr('Today') : fmtDate(task.date)}
          {task.time && <> · {fmtClock(task.time)}</>}
        </p>
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5 flex items-start gap-1">
          <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
          <span className="break-words">
            {task.location}
            {task.organizerName && <>{' '}{tr('· Organized by')}{' '}{task.organizerName}</>}
          </span>
        </p>
        {task.status === 'approved' && task.taskId && <EventChatButton taskId={task.taskId} className="mt-1.5" />}
      </div>
      <span className={`text-[0.6875rem] font-medium px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${tone}`}>{taskStatusLabel(task)}</span>
    </li>
  )
}

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-xl bg-earth-50 dark:bg-[#0f1a14] px-3 py-2">
      <div className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{label}</div>
      <div className={`font-semibold mt-0.5 ${tone === 'amber' ? 'text-amber-600 dark:text-amber-400' : ''}`}>{value}</div>
    </div>
  )
}

// Under-13 sign-ups waiting for a parent (GET /api/parent/task-approvals).
// The organizer doesn't see one until a parent approves; any linked parent
// may decide, and the first answer counts. Renders nothing when none wait.
function TaskApprovals({ onDecided }) {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/parent/task-approvals`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) setItems((await res.json()).approvals || [])
    } catch {
      // The children's cards still load; this panel just stays empty.
    }
  }, [])

  useEffect(() => { load() }, [load])

  const decide = async (item, approve) => {
    setBusy(item.signupId)
    setMessage('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/parent/task-approvals/${encodeURIComponent(item.signupId)}/${approve ? 'approve' : 'decline'}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not save your answer.')
      const first = String(item.childName || '').split(/\s+/)[0] || 'Your child'
      setMessage(!approve
        ? `Declined. ${first}'s sign-up for ${item.title} was not sent to the organizer.`
        : d.status === 'waitlisted'
          ? `Approved. ${item.title} filled up meanwhile, so ${first} is on the waitlist.`
          : `Approved. The organizer will now confirm ${first}'s sign-up for ${item.title}.`)
      await load()
      onDecided?.()
    } catch (e) {
      setMessage(e.message)
      load()
    } finally {
      setBusy(null)
    }
  }

  if (items.length === 0 && !message) return null
  return (
    <Card className="mb-5">
      <h3 className="font-display font-semibold text-sm flex items-center gap-1.5">
        <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />{' '}{tr('Waiting for your OK')}
      </h3>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
        {tr('Your child is under 13, so these sign-ups reach the Task Maker only after you approve them.')}
      </p>
      {message && <p className="text-sm mt-2 text-brand-700 dark:text-brand-300" role="status">{message}</p>}
      {items.length > 0 && (
        <ul className="divide-y divide-earth-100 dark:divide-[#1f2e25] mt-2">
          {items.map((item) => (
            <li key={item.signupId} className="py-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium break-words">{item.childName} · {item.title}</p>
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
                  {fmtDate(item.date)}{item.time && <> · {fmtClock(item.time)}</>}
                </p>
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5 flex items-start gap-1">
                  <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                  <span className="break-words">
                    {item.location}
                    {item.organizerName && <>{' '}{tr('· Organized by')}{' '}{item.organizerName}</>}
                  </span>
                </p>
                {item.description && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1 break-words">{item.description}</p>}
                {item.waiverText && (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer font-medium text-amber-700 dark:text-amber-300">{tr('The Task Maker\'s waiver: approving also agrees to it for your child')}</summary>
                    <p className="mt-1 whitespace-pre-line rounded-lg border border-earth-200 dark:border-white/10 p-2 max-h-48 overflow-auto">{item.waiverText}</p>
                  </details>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => decide(item, true)} disabled={busy === item.signupId} className="btn-primary btn-sm disabled:opacity-50">
                  {busy === item.signupId ? tr('Saving…') : tr('Approve')}
                </button>
                <button onClick={() => decide(item, false)} disabled={busy === item.signupId} className="btn-ghost btn-sm disabled:opacity-50">
                  {tr('Decline')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
