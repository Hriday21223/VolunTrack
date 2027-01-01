import SlidingHighlight from '@/components/SlidingHighlight.jsx'
import { useMemo, useState, useEffect, useCallback } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Clock, Calendar as CalIcon, TrendingUp, Plus, Trophy, ChevronRight, PartyPopper, MapPin, School, Users, Hand, FileText, MessageSquare, Calendar, AlertTriangle, Globe, CheckCircle2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { canOpen } from '@/lib/roleAccess.js'
import { useData } from '@/hooks/useData.jsx'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import ProgressRing from '@/components/ProgressRing.jsx'
import ProgressBar from '@/components/ProgressBar.jsx'
import SchoolVsSchoolCard from '@/components/SchoolVsSchoolCard.jsx'
import RegularShiftsCard from '@/components/RegularShiftsCard.jsx'
import LogAgainCard from '@/components/LogAgainCard.jsx'
import { useMyRequirements, awardFor, requirementShortfall, currentTerm } from '@/lib/requirements.js'
import { goalPace, paceSummary, paceStanding } from '@/lib/pace.js'
import { weekStreak } from '@/lib/streak.js'
import { findBadge, nextBadgeProgress, countedLogs, visibleBadges, deriveAchievementState } from '@/lib/achievements.js'
import InviteFriendsCard from '@/components/InviteFriendsCard.jsx'
import InviteClubCard from '@/components/InviteClubCard.jsx'
import VolunteerWithReminder from '@/components/VolunteerWithReminder.jsx'
import StarterGoalCard from '@/components/StarterGoalCard.jsx'
import PersonalChallengeCard from '@/components/PersonalChallengeCard.jsx'
import CloseAwardsCard from '@/components/CloseAwardsCard.jsx'
import FutureLetterCard from '@/components/FutureLetterCard.jsx'
import FirstWeekCard from '@/components/FirstWeekCard.jsx'
import { isNewAccount } from '@/lib/firstWeek.js'
import { yearsWithLogs, defaultReviewYear, isReviewSeason } from '@/lib/yearInReview.js'
import { listReminders } from '@/api/index.js'
import BarChart from '@/components/BarChart.jsx'
import Toast from '@/components/Toast.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import AnnouncementBanner from '@/components/AnnouncementBanner.jsx'
import { LimitedAccessNotice } from '@/components/LimitedAccess.jsx'
import DeviceOnlyBanner from '@/components/DeviceOnlyBanner.jsx'
import InstallAppCard from '@/components/InstallAppCard.jsx'
import LeaderboardCard from '@/components/LeaderboardCard.jsx'
import ChallengeCard from '@/components/ChallengeCard.jsx'
import ResendSupervisorLink from '@/components/ResendSupervisorLink.jsx'
import { SupervisorEmailStatus } from '@/components/SupervisorStatus.jsx'
import { StudentWeeklyGoal } from '@/components/WeeklyFamilyGoal.jsx'
import MySpotlightCard from '@/components/MySpotlightCard.jsx'
import ServiceDaysCard from '@/components/ServiceDaysCard.jsx'
import { isNativeApp } from '@/lib/platform.js'
import VerificationBadge from '@/components/VerificationBadge.jsx'
import { categoryColor } from '@/lib/categories.js'
import { goalCategory, logsForGoal, hoursForGoal } from '@/lib/goalProgress.js'
import { fmtDate, fmtHours, fromNow, todayLocal } from '@/utils/date.js'
import { format, startOfWeek, startOfMonth, addDays, parseISO } from 'date-fns'
import { tr } from '@/lib/i18n.js'
import { taskMapsUrl } from '@/lib/taskDetails.js'
import TaskDetailBadges from '@/components/TaskDetailBadges.jsx'
import GoalCelebration from '@/components/GoalCelebration.jsx'
import CountUp from '@/components/CountUp.jsx'
import NativeHomeHero from '@/components/native/NativeHomeHero.jsx'
import ShareHoursModal from '@/components/ShareHoursModal.jsx'
import MilestoneShareCard from '@/components/MilestoneShareCard.jsx'
import { milestoneToShare, markMilestoneSeen } from '@/lib/milestones.js'
import { nextCelebration, markCelebrated } from '@/lib/celebrations.js'
import { printCertificate } from '@/lib/export.js'
import MyClubsCard from '@/components/MyClubsCard.jsx'
import { askParentComing } from '@/lib/parentComing.js'
import KidHelperCard from '@/components/KidHelperCard.jsx'
import { isYoungStudent, KID_DEFAULT_GOAL } from '@/lib/kidMode.js'
import UnsentBanner from '@/components/UnsentBanner.jsx'
import { usePullRefresh } from '@/lib/pullRefresh.js'

import GoalPlannerCard from '@/components/GoalPlannerCard.jsx'
import StudentExtras from '@/components/extras/StudentExtras.jsx'
import OnboardingChecklist from '@/components/OnboardingChecklist.jsx'
import AmbassadorCard from '@/components/AmbassadorCard.jsx'
const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Standing reads at a glance: behind and overdue earn colour, on-track and
// ahead stay quiet so the dashboard isn't a wall of green ticks.
// fmtHours gives two decimals, which reads as false precision on a rate —
// "3.20h a week" is noise. A rate wants one decimal, or minutes under an hour.
// How long an entry waits on a supervisor before it is worth chasing. Two
// weeks is past "they are busy" and still inside a marking period.
const STALE_PENDING_DAYS = 14

const paceHours = (h) => (h < 1 ? `${Math.round(h * 60)}m` : `${Math.round(h * 10) / 10}h`)

const PACE_TONE = {
  behind: 'text-amber-400',
  overdue: 'text-red-400',
  ahead: 'text-brand-400',
  'on-track': 'text-earth-400',
}

const fmtDist = (km) => {
  if (km === null || km === undefined) return null
  const n = Number(km)
  if (n < 1) return `${Math.round(n * 1000)}m`
  return `${n.toFixed(1)}km`
}

const STUDENT_TOUR_STEPS = [
  { selector: '[data-tour="log-hours"]', title: tr('Log hours'), description: tr('Record a volunteer session any time: what you did, your hours, and proof. Proof can be a photo or file, or, once you’ve joined your school, a link to it in Google Drive or OneDrive.') },
  { selector: '[data-tour="goal-progress"]', title: tr('Goal progress'), description: tr('Track how close you are to your primary volunteering goal, and how many hours are left.') },
  { selector: '[data-tour="weekly-chart"]', title: tr('Weekly chart'), description: tr('See your hours for the current week broken down by day, so you can keep momentum going.') },
  { selector: '[data-tour="recent-activity"]', title: tr('Recent activity'), description: tr('Your most recently logged sessions show up here — jump back in any time to log more.') },
  { selector: '[data-tour="nav-opportunities"], [data-tour="nav-more"]', title: tr('Find volunteer events'), description: tr('Opportunities lists events near you. Tap When I\'m free to see only the ones that fit your week, and sign up for every date of a weekly event at once.') },
  { selector: '[data-tour="nav-attendance"], [data-tour="nav-more"]', title: tr('Check in at events'), description: tr('On the day, check in with the event\'s QR code or kiosk PIN, and check out with the Task Maker\'s PIN. Your hours are worked out for you.') },
  { selector: '[data-tour="nav-whats-new"], [data-tour="nav-more"]', title: tr("What's new"), description: tr('New features show up here, with a dot when there is something you haven\'t seen.') },
]

// Students' home (Task Makers land on My Tasks since #867). Links are drawn
// only to pages this account may open (src/lib/roleAccess.js), so an admin
// viewing it doesn't get links that bounce.
function RoleLink(props) {
  const { user } = useAuth()
  return canOpen(user?.role, props.to) ? <Link {...props} /> : null
}

// "2 categories" / "1 month" for the next badge, singular and translated.
const BADGE_UNITS = {
  ' days': ['1 day', '{n} days'],
  ' categories': ['1 category', '{n} categories'],
  ' months': ['1 month', '{n} months'],
  ' friend': ['1 friend', '{n} friends'],
  ' friends': ['1 friend', '{n} friends'],
}
function badgeLeft({ remaining, unit }) {
  if (unit === 'h') return fmtHours(remaining)
  if (unit === 'h in a month') return tr('{hours} in a month', { hours: fmtHours(remaining) })
  const forms = BADGE_UNITS[unit]
  if (!forms) return `${remaining}${unit}`
  return remaining === 1 ? tr(forms[0]) : tr(forms[1], { n: remaining })
}

export default function Dashboard() {
  const { user } = useAuth()
  const { logs, goals, earned, saveGoal, checkPendingVerifications } = useData()
  // Pull to refresh in the apps (#1822): the fetches below run again, and
  // waiting supervisor sign-offs are checked.
  const pulls = usePullRefresh(() => checkPendingVerifications?.())
  // Out of the badges this account can earn (no invite badges under 13, #493).
  // Earned + the next one on each ladder (#1516): the total grows as they do.
  const badgeTotal = visibleBadges(user, deriveAchievementState(logs, goals), earned).length
  const [searchParams] = useSearchParams()
  const [schoolInfo, setSchoolInfo] = useState(null)
  // Who the school card's admin details are for. The server also withholds
  // them from anyone else, so this only decides what is worth rendering.
  const isSchoolAdmin = ['school', 'school_staff', 'admin'].includes(user?.role)
  const [publicTasks, setPublicTasks] = useState([])
  const [dashTab, setDashTab] = useState('home')
  const [schoolMessages, setSchoolMessages] = useState([])
  const [toast, setToast] = useState(false)
  const [toastMsg, setToastMsg] = useState('')

  // Read ?view= param from URL to set dashTab
  useEffect(() => {
    const view = searchParams.get('view')
    if (view === 'volunteer') setDashTab('volunteer')
  }, [searchParams])

  // Scroll to top when switching dashboard tabs
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [dashTab])

  // Rejected hours are listed, but never counted toward anything.
  const counted = useMemo(() => countedLogs(logs), [logs])
  const total = useMemo(() => counted.reduce((s, l) => s + (Number(l.hours) || 0), 0), [counted])
  // The total split the way Reports and the PDF say it: approved by a
  // supervisor or the school, and the rest (waiting or self-reported).
  const approvedTotal = useMemo(() => counted
    .filter((l) => (l.verificationStatus || l.verification_status) === 'approved')
    .reduce((s, l) => s + (Number(l.hours) || 0), 0), [counted])
  const notApprovedTotal = Math.max(0, total - approvedTotal)

  // Recomputes when the calendar month changes; identity is stable across renders
  // within the same month so the memo below doesn't invalidate every keystroke.
  const monthStart = useMemo(() => startOfMonth(new Date()), [])
  const thisMonth = useMemo(
    () => counted.filter((l) => l.date && parseISO(l.date) >= monthStart)
              .reduce((s, l) => s + (Number(l.hours) || 0), 0),
    [counted, monthStart],
  )

  // What this student's school asks of them, if anything (server/requirements.js).
  const requirements = useMyRequirements()

  const primary = goals.find((g) => g.primary) || goals[0]
  const target = primary ? Number(primary.targetHours) || 0 : 0
  // A goal for one cause counts only that category's hours (src/lib/goalProgress.js).
  const primaryLogs = useMemo(() => logsForGoal(primary, counted), [primary, counted])
  const primaryHours = useMemo(() => hoursForGoal(primary, counted), [primary, counted])
  const percent = target > 0 ? Math.min(1, primaryHours / target) : 0
  const remaining = Math.max(0, target - primaryHours)
  const otherGoals = goals.filter((g) => g !== primary)

  // "42 of 100" only answers half the question; with a deadline we can also
  // say what it takes from here. Both the personal goal and the school's own
  // requirement go through the same maths (src/lib/pace.js).
  const goalPaceInfo = useMemo(() => goalPace({
    target,
    total: primaryHours,
    deadline: primary?.deadline,
    startedAt: primary?.createdAt,
    logs: primaryLogs,
  }), [target, primaryHours, primary?.deadline, primary?.createdAt, primaryLogs])

  // The requirement with any minimum hours by type (#561).
  const shortfall = useMemo(() => {
    const byCategory = {}
    for (const l of counted) byCategory[l.category || ''] = (byCategory[l.category || ''] || 0) + (Number(l.hours) || 0)
    return requirementShortfall(requirements.policy, requirements.grade, total, byCategory)
  }, [requirements.policy, requirements.grade, total, counted])
  // Award levels the school set (#559), counted like the requirement.
  const award = useMemo(() => awardFor(requirements.policy, total), [requirements.policy, total])
  // Term goals (#658): hours logged within the current term.
  const termGoal = useMemo(() => {
    const term = currentTerm(requirements.policy, todayLocal())
    if (!term) return null
    const hours = counted.filter((l) => l.date >= term.start && l.date <= term.end).reduce((s, l) => s + (Number(l.hours) || 0), 0)
    return { term, hours }
  }, [requirements.policy, counted])

  const requirementPace = useMemo(() => goalPace({
    target: requirements.goalHours,
    total,
    deadline: requirements.policy?.goals?.deadline,
    logs: counted,
  }), [requirements.goalHours, requirements.policy?.goals?.deadline, total, counted])

  // Weekly chart: last 7 days ending today
  const streak = useMemo(() => weekStreak(logs), [logs])

  const weekly = useMemo(() => {
    const start = startOfWeek(new Date(), { weekStartsOn: 1 })
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, i)
      const key = format(day, 'yyyy-MM-dd')
      const value = logs
        .filter((l) => l.date === key)
        .reduce((s, l) => s + (Number(l.hours) || 0), 0)
      return {
        label: format(day, 'EEE')[0],
        value,
        title: `${format(day, 'EEEE')}: ${fmtHours(value)}`,
        highlight: key === format(new Date(), 'yyyy-MM-dd'),
      }
    })
  }, [logs])

  useEffect(() => {
    if (!user?.schoolId) return
    ;    (async () => {
      try {
        const token = localStorage.getItem('voluntrack:auth_token')
        // Sent authenticated so a school admin still gets the code and payment
        // fields back; for everyone else the server returns just id + name.
        const infoRes = await fetch(`${apiUrl}/school/info?id=${user.schoolId}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (infoRes.ok) { const d = await infoRes.json(); if (d.school) setSchoolInfo(d.school) }
        const msgRes = await fetch(`${apiUrl}/school/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (msgRes.ok) { const d = await msgRes.json(); setSchoolMessages(d.messages || []) }
      } catch {}
    })()
  }, [user?.schoolId, pulls])

  const loadPublicTasks = useCallback(async (lat, lng) => {
    try {
      let url = `${apiUrl}/school/public-tasks`
      if (lat != null && lng != null) url += `?lat=${lat}&lng=${lng}`
      // With the token, so the list carries this student's own sign-up status
      // and leaves out organizers they blocked (#358).
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      if (res.ok) { const d = await res.json(); setPublicTasks(d.tasks || []) }
    } catch {}
  }, [])

  useEffect(() => {
    // Get user location only for students — and never unprompted in the
    // apps, where this raises the OS permission dialog over a page the
    // student only just opened. Events has an Enable button for that.
    if (user?.role === 'student' && !isNativeApp && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => { loadPublicTasks(pos.coords.latitude, pos.coords.longitude) },
        () => { loadPublicTasks() },
        { enableHighAccuracy: true, timeout: 10000 },
      )
    } else {
      loadPublicTasks()
    }
  }, [user?.role, loadPublicTasks, pulls])

  // What the student has actually committed to. Signing up for a task and
  // setting a reminder both used to vanish from view the moment they were
  // done — the task list lived on another page, the reminder only ever
  // surfaced as a toast at the moment it fired.
  const [signups, setSignups] = useState([])
  useEffect(() => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let live = true
    fetch(`${apiUrl}/school/public-tasks/signups/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { signups: [] }))
      // A cancelled task is not "coming up", whatever the sign-up row says.
      .then((d) => { if (live) setSignups((d.signups || []).filter((s) => s.task_status !== 'cancelled')) })
      .catch(() => {})
    return () => { live = false }
  },[pulls])

  // An organizer lands on this same dashboard, which is built around their
  // own logged hours. What they actually need is the state of their events.
  const [myTasks, setMyTasks] = useState([])
  useEffect(() => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let live = true
    fetch(`${apiUrl}/school/public-tasks/mine`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { tasks: [] }))
      .then((d) => { if (live) setMyTasks(d.tasks || []) })
      .catch(() => {})
    return () => { live = false }
  },[pulls])

  const organizing = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const live = myTasks.filter((t) => t.status !== 'cancelled')
    const soon = live
      .filter((t) => String(t.date || '').slice(0, 10) >= today)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    const pendingApprovals = live.reduce(
      (n, t) => n + (t.signups || []).filter((s) => s.signup_status === 'pending' || s.status === 'pending').length, 0,
    )
    // Attendance is only worth chasing once the event has actually happened.
    const unmarked = live
      .filter((t) => String(t.date || '').slice(0, 10) < today)
      .reduce((n, t) => n + (t.signups || []).filter((s) => (s.signup_status || s.status) === 'approved' && !s.attendance_status).length, 0)
    // Checked in with the QR code but never out, now the day is over.
    const missedCheckouts = live.reduce((n, t) => n + (t.signups || []).filter((s) => s.missed_checkout).length, 0)
    return { total: live.length, soon, pendingApprovals, unmarked, missedCheckouts }
  }, [myTasks])

  const upcoming = useMemo(() => {
    const today = format(new Date(), 'yyyy-MM-dd')
    const tasks = signups
      .filter((s) => s.date >= today && !['rejected', 'waitlisted'].includes(s.signup_status) && s.task_status !== 'closed')
      .map((s) => ({
        kind: 'task',
        id: s.id,
        date: s.date,
        time: s.time || '',
        title: s.title,
        detail: [s.location, s.creator_name].filter(Boolean).join(' · '),
        pending: s.signup_status !== 'approved',
      }))
    const nudges = listReminders()
      .filter((r) => r.enabled !== false && r.nextAt)
      .map((r) => ({
        kind: 'reminder',
        id: r.id,
        date: String(r.nextAt).slice(0, 10),
        time: '',
        title: r.title || 'Log your hours',
        detail: 'Reminder',
      }))
      .filter((r) => r.date >= today)
    return [...tasks, ...nudges]
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .slice(0, 4)
  }, [signups])

  // Entries that need the student to do something. Hours sit in "pending"
  // silently, and a rejection is only visible if they happen to scroll the
  // activity list — both cost them hours they already worked.
  const attention = useMemo(() => {
    const staleBefore = format(addDays(new Date(), -STALE_PENDING_DAYS), 'yyyy-MM-dd')
    // Locally authored logs carry verificationStatus; one that came back from
    // the server through logSync can still be holding the row's own spelling.
    const statusOf = (l) => l.verificationStatus || l.verification_status || 'none'
    const rejected = logs.filter((l) => statusOf(l) === 'rejected')
    const stale = logs.filter((l) => statusOf(l) === 'pending' && String(l.date || '') <= staleBefore)
    return { rejected, stale }
  }, [logs])

  const nextBadge = useMemo(() => nextBadgeProgress(logs, goals, earned), [logs, goals, earned])

  const recent = useMemo(() => logs.slice(0, 5), [logs])

  // Year in review: offered once there's a year with hours in it, and pushed
  // to the top of the page in December and January, when it's timely.
  const reviewYear = useMemo(() => {
    const years = yearsWithLogs(logs)
    return years.length ? defaultReviewYear(years) : null
  }, [logs])
  const reviewSeason = isReviewSeason()

  // Goal reached (#607): celebrate the school requirement or the primary goal
  // the first time it's met. The requirement is checked again on the server,
  // which tells the parents once; `first: false` means another device already
  // showed it. If the server can't be reached, this device celebrates anyway.
  const [celebration, setCelebration] = useState(null)
  const [sharing, setSharing] = useState(false)
  useEffect(() => {
    if (celebration || requirements.loading) return
    const next = nextCelebration({
      requirement: user?.role === 'student' && shortfall.target
        ? { target: shortfall.target, remaining: shortfall.remaining, hours: total, schoolName: requirements.schoolName, schoolKey: user?.schoolId || requirements.schoolName }
        : null,
      goal: primary ? { id: primary.id, title: primary.title, target, hours: primaryHours } : null,
    })
    if (!next) return
    let live = true
    let token = null
    try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* storage blocked */ }
    if (next.kind !== 'requirement' || !token) {
      setCelebration(next)
      return () => { live = false }
    }
    fetch(`${apiUrl}/progress/requirement-met`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((out) => {
        if (!live) return
        if (out && !out.met) return // the server's count disagrees (e.g. not synced yet): wait
        if (out && out.first === false) { markCelebrated(next.key); return }
        setCelebration({ ...next, parentsTold: Boolean(out?.parents) })
      })
    return () => { live = false }
  }, [celebration, requirements.loading, requirements.schoolName, user?.role, user?.schoolId, shortfall.target, shortfall.remaining, total, primary, target, primaryHours])

  // Hour milestones (#1443): offer a Story picture once per milestone.
  // Not for under-13 accounts, who aren't asked to post anywhere.
  const [milestone, setMilestone] = useState(null)
  const [sharingMilestone, setSharingMilestone] = useState(null)
  useEffect(() => {
    if (!user?.id || user?.under13 || isYoungStudent(user)) return
    if (user.role !== 'student' && user.role !== 'volunteer') return
    setMilestone(milestoneToShare({ userId: user.id, hours: total }))
  }, [user, total])
  const dismissMilestone = () => {
    markMilestoneSeen({ userId: user?.id, milestone })
    setMilestone(null)
  }

  const closeCelebration = () => {
    if (celebration) markCelebrated(celebration.key)
    setCelebration(null)
  }
  const shareStats = useMemo(() => {
    const byCause = new Map()
    for (const l of counted) byCause.set(l.category || 'Other', (byCause.get(l.category || 'Other') || 0) + (Number(l.hours) || 0))
    return {
      totalHours: total,
      approvedHours: counted
        .filter((l) => (l.verificationStatus || l.verification_status) === 'approved')
        .reduce((s, l) => s + (Number(l.hours) || 0), 0),
      sessions: counted.length,
      causes: [...byCause.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => tr(c)),
    }
  }, [counted, total])

  return (
    <AppLayout
      title={user?.name ? tr('Hi, {name} 👋', { name: user.name.split(' ')[0] }) : tr('Hi there 👋')}
      subtitle={user?.school ? `${user.school} · ${user.grade || 'Volunteer'}` : tr('Welcome back to VolunTrack.')}
      action={isNativeApp ? null : (
        <div className="flex flex-wrap gap-2">
          {user?.role === 'student' && (
            <button onClick={() => setDashTab(dashTab === 'volunteer' ? 'home' : 'volunteer')} aria-label={tr('Volunteer: see events that need volunteers')} title={tr('See events that need volunteers. Tap again to go back.')} aria-pressed={dashTab === 'volunteer'} className={`btn-sm ${dashTab === 'volunteer' ? 'btn-primary' : 'btn-ghost'}`}>
              <Hand className="w-3.5 h-3.5 sm:mr-1" /> <span className="hidden sm:inline">{tr('Volunteer')}</span>
            </button>
          )}
          {dashTab === 'home' && (
            <RoleLink to="/log" data-tour="log-hours" className="btn-primary">
              <Plus className="w-4 h-4" />{' '}{tr('Log hours')}
            </RoleLink>
          )}
        </div>
      )}
    >
      {/* In the app (#1551): Overview | Volunteer as a segmented control under
          the title (the tab bar's + already logs hours). */}
      {isNativeApp && user?.role === 'student' && (
        <div className="native-segmented relative mb-4" role="tablist" aria-label={tr('Home view')}>
          <SlidingHighlight watch={dashTab} selector='[aria-selected="true"]' className="native-segmented-pill" />
          {[['home', tr('Overview')], ['volunteer', tr('Volunteer')]].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={dashTab === key} onClick={() => setDashTab(key)}>{label}</button>
          ))}
        </div>
      )}
      <UnsentBanner />
      {dashTab === 'home' && (
        <SpotlightTour storageKey="voluntrack:tour-seen:student" steps={STUDENT_TOUR_STEPS} />
      )}

      {/* Admin announcements (#290); renders nothing for a local-only account. */}
      <AnnouncementBanner />
      <LimitedAccessNotice user={user} className="mb-4" />
      <DeviceOnlyBanner />
      {isNativeApp && dashTab === 'home' && (
        <NativeHomeHero
          total={total}
          approved={approvedTotal}
          sessions={counted.length}
          thisMonth={thisMonth}
          ringValue={primary ? primaryHours : termGoal ? termGoal.hours : total}
          ringTarget={primary ? target : termGoal ? termGoal.term.hours : (requirements.goalHours || 0)}
          ringLabel={primary ? primary.title : termGoal ? termGoal.term.name : tr('your school’s goal')}
          streak={streak}
          badges={{ earned: Math.min(earned.length, badgeTotal), total: badgeTotal }}
        />
      )}
      <InstallAppCard />

      {dashTab === 'volunteer' && user?.role === 'student' ? (
        <div className="max-w-2xl mx-auto space-y-4">
          <h2 className="text-xl font-bold">{tr('Needed volunteers')}</h2>
          {/* What the Volunteer button is (#1795), in plain words. */}
          <p className="text-sm text-earth-500 dark:text-earth-400 -mt-2">{tr('Events that need volunteers right now. Sign up for one, then log your hours after. Press Volunteer again to go back to your hours.')}</p>

          {publicTasks.length === 0 ? (
            <Card><p className="text-center text-earth-500 py-8">{tr('No volunteer opportunities available right now.')}</p></Card>
          ) : publicTasks.map((t) => {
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
                    <TaskDetailBadges task={t} className="mt-2" />
                    <div className="flex flex-wrap gap-3 mt-2 text-xs text-earth-500">
                      {t.is_online ? (
                        <span className="flex items-center gap-1"><Globe className="w-3 h-3" /> {tr('Online')}</span>
                      ) : (
                        <a
                          href={taskMapsUrl(t)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1 hover:text-brand-400 hover:underline"
                        >
                          <MapPin className="w-3 h-3" /> {t.location}
                        </a>
                      )}
                      <span className="flex items-center gap-1"><CalIcon className="w-3 h-3" /> {fmtDate(t.date)}{t.time ? ` · ${t.time}` : ''}</span>
                      <span className="flex items-center gap-1"><Users className="w-3 h-3" /> {filled}/{total}{' '}{tr('needed')}</span>
                      {t.distance != null && (
                        <span className="flex items-center gap-1 text-brand-400">{fmtDist(t.distance)}{' '}{tr('away')}</span>
                      )}
                    </div>
                    <p className="text-xs text-earth-600 mt-1">{tr('Posted by')}{' '}{t.creator_name}</p>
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
                    ) : t.my_signup_status === 'waitlisted' ? (
                      <span className="text-xs text-sky-300 font-medium">{tr('Waitlist #')}{t.my_waitlist_position || 1}</span>
                    ) : t.my_signup_status === 'parent_pending' ? (
                      <span className="text-xs text-amber-400 font-medium">{tr("Waiting for a parent's OK")}</span>
                    ) : (full || t.my_signup_status === 'parent_declined' || t.waiver_text || t.shifts?.length || user?.under13) ? (
                      // Waitlist, waiver, shifts and an under-13's parent OK all
                      // need the steps Opportunities walks through, so sign up there.
                      <Link to={`/opportunities?task=${encodeURIComponent(t.id)}`} className={full ? 'btn-secondary text-sm' : 'btn-primary text-sm'}>
                        {full ? tr('Join waitlist') : tr('Sign up')}
                      </Link>
                    ) : (
                      <button onClick={async () => {
                        // Minimum age (#426): confirmed by the student, as on Opportunities.
                        if (t.min_age != null && !window.confirm(tr('This task is for volunteers {n} or older. Are you {n} or older?', { n: t.min_age }))) return
                        // A parent must come with K–5 volunteers (#649).
                        const parentPart = askParentComing(t, user)
                        if (parentPart === null) return
                        // Optimistic (#861): show Pending now, put it back if the server says no.
                        const setStatus = (status) => setPublicTasks((list) => list.map((x) => (x.id === t.id ? { ...x, my_signup_status: status } : x)))
                        const before = t.my_signup_status ?? null
                        setStatus('pending')
                        try {
                          const token = localStorage.getItem('voluntrack:auth_token')
                          const res = await fetch(`${apiUrl}/school/public-tasks/${t.id}/signup`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ ...(t.min_age != null ? { ageConfirmed: true } : {}), ...parentPart }),
                          })
                          if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Failed') }
                          setToastMsg(tr('Signed up — awaiting Task Maker approval')); setToast(true); loadPublicTasks()
                        } catch (e) { setStatus(before); setToastMsg(e.message); setToast(true) }
                      }} className="btn-primary text-sm">{tr('Sign up')}</button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      ) : (
      <>
          {!user?.schoolId && user?.role !== 'school' && user?.role !== 'admin' && (
            <Card className="mb-5 border border-dashed border-brand-700/40 bg-brand-900/10">
              <div className="flex items-center gap-3">
                <School className="w-5 h-5 text-brand-400" />
                <div className="flex-1">
                  <p className="font-medium text-sm text-white">{tr('Join a school or organization')}</p>
                  <p className="text-xs text-earth-400 mt-0.5">{tr('Link your account to unlock school features.')}</p>
                </div>
                <Link to="/settings" className="btn-sm btn-primary text-xs">{tr('Go to Settings')}</Link>
              </div>
            </Card>
          )}
          {schoolInfo && (
        <>
          <Card className="mb-5">
            <div className="flex items-center gap-3">
              <School className="w-5 h-5 text-brand-600" />
              <div>
                <p className="font-medium text-sm">{schoolInfo.name}</p>
                {/* The join code, the payment badge and the school dashboard
                    link are all school-admin business — a student is only
                    being told which school they are linked to. */}
                {isSchoolAdmin && schoolInfo.pin && (
                  <p className="text-xs text-earth-400">{tr('Code:')}{' '}<span className="font-mono">{schoolInfo.pin}</span></p>
                )}
                {isSchoolAdmin && schoolInfo.plan === 'club' ? (
                  <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/10 text-brand-400">{tr('Free club')}</span>
                ) : isSchoolAdmin && schoolInfo.paymentStatus && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    schoolInfo.paymentStatus === 'paid'
                      ? 'bg-emerald-500/10 text-emerald-400'
                      : 'bg-amber-500/10 text-amber-400'
                  }`}>
                    {schoolInfo.paymentStatus === 'paid' ? tr('Paid') : tr('Unpaid')}
                  </span>
                )}
              </div>
              {isSchoolAdmin && <Link to="/school/dashboard" className="btn-secondary ml-auto text-sm">{tr('Dashboard')}</Link>}
            </div>
          </Card>

          {isSchoolAdmin && schoolInfo?.paymentDueDate && (() => {
            const daysLeft = Math.ceil((new Date(schoolInfo.paymentDueDate) - new Date()) / (1000 * 60 * 60 * 24))
            if (daysLeft <= 10 && daysLeft >= 0) {
              return (
                <Card className="mb-5">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-amber-500" />
                    <p className="text-sm text-amber-600 dark:text-amber-400">
                      {tr('Payment due in')}{' '}<strong>{daysLeft}{' '}{tr('day')}{daysLeft === 1 ? '' : 's'}</strong>
                    </p>
                  </div>
                </Card>
              )
            }
            return null
          })()}


          {schoolMessages.length > 0 && (
            <Card className="mb-5">
              <div className="flex items-center gap-2 mb-3">
                <MessageSquare className="w-4 h-4 text-brand-600" />
                <h3 className="font-display font-semibold">{tr('School announcements')}</h3>
              </div>
              <div className="space-y-3 max-h-60 overflow-y-auto">
                {schoolMessages.slice(0, 10).map((m) => (
                  <div key={m.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="text-sm">{m.message}</p>
                    <p className="text-xs text-earth-500 mt-1">{m.sender_name} · {new Date(m.created_at).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {user?.role === 'student' && publicTasks.length > 0 && (
            <Card className="mb-5">
              <div className="flex items-center gap-2 mb-3">
                <Users className="w-4 h-4 text-brand-600" />
                <h3 className="font-display font-semibold">{tr('Volunteer opportunities')}</h3>
              </div>
              <div className="space-y-3">
                {publicTasks.slice(0, 5).map((t) => {
                  const filled = Number(t.slots_filled)
                  const total = Number(t.slots_total)
                  return (
                    <div key={t.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{t.title}</p>
                        <p className="text-xs text-earth-400 mt-0.5">
                          <MapPin className="w-3 h-3 inline mr-1" />{t.location}
                          {' · '}<CalIcon className="w-3 h-3 inline mr-1" />{fmtDate(t.date)}
                        </p>
                        <p className="text-xs text-earth-500 mt-0.5">{filled}/{total}{' '}{tr('filled')}{t.distance != null ? ` · ${tr('{distance} away', { distance: fmtDist(t.distance) })}` : ''}</p>
                      </div>
                      <button onClick={() => setDashTab('volunteer')} className="btn-ghost text-xs shrink-0">{tr('View')}</button>
                    </div>
                  )
                })}
                {publicTasks.length > 5 && (
                  <button onClick={() => setDashTab('volunteer')} className="block text-xs text-brand-400 hover:underline">{tr('View all')}{' '}{publicTasks.length}{' '}{tr('tasks →')}</button>
                )}
              </div>
            </Card>
          )}
        </>
      )}

      {dashTab === 'home' && user?.role === 'student' && <LogAgainCard logs={logs} />}

      {dashTab === 'home' && user?.role === 'student' && <VolunteerWithReminder />}

      {/* Optional features (#1805): getting-started list for Task Makers, ambassadors for students. */}
      {dashTab === 'home' && user?.role === 'volunteer' && <OnboardingChecklist user={user} />}
      {dashTab === 'home' && user?.role === 'student' && !isYoungStudent(user) && <AmbassadorCard />}

      {/* First-week checklist (#1457): new students only. */}
      {dashTab === 'home' && user?.role === 'student' && !isYoungStudent(user) && isNewAccount(user?.createdAt) && !requirements.loading && (
        <FirstWeekCard user={user} schoolGoalHours={Number(requirements.goalHours) || 0} />
      )}

      {/* Starter goals (#1447): no goal of their own and none from the school. */}
      {dashTab === 'home' && user?.role === 'student' && !isYoungStudent(user) && goals.length === 0 && !requirements.loading && !(Number(requirements.goalHours) > 0) && (
        <StarterGoalCard onSave={saveGoal} />
      )}

      {/* Personal challenge (#1490): students with a server account. */}
      {dashTab === 'home' && user?.role === 'student' && <FutureLetterCard goals={goals} logs={logs} saveGoal={saveGoal} />}
      {dashTab === 'home' && user?.role === 'student' && <CloseAwardsCard counted={counted} goals={goals} award={award} shortfall={shortfall} />}
      {dashTab === 'home' && user?.role === 'student' && user?.id && <PersonalChallengeCard userId={user.id} />}

      {dashTab === 'home' && milestone && !celebration && (
        <MilestoneShareCard
          milestone={milestone}
          onShare={() => { setSharingMilestone(milestone); setSharing(true); dismissMilestone() }}
          onDismiss={dismissMilestone}
        />
      )}

      {dashTab === 'home' && isYoungStudent(user) && (
        <KidHelperCard name={user?.name} hours={total} goal={Number(requirements.goalHours) || target || KID_DEFAULT_GOAL} />
      )}

      {dashTab === 'home' && user?.role === 'student' && user?.schoolId && <MyClubsCard />}
      {/* Optional extras (#1838): each card checks its own switch. */}
      {dashTab === 'home' && user?.role === 'student' && user?.id && <StudentExtras logs={logs} />}

      {dashTab === 'home' && termGoal && (
        <Card className="p-4 mb-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div>
              <div className="text-xs text-earth-400">{tr('This term: {name}', { name: termGoal.term.name })}</div>
              <div className="text-lg font-bold">{tr('{done} of {target} hours', { done: fmtHours(termGoal.hours), target: termGoal.term.hours })}</div>
            </div>
            <div className="text-xs text-earth-400 text-right">
              {termGoal.hours >= termGoal.term.hours ? tr('Term goal met 🎉') : tr('Ends {date}', { date: fmtDate(termGoal.term.end) })}
            </div>
          </div>
          <ProgressBar value={termGoal.hours} target={termGoal.term.hours} />
        </Card>
      )}

      {dashTab === 'home' && reviewYear && reviewSeason && (
        <YearInReviewLink year={reviewYear} prominent />
      )}

      {/* Mobile-first summary cards (the app shows NativeHomeHero instead) */}
      {!isNativeApp && <div className="grid gap-2 grid-cols-2 md:hidden">
        <Card className="p-3">
          <div className="text-[0.625rem] font-medium text-earth-500 uppercase tracking-wide">{tr('Total hours')}</div>
          <div className="mt-1 text-xl font-bold text-white"><CountUp value={total} format={fmtHours} /></div>
          <div className="text-[0.625rem] text-earth-400">{tr('{hours} approved', { hours: fmtHours(approvedTotal) })}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[0.625rem] font-medium text-earth-500 uppercase tracking-wide">{tr('This month')}</div>
          <div className="mt-1 text-xl font-bold text-white"><CountUp value={thisMonth} format={fmtHours} /></div>
          <div className="text-[0.625rem] text-earth-400">{tr('Monthly progress')}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[0.625rem] font-medium text-earth-500 uppercase tracking-wide">{tr('Goal')}</div>
          <div className="mt-1 text-xl font-bold text-white"><CountUp value={Math.round(percent * 100)} format={(n) => `${n}%`} /></div>
          <div className="text-[0.625rem] text-earth-400">{primary?.title || tr('No goal set')}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[0.625rem] font-medium text-earth-500 uppercase tracking-wide">{tr('Badges')}</div>
          <div className="mt-1 text-xl font-bold text-white">{Math.min(earned.length, badgeTotal)}/{badgeTotal}</div>
          <div className="text-[0.625rem] text-earth-400">{tr('Achievements')}</div>
        </Card>
      </div>}

      {/* grid-cols-1 on phones (an auto column grows to its content's min
          width and pushed this card past the screen edge). On desktop, three
          equal columns: implicit ones sized themselves to their content, so
          the cards came out uneven and the stat row got squeezed to ~50px. */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Where the student stands this year; the apps' tiles above already
            show these numbers, so it's left out there. */}
        {!isNativeApp && (
          <Card className="overflow-hidden lg:col-span-3">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr] bg-gradient-to-r from-brand-800 via-slate-950 to-slate-900 p-5">
              <div className="space-y-3 text-white">
                <span className="text-xs uppercase tracking-[0.35em] text-brand-300">{tr('Your hours')}</span>
                <h2 className="text-xl font-bold leading-tight">
                  {logs.length ? tr('You’ve logged {hours} so far.', { hours: fmtHours(total) }) : tr('Log your first hours')}
                </h2>
                <p className="max-w-xl text-sm text-slate-300 leading-6">
                  {logs.length
                    ? tr('Add today’s session while you still remember the details.')
                    : tr('It takes about a minute: what you did, when, where, and who can sign it.')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <RoleLink to="/log" className="btn-primary btn-sm">{tr('Log hours')}</RoleLink>
                  <RoleLink to="/calendar" className="btn-secondary btn-sm">{tr('View calendar')}</RoleLink>
                </div>
              </div>
              <div className="rounded-[1.5rem] bg-slate-950/95 p-4 ring-1 ring-white/10 shadow-soft">
                <div className="text-xs text-earth-400">{tr('Total hours')}</div>
                <div className="mt-2 text-3xl font-bold text-white"><CountUp value={total} format={fmtHours} /></div>
                <div className="mt-1 text-xs text-earth-400">{counted.length}{' '}{tr('volunteer sessions logged')}</div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <StatCard icon={CheckCircle2} label={tr('Approved')} value={<CountUp value={approvedTotal} format={fmtHours} />} accent="brand" compact />
                  <StatCard icon={Clock} label={tr('Not approved yet')} value={<CountUp value={notApprovedTotal} format={fmtHours} />} accent="amber" compact />
                </div>
                <div className="mt-2 text-xs text-earth-400">{tr('This month: {hours}', { hours: fmtHours(thisMonth) })}</div>
              </div>
            </div>
          </Card>
        )}

        {organizing.total > 0 && (
          <Card className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-semibold">{tr('Your events')}</h3>
              <Link to="/my-tasks" className="text-xs text-brand-400 hover:underline">{tr('My tasks')}</Link>
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <span className="text-earth-300">{organizing.soon.length}{' '}{tr('upcoming')}</span>
              {organizing.pendingApprovals > 0 && (
                <Link to="/my-tasks" className="text-amber-400 hover:underline">
                  {organizing.pendingApprovals}{' '}{tr('awaiting approval')}
                </Link>
              )}
              {organizing.unmarked > 0 && (
                <Link to="/attendance" className="text-amber-400 hover:underline">
                  {organizing.unmarked}{' '}{tr('attendance unmarked')}
                </Link>
              )}
              {organizing.missedCheckouts > 0 && (
                <Link to="/my-tasks" className="text-amber-400 hover:underline">
                  {organizing.missedCheckouts}{' '}{tr("didn't check out")}
                </Link>
              )}
              {organizing.pendingApprovals === 0 && organizing.unmarked === 0 && organizing.missedCheckouts === 0 && (
                <span className="text-earth-500">{tr('Nothing waiting on you')}</span>
              )}
            </div>
            {organizing.soon.length > 0 && (
              <ul className="mt-3 divide-y divide-white/5">
                {organizing.soon.slice(0, 3).map((t) => (
                  <li key={t.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-earth-100">{t.title}</span>
                    <span className="text-xs text-earth-400 whitespace-nowrap">
                      {fmtDate(String(t.date).slice(0, 10))} · {t.slots_filled}/{t.slots_total}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {/* Only shown when something is actually stuck. A card that is always
            there stops being read, and "nothing needs you" is not news. */}
        {(attention.rejected.length > 0 || attention.stale.length > 0) && (
          <Card className="p-4 border-amber-500/30">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="font-display font-semibold">{tr('Needs your attention')}</h3>
            </div>
            <ul className="space-y-2">
              {attention.rejected.slice(0, 3).map((l) => (
                <li key={l.id} className="text-sm flex flex-wrap items-baseline gap-x-2">
                  <span className="text-red-400 font-medium">{tr('Rejected')}</span>
                  <span className="text-earth-200">{l.activity || tr('Entry')} · {fmtDate(l.date)}</span>
                  <RoleLink to="/log" className="text-xs text-brand-400 hover:underline">{tr('Edit and resubmit')}</RoleLink>
                </li>
              ))}
              {attention.stale.length > 0 && (
                <li className="text-sm flex flex-wrap items-baseline gap-x-2">
                  <span className="text-amber-400 font-medium">{attention.stale.length}{' '}{tr('waiting')}</span>
                  <span className="text-earth-200">
                    {attention.stale.length === 1 ? tr('An entry has') : tr('Entries have')}{' '}{tr('been pending over')}{' '}{STALE_PENDING_DAYS}{' '}{tr('days')}
                  </span>
                  <RoleLink to="/reports" className="text-xs text-brand-400 hover:underline">{tr('Review them')}</RoleLink>
                </li>
              )}
            </ul>
          </Card>
        )}

        {/* Signed-up tasks and due reminders — the two things the app knew
            about and never put in front of anyone. */}
        {upcoming.length > 0 && (
          <Card className="p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display font-semibold">{tr('Coming up')}</h3>
              <RoleLink to="/calendar" className="text-xs text-brand-400 hover:underline">{tr('Calendar')}</RoleLink>
            </div>
            <ul className="divide-y divide-white/5">
              {upcoming.map((item) => (
                <li key={`${item.kind}-${item.id}`} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-earth-100 truncate">
                      {item.title}
                      {item.pending && <span className="ml-2 text-[0.625rem] uppercase tracking-wide text-amber-400">{tr('awaiting approval')}</span>}
                    </p>
                    {item.detail && <p className="text-xs text-earth-400 truncate">{item.detail}</p>}
                  </div>
                  <div className="text-xs text-earth-400 whitespace-nowrap text-right">
                    {fmtDate(item.date)}
                    {item.time && <div className="text-earth-500">{item.time}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <RegularShiftsCard logs={logs} />

        {/* The school's own requirement, kept separate from the student's
            personal goal above: one is what they set for themselves, the
            other is what they have to hit. Rendered only when a tenant
            actually set one. */}
        {shortfall.target != null && (
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <div className="text-xs text-earth-400">
                  {requirements.schoolName ? tr('{school} requires', { school: requirements.schoolName }) : tr('School requirement')}
                </div>
                <div className="text-lg font-bold text-white">
                  {shortfall.remaining <= 0 ? tr('Requirement met') : tr('{hours} to go', { hours: fmtHours(shortfall.remaining) })}
                </div>
              </div>
              <div className="text-right">
                {requirements.policy.goals.deadline && (
                  <div className="text-xs text-earth-400">{tr('by')}{' '}{fmtDate(requirements.policy.goals.deadline)}</div>
                )}
                {requirementPace.hasDeadline && !requirementPace.met && (
                  <div className={`text-xs ${PACE_TONE[requirementPace.status] || 'text-earth-400'}`}>
                    {paceSummary(requirementPace, { formatHours: paceHours })}
                  </div>
                )}
              </div>
            </div>
            <ProgressBar value={total} target={shortfall.target} />
            {shortfall.categories.length > 0 && (
              <ul className="mt-3 space-y-1.5" aria-label={tr('Hours by type')}>
                {shortfall.categories.map((c) => (
                  <li key={c.category} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-earth-300 truncate">{c.category}</span>
                    <span className={c.remaining > 0 ? 'text-amber-300 shrink-0' : 'text-brand-400 shrink-0'}>
                      {fmtHours(Math.min(c.hours, c.target))} / {fmtHours(c.target)}{c.remaining > 0 ? '' : ' ✓'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {requirements.policy.goals.note && (
              <p className="text-xs text-earth-400 mt-2">{requirements.policy.goals.note}</p>
            )}
          </Card>
        )}

        {award.levels.length > 0 && (
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <div className="text-xs text-earth-400">{tr('Award level')}</div>
                <div className="text-lg font-bold text-white">{award.current ? award.current.name : tr('Not reached yet')}</div>
              </div>
              <div className="text-xs text-earth-400 text-right">
                {award.next
                  ? tr('{hours} to {level}', { hours: fmtHours(award.toNext), level: award.next.name })
                  : tr('Top level reached')}
              </div>
            </div>
            {award.next && <ProgressBar value={total} target={award.next.hours} />}
            <ul className="flex flex-wrap gap-1.5 mt-3" aria-label={tr('Award levels')}>
              {award.levels.map((l) => {
                const reached = total >= l.hours
                return (
                  <li key={l.hours} className={`text-xs px-2 py-0.5 rounded-full border ${reached ? 'bg-brand-600 border-brand-600 text-white' : 'border-earth-300 dark:border-white/15 text-earth-500 dark:text-earth-400'}`}>
                    {l.name} · {fmtHours(l.hours)}{reached ? ' ✓' : ''}
                  </li>
                )
              })}
            </ul>
          </Card>
        )}

        <div className="grid lg:grid-cols-3 gap-3 lg:col-span-3">
          <Card className="p-4" data-tour="goal-progress">
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="text-xs text-earth-400">{tr('Goal progress')}</div>
                <div className="text-lg font-bold text-white">{Math.round(percent * 100)}%</div>
              </div>
              <div className="text-[0.625rem] uppercase tracking-[0.25em] text-brand-400">{tr('Primary goal')}</div>
            </div>
            <ProgressRing
              percent={percent}
              size={120} stroke={12}
              label={`${Math.round(percent * 100)}%`}
              sublabel={target ? tr('{hours} to goal', { hours: fmtHours(remaining) }) : 'No goal set yet'}
            />
            {primary && (
              <div className="mt-2 text-xs text-earth-400">
                {tr('Goal:')}{' '}{fmtHours(target)} · {primary.title}
                {goalCategory(primary) && (
                  <span className={`chip ml-1 ${categoryColor(goalCategory(primary))}`}>{tr('Only {category} hours', { category: tr(goalCategory(primary)) })}</span>
                )}
              </div>
            )}
            {primary && goalPaceInfo.hasDeadline && (
              <div className="mt-2 pt-2 border-t border-white/5 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-earth-300">
                  <CalIcon className="w-3 h-3 text-earth-500 shrink-0" />
                  <span>{paceSummary(goalPaceInfo, { formatHours: paceHours })}</span>
                </div>
                {paceStanding(goalPaceInfo, { formatHours: paceHours }) && (
                  <div className={`text-xs ${PACE_TONE[goalPaceInfo.status] || 'text-earth-400'}`}>
                    {paceStanding(goalPaceInfo, { formatHours: paceHours })}
                    {goalPaceInfo.daysLeft >= 0 && <span className="text-earth-500"> · {goalPaceInfo.daysLeft}{' '}{tr('day')}{goalPaceInfo.daysLeft === 1 ? '' : 's'}{' '}{tr('left')}</span>}
                  </div>
                )}
                {goalPaceInfo.willMakeIt === false && (
                  <div className="text-xs text-earth-500">
                    {tr('At your recent pace:')}{' '}{fmtDate(goalPaceInfo.projectedFinish.toISOString())}
                  </div>
                )}
              </div>
            )}
            {primary && !goalPaceInfo.hasDeadline && !goalPaceInfo.met && (
              <Link to="/settings" className="mt-2 block text-xs text-brand-400 hover:underline">{tr('Add a deadline to see your pace →')}</Link>
            )}
            {!primary && (
              <Link to="/settings" className="mt-2 block text-xs text-brand-400 hover:underline">{tr('Set a goal →')}</Link>
            )}
            {otherGoals.length > 0 && (
              <div className="mt-3 pt-2 border-t border-white/5 space-y-2">
                <div className="text-[0.625rem] uppercase tracking-[0.25em] text-earth-500">{tr('Other goals')}</div>
                {otherGoals.map((g) => {
                  const done = hoursForGoal(g, counted)
                  const cat = goalCategory(g)
                  return (
                    <div key={g.id}>
                      <div className="truncate text-xs text-earth-300 mb-1">
                        {g.title}{cat && <span className="text-earth-500"> · {tr(cat)}</span>}
                      </div>
                      <ProgressBar value={done} target={Number(g.targetHours) || 0} />
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="text-xs text-earth-400">{tr('This month')}</div>
            <div className="mt-2 text-2xl font-bold text-earth-100"><CountUp value={thisMonth} format={fmtHours} /></div>
            <div className="mt-2 text-xs text-earth-400">{tr('Hours recorded since the start of this month.')}</div>
          </Card>

          <Card className="p-4">
            <div className="text-xs text-earth-400">{tr('Badges earned')}</div>
            <div className="mt-2 text-2xl font-bold text-earth-100">{Math.min(earned.length, badgeTotal)}/{badgeTotal}</div>
            {nextBadge ? (
              <div className="mt-2 text-xs text-earth-400">
                {badgeLeft(nextBadge)}{' '}{tr('to')}{' '}<span className="text-earth-200">{nextBadge.title}</span>
              </div>
            ) : (
              <div className="mt-2 text-xs text-earth-400">{tr('Earned badges appear as you log more hours.')}</div>
            )}
          </Card>
        </div>

        {/* Goal planner (#703): the school requirement first, else the personal goal. */}
        <div className="lg:col-span-3">
          {requirementPace.hasDeadline && !requirementPace.met && requirementPace.status !== 'overdue'
            ? <GoalPlannerCard pace={requirementPace} label={tr('your school requirement')} />
            : <GoalPlannerCard pace={goalPaceInfo} label={tr('your goal')} />}
        </div>

        <Card className="lg:col-span-2 p-4" data-tour="weekly-chart">
          <div className="flex items-center justify-between mb-1">
            <div>
              <div className="text-xs text-earth-400">{tr('This week')}</div>
              <div className="font-display text-sm font-semibold flex items-center gap-2 text-white">
                <TrendingUp className="w-3.5 h-3.5 text-brand-500" /> {fmtHours(weekly.reduce((s, d) => s + d.value, 0))}{' '}{tr('logged')}
              </div>
            </div>
            <StreakChip streak={streak} />
          </div>
          <BarChart data={weekly} />
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between mb-2">
            <div className="font-display font-semibold text-sm">{tr('Recent badges')}</div>
            <RoleLink to="/achievements" className="text-xs text-brand-500 hover:underline flex items-center gap-0.5">
              {tr('All')}{' '}<ChevronRight className="w-3 h-3" />
            </RoleLink>
          </div>
          {earned.length === 0 ? (
            <div className="text-xs text-earth-400 py-4 text-center">
              {tr('No badges yet — log your first hour to earn one.')}
            </div>
          ) : (
            <ul className="space-y-1">
              {earned.slice(-3).reverse().map((id) => (
                <li key={id} className="text-sm font-medium text-earth-100">
                  🏅 {findBadge(id)?.title || id.replaceAll('-', ' ')}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {reviewYear && !reviewSeason && <YearInReviewLink year={reviewYear} />}

        {user?.role === 'student' && user?.schoolId && <MySpotlightCard user={user} className="lg:col-span-3" />}
        {user?.role === 'student' && user?.schoolId && <ServiceDaysCard className="lg:col-span-3" />}
        {user?.role === 'student' && <StudentWeeklyGoal logs={logs} className="lg:col-span-3" />}
        {user?.role === 'student' && user?.schoolId && <ChallengeCard className="lg:col-span-3" />}
        {user?.role === 'student' && user?.schoolId && <SchoolVsSchoolCard className="lg:col-span-3" />}
        {user?.role === 'student' && <LeaderboardCard className="lg:col-span-3" />}

        <InviteFriendsCard className="lg:col-span-3" />
        {user?.role === 'student' && !user?.schoolId && <InviteClubCard className="lg:col-span-3" />}

        <Card className="lg:col-span-3" data-tour="recent-activity">
          <div className="flex items-center justify-between mb-2">
            <div className="font-display font-semibold text-sm">{tr('Recent activity')}</div>
            <RoleLink to="/log" className="text-xs text-brand-500 hover:underline flex items-center gap-0.5">
              {tr('Log new hours')}{' '}<ChevronRight className="w-3 h-3" />
            </RoleLink>
          </div>
          {recent.length === 0 ? (
            <div className="py-8 text-center text-earth-400">
              <p className="text-sm">{tr('No hours logged yet.')}</p>
              <RoleLink to="/log" className="btn-primary mt-3 btn-sm inline-flex">{tr('Log your first hours')}</RoleLink>
            </div>
          ) : (
            <ul className="divide-y divide-earth-900">
              {recent.map((l) => (
                <li key={l.id} className="py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5">
                  <div className="w-9 h-9 shrink-0 rounded-lg bg-brand-500/10 grid place-items-center text-brand-500 font-bold text-sm">
                    {fmtHours(Number(l.hours) || 0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate text-earth-100 text-sm">{l.activity || tr('Volunteer activity')}</div>
                    <div className="text-xs text-earth-400 flex items-center gap-2 flex-wrap">
                      <span>{fmtDate(l.date)}</span>
                      {l.location && <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{l.location}</span>}
                      <span>{fromNow(l.createdAt)}</span>
                    </div>
                  </div>
                  {/* On a phone the badges get their own line under the text, so they never sit on top of it. */}
                  <div className="basis-full sm:basis-auto pl-12 sm:pl-0 flex flex-wrap items-center gap-2 sm:shrink-0">
                    <VerificationBadge status={l.verificationStatus} bySchool={l.reviewedBySchool} note={l.reviewNote} unsent={Boolean(l.syncPending && !l.serverId)} />
                    {/* A bounced or spam-flagged supervisor email (#1795) needs fixing too. */}
                    {['bounced', 'spam', 'not_sent'].includes(l.supervisorEmailState) && !l.linkExpired && !l.wrongPerson && <SupervisorEmailStatus log={l} className="basis-full" />}
                    {(l.linkExpired || l.wrongPerson || ['bounced', 'spam', 'not_sent'].includes(l.supervisorEmailState)) && <ResendSupervisorLink log={l} />}
                    {l.category && (
                      <span className={`chip ${categoryColor(l.category)}`}>{tr(l.category)}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      </>
      )}
      <Toast open={toast} onClose={() => setToast(false)}>{toastMsg}</Toast>
      {celebration && !sharing && (
        <GoalCelebration
          celebration={celebration}
          onShare={() => setSharing(true)}
          onPrint={() => printCertificate({
            user,
            totalHours: total,
            goalReached: true,
            certificate: requirements.sources?.certificates === 'default' ? null : requirements.policy?.certificates,
            award: award.current?.name || null,
          })}
          onClose={closeCelebration}
        />
      )}
      {sharing && (
        <ShareHoursModal
          name={user?.name || ''}
          totalHours={shareStats.totalHours}
          approvedHours={shareStats.approvedHours}
          sessions={shareStats.sessions}
          causes={shareStats.causes}
          milestone={sharingMilestone}
          onClose={() => { setSharing(false); setSharingMilestone(null); closeCelebration() }}
        />
      )}
    </AppLayout>
  )
}

// Weeks in a row with hours logged (#497). While this week is empty, a streak
// that ran through last week is shown as at risk rather than lost.
function StreakChip({ streak }) {
  const { current, best, atRisk } = streak
  if (current === 0) {
    return (
      <div className="text-right text-xs text-earth-400">
        {best > 1 ? tr('Best streak: {n} weeks', { n: best }) : tr('Log this week to start a streak')}
      </div>
    )
  }
  const label = current === 1 ? tr('1 week in a row') : tr('{n} weeks in a row', { n: current })
  return (
    <div className="text-right">
      <div
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${atRisk ? 'bg-amber-500/15 text-amber-300' : 'bg-orange-500/15 text-orange-300'}`}
        title={best > current ? tr('Best streak: {n} weeks', { n: best }) : undefined}
      >
        <span aria-hidden="true" className={atRisk ? 'flame-risk' : 'flame-flicker'}>🔥</span> {label}
      </div>
      <div className="mt-1 text-[0.6875rem] text-earth-400">
        {atRisk
          ? tr('Log hours this week to keep it going')
          : best > current ? tr('Best: {n} weeks', { n: best }) : tr('Your best yet')}
      </div>
      <FreezeNote streak={streak} />
    </div>
  )
}

// Streak freezes (#1559): how many are saved, and whether one covered last week.
function FreezeNote({ streak }) {
  const { freezes = 0, frozenLastWeek, nextFreezeIn } = streak
  const text = frozenLastWeek
    ? tr('A streak freeze covered last week')
    : freezes === 1 ? tr('1 streak freeze saved')
      : freezes > 1 ? tr('{n} streak freezes saved', { n: freezes })
        : nextFreezeIn === 1 ? tr('1 more week to earn a streak freeze')
          : tr('{n} more weeks to earn a streak freeze', { n: nextFreezeIn })
  return (
    <div
      className="mt-0.5 text-[0.6875rem] text-sky-300"
      title={tr('Every 4 weeks in a row earns a freeze (up to 2). A freeze covers one week with no hours, so your streak keeps going.')}
    >
      <span aria-hidden="true">🧊</span> {text}
    </div>
  )
}

function StatCard({ icon: Icon, label, value, accent = 'brand' }) {
  const ring = {
    brand: 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300',
    earth: 'bg-earth-100 text-earth-800 dark:bg-[#243529] dark:text-earth-200',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
  }[accent]
  return (
    <Card className="p-2">
      <div className="flex items-center gap-2">
        <div className={`w-8 h-8 rounded-lg grid place-items-center ${ring}`}>
          <Icon className="w-4 h-4" />
        </div>
        <div>
          <div className="text-[0.625rem] text-earth-500 dark:text-earth-400">{label}</div>
          <div className="text-sm font-bold leading-tight">{value}</div>
        </div>
      </div>
    </Card>
  )
}

function YearInReviewLink({ year, prominent = false }) {
  const { user } = useAuth()
  if (!canOpen(user?.role, '/year-in-review')) return null
  if (prominent) {
    return (
      <Link
        to="/year-in-review"
        className="mb-5 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-brand-800 via-slate-950 to-slate-900 p-4 text-white shadow-soft hover:opacity-95"
      >
        <PartyPopper className="w-8 h-8 shrink-0 text-brand-300" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-display font-semibold">{tr('Your {year} in review is ready', { year })}</span>
          <span className="block text-sm text-slate-300">{tr('See your hours, top cause and badges from the year — and share it.')}</span>
        </span>
        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
      </Link>
    )
  }
  return (
    <Card className="p-4">
      <Link to="/year-in-review" className="flex items-center gap-3">
        <PartyPopper className="w-6 h-6 shrink-0 text-brand-500" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block font-display font-semibold text-sm">{tr('Year in review')}</span>
          <span className="block text-xs text-earth-400">{year === new Date().getFullYear() ? tr('Your {year} so far, at a glance', { year }) : tr('Look back at your {year}', { year })}</span>
        </span>
        <ChevronRight className="w-4 h-4 shrink-0 text-earth-400" aria-hidden="true" />
      </Link>
    </Card>
  )
}
