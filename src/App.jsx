import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthProvider, useAuth } from '@/hooks/useAuth.jsx'
import { DataProvider, useData } from '@/hooks/useData.jsx'
import { Analytics } from '@vercel/analytics/react'
import MobileTabBar from '@/components/MobileTabBar.jsx'
import BadgeToasts from '@/components/BadgeToasts.jsx'
import ReminderToasts from '@/components/ReminderToasts.jsx'
import ErrorBoundary from '@/components/ErrorBoundary.jsx'
import { isNativeApp } from '@/lib/platform.js'
import AppIntro from '@/components/AppIntro.jsx'
import { ROUTE_ROLES } from '@/lib/roleAccess.js'
import { readWelcomePending } from '@/lib/welcome.js'

// About is the logged-out landing page served at "/" — kept as a static import
// so the initial route renders without an extra chunk round-trip. Every other
// route is code-split since only one is ever active at a time.
import About from '@/pages/About.jsx'
import AppLock from '@/components/AppLock.jsx'
import SlowServerNotice from '@/components/SlowServerNotice.jsx'
import MaintenanceNotice from '@/components/MaintenanceNotice.jsx'
import { tr } from '@/lib/i18n.js'
import RouteTitle from '@/components/RouteTitle.jsx'
import LegalUpdateGate from '@/components/LegalUpdateGate.jsx'
import AppPermissionsPrompt from '@/components/AppPermissionsPrompt.jsx'
import SigninApprovalPrompt from '@/components/SigninApprovalPrompt.jsx'
import WebsiteOnlyNotice, { WebsiteOnlyPage } from '@/components/WebsiteOnlyNotice.jsx'
import AwayLock from '@/components/AwayLock.jsx'
import HelpAssistant from '@/components/HelpAssistant.jsx'
import BigButtonsMode from '@/components/BigButtonsMode.jsx'
import TestAccountBanner from '@/components/TestAccountBanner.jsx'
const AppWelcome = lazy(() => import('@/pages/AppWelcome.jsx'))
const Login = lazy(() => import('@/pages/Login.jsx'))
const Register = lazy(() => import('@/pages/Register.jsx'))
const Welcome = lazy(() => import('@/pages/Welcome.jsx'))
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword.jsx'))
const ResetPassword = lazy(() => import('@/pages/ResetPassword.jsx'))
const ResetPin = lazy(() => import('@/pages/ResetPin.jsx'))
const SyncLogin = lazy(() => import('@/pages/SyncLogin.jsx'))
const SsoReturn = lazy(() => import('@/pages/SsoReturn.jsx'))
const Contact = lazy(() => import('@/pages/Contact.jsx'))
const ForSchools = lazy(() => import('@/pages/ForSchools.jsx'))
const ForNhsAdvisers = lazy(() => import('@/pages/ForNhsAdvisers.jsx'))
const SchoolPrivacy = lazy(() => import('@/pages/SchoolPrivacy.jsx'))
const Press = lazy(() => import('@/pages/Press.jsx'))
const FoundingClubs = lazy(() => import('@/pages/FoundingClubs.jsx'))
const Demo = lazy(() => import('@/pages/Demo.jsx'))
const ToolsIndex = lazy(() => import('@/pages/tools/ToolsIndex.jsx'))
const HoursCalculator = lazy(() => import('@/pages/tools/HoursCalculator.jsx'))
const PvsaChecker = lazy(() => import('@/pages/tools/PvsaChecker.jsx'))
const ActivityWriter = lazy(() => import('@/pages/tools/ActivityWriter.jsx'))
const SchoolEvent = lazy(() => import('@/pages/SchoolEvent.jsx'))
const EventTicket = lazy(() => import('@/pages/EventTicket.jsx'))
const EventCheckinDesk = lazy(() => import('@/pages/EventCheckinDesk.jsx'))
const EventKiosk = lazy(() => import('@/pages/EventKiosk.jsx'))
const Developers = lazy(() => import('@/pages/Developers.jsx'))
const JoinSchool = lazy(() => import('@/pages/JoinSchool.jsx'))
const SchoolFlyer = lazy(() => import('@/pages/SchoolFlyer.jsx'))
const InviteLanding = lazy(() => import('@/pages/InviteLanding.jsx'))
const VolunteerWith = lazy(() => import('@/pages/VolunteerWith.jsx'))
const Terms = lazy(() => import('@/pages/Terms.jsx'))
const Refunds = lazy(() => import('@/pages/Refunds.jsx'))
const PublicOpportunities = lazy(() => import('@/pages/PublicOpportunities.jsx'))
const GuidesIndex = lazy(() => import('@/pages/Guides.jsx').then((m) => ({ default: m.GuidesIndex })))
const GuidePage = lazy(() => import('@/pages/Guides.jsx').then((m) => ({ default: m.GuidePage })))
const Privacy = lazy(() => import('@/pages/Privacy.jsx'))
const NotFound = lazy(() => import('@/pages/NotFound.jsx'))
const CheckIn = lazy(() => import('@/pages/CheckIn.jsx'))
const QuickCheckIn = lazy(() => import('@/pages/QuickCheckIn.jsx'))
const Dashboard = lazy(() => import('@/pages/Dashboard.jsx'))
const Opportunities = lazy(() => import('@/pages/Opportunities.jsx'))
const OrganizerProfile = lazy(() => import('@/pages/OrganizerProfile.jsx'))
const LogHours = lazy(() => import('@/pages/LogHours.jsx'))
const CalendarView = lazy(() => import('@/pages/CalendarView.jsx'))
const Achievements = lazy(() => import('@/pages/Achievements.jsx'))
const YearInReview = lazy(() => import('@/pages/YearInReview.jsx'))
const Reports = lazy(() => import('@/pages/Reports.jsx'))
const ParentCalendar = lazy(() => import('@/pages/ParentCalendar.jsx'))
const ParentReports = lazy(() => import('@/pages/ParentReports.jsx'))
const Profile = lazy(() => import('@/pages/Profile.jsx'))
const Settings = lazy(() => import('@/pages/Settings.jsx'))
const Reminders = lazy(() => import('@/pages/Reminders.jsx'))
const Admin = lazy(() => import('@/pages/Admin.jsx'))
const SchoolDashboard = lazy(() => import('@/pages/SchoolDashboard.jsx'))
const SchoolRegister = lazy(() => import('@/pages/SchoolRegister.jsx'))
const OrganizationDashboard = lazy(() => import('@/pages/OrganizationDashboard.jsx'))
const OrganizationRegister = lazy(() => import('@/pages/OrganizationRegister.jsx'))
const Help = lazy(() => import('@/pages/Help.jsx'))
const SchoolChat = lazy(() => import('@/pages/SchoolChat.jsx'))
const EventChat = lazy(() => import('@/pages/EventChat.jsx'))
const WhatsNew = lazy(() => import('@/pages/WhatsNew.jsx'))
const ReviewUs = lazy(() => import('@/pages/ReviewUs.jsx'))
const MyTasks = lazy(() => import('@/pages/MyTasks.jsx'))
const Kiosk = lazy(() => import('@/pages/Kiosk.jsx'))
const Attendance = lazy(() => import('@/pages/Attendance.jsx'))
const TaskJoin = lazy(() => import('@/pages/TaskJoin.jsx'))
const Status = lazy(() => import('@/pages/Status.jsx'))
const VerifyHours = lazy(() => import('@/pages/VerifyHours.jsx'))
const SupervisorInbox = lazy(() => import('@/pages/SupervisorInbox.jsx'))
const SupervisorAccount = lazy(() => import('@/pages/SupervisorAccount.jsx'))
const CheckinHelper = lazy(() => import('@/pages/CheckinHelper.jsx'))
const SignCertificate = lazy(() => import('@/pages/SignCertificate.jsx'))
const PartnerSignoff = lazy(() => import('@/pages/PartnerSignoff.jsx'))
const BadgeCheck = lazy(() => import('@/pages/BadgeCheck.jsx'))
const EmailSignup = lazy(() => import('@/pages/EmailSignup.jsx'))
const ParentWaiver = lazy(() => import('@/pages/ParentWaiver.jsx'))
const WriteReference = lazy(() => import('@/pages/WriteReference.jsx'))
const AccountHandover = lazy(() => import('@/pages/AccountHandover.jsx'))
const AdminInvite = lazy(() => import('@/pages/AdminInvite.jsx'))
const ParentSetup = lazy(() => import('@/pages/ParentSetup.jsx'))
const PictureKeyReset = lazy(() => import('@/pages/PictureKeyReset.jsx'))
const ParentApproval = lazy(() => import('@/pages/ParentApproval.jsx'))
const EmailPreferences = lazy(() => import('@/pages/EmailPreferences.jsx'))
const BookCall = lazy(() => import('@/pages/BookCall.jsx'))
const VideoCall = lazy(() => import('@/pages/VideoCall.jsx'))
const Waitlist = lazy(() => import('@/pages/Waitlist.jsx'))
const SchoolPage = lazy(() => import('@/pages/SchoolPage.jsx'))
const PublicImpact = lazy(() => import('@/pages/PublicImpact.jsx'))
const VerifyTranscript = lazy(() => import('@/pages/VerifyTranscript.jsx'))
const Portfolio = lazy(() => import('@/pages/Portfolio.jsx'))
const YearShare = lazy(() => import('@/pages/YearShare.jsx'))
const ParentDashboard = lazy(() => import('@/pages/ParentDashboard.jsx'))

function RouteFallback() {
  return (
    <div className="min-h-screen bg-[#071117] grid place-items-center">
      <Loader2 className="h-6 w-6 text-brand-500 animate-spin" />
    </div>
  )
}

// `roles` limits a page to the account types it is built for. The API already
// refuses the data; this keeps another role from landing on an empty shell.
function Protected({ children, roles }) {
  const { user, checking } = useAuth()
  const loc = useLocation()
  if (!user && checking) return <RouteFallback />
  if (!user) return <Navigate to="/login" state={{ from: loc }} replace />
  // Each account opens only its own pages (src/lib/roleAccess.js), admin included.
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  return children
}

// A parent opening a student page that has a family version (#1794) goes
// there, keeping the query (month, dates), instead of to the dashboard.
function ParentGoes({ to, children }) {
  const { user } = useAuth()
  const loc = useLocation()
  if (user?.role === 'parent') return <Navigate to={`${to}${loc.search}`} replace />
  return children
}

// Scanning an event's check-in code (#1199): signed in, the usual check-in;
// not signed in, a choice to sign in or check in with just a name and email.
function CheckInGate() {
  const { user } = useAuth()
  // #t=: a walk-in's phone picking up their badge from the kiosk.
  if (!user || window.location.hash.startsWith('#t=')) return <QuickCheckIn />
  return <Protected roles={ROUTE_ROLES['/checkin']}><CheckIn /></Protected>
}

function PublicOnly({ children }) {
  const { user } = useAuth()
  const loc = useLocation()
  // Signed in after all: back to the page that sent them here (#1231).
  const from = loc.state?.from
  if (user) return <Navigate to={from?.pathname ? `${from.pathname}${from.search || ''}${from.hash || ''}` : '/'} replace />
  return children
}

function AdminProtected({ children }) {
  const { user, checking } = useAuth()
  const loc = useLocation()
  if (!user && checking) return <RouteFallback />
  if (!user) return <Navigate to="/login" state={{ from: loc }} replace />
  if (user.role !== 'admin') {
    return <Navigate to="/" replace />
  }
  return children
}

function Home() {
  const { user } = useAuth()
  if (!user) return isNativeApp ? <AppWelcome /> : <About />
  if (user.role === 'admin') return <Navigate to="/admin" replace />
  if (user.role === 'parent') return <Navigate to="/parent" replace />
  if (user.role === 'org') return <Navigate to="/organization/dashboard" replace />
  // School accounts are institutions, not volunteers — send them to their own
  // dashboard rather than the personal hour-tracking one, same as org/parent.
  if (user.role === 'school' || user.role === 'school_staff') return <Navigate to="/school/dashboard" replace />
  // Just signed up in this tab (see src/lib/welcome.js).
  // Only students get the welcome steps (a goal, their school); a Task Maker
  // doesn't log hours, so they go straight to My Tasks below.
  if (user.role === 'student' && readWelcomePending()) return <Navigate to="/welcome" replace />
  // A Task Maker runs events and doesn't log hours of their own, so their home
  // is My Tasks, not the student dashboard (#867).
  if (user.role === 'volunteer') return <Navigate to="/my-tasks" replace />
  return <Protected roles={ROUTE_ROLES['/']}><Dashboard /></Protected>
}

function Shell() {
  const { pendingBadges, dismissBadges } = useData()
  return (
    <>
      <SkipToContent />
      <RouteTitle />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/login"           element={<PublicOnly><Login /></PublicOnly>} />
          <Route path="/register"        element={<PublicOnly><Register /></PublicOnly>} />
          <Route path="/register/student"   element={<PublicOnly><Register who="student" /></PublicOnly>} />
          <Route path="/register/parent"    element={<PublicOnly><Register who="parent" /></PublicOnly>} />
          <Route path="/register/organizer" element={<PublicOnly><Register who="organizer" /></PublicOnly>} />
          {/* Same page, named for what people call it (Dec 23, 2026). */}
          <Route path="/register/task-maker" element={<PublicOnly><Register who="organizer" /></PublicOnly>} />
          {/* Open signed in too: Settings links here for a forgotten current password (#831). */}
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password"  element={<ResetPassword />} />
          <Route path="/reset-pin"       element={<PublicOnly><ResetPin /></PublicOnly>} />
          <Route path="/sync-login"      element={<PublicOnly><SyncLogin /></PublicOnly>} />
          {/* Deliberately not wrapped in PublicOnly — the exchange signs the
              user in mid-render, and PublicOnly would bounce them to "/"
              before this page can honour its own returnTo. */}
          <Route path="/auth/sso/return" element={<SsoReturn />} />
          <Route path="/school/register" element={isNativeApp ? <WebsiteOnlyPage path="/school/register" /> : <SchoolRegister />} />
          <Route path="/organization/register" element={isNativeApp ? <WebsiteOnlyPage path="/organization/register" /> : <OrganizationRegister />} />
          <Route path="/about"           element={<About />} />
          <Route path="/contact"         element={<Contact />} />
          <Route path="/for-schools"     element={<ForSchools />} />
          <Route path="/for-nhs-advisers" element={<ForNhsAdvisers />} />
          <Route path="/school-privacy" element={<SchoolPrivacy />} />
          <Route path="/press" element={<Press />} />
          <Route path="/founding-clubs" element={<FoundingClubs />} />
          <Route path="/demo"            element={<Demo />} />
          <Route path="/tools"           element={<ToolsIndex />} />
          <Route path="/tools/volunteer-hours-calculator" element={<HoursCalculator />} />
          <Route path="/tools/pvsa-checker" element={<PvsaChecker />} />
          <Route path="/tools/activity-description" element={<ActivityWriter />} />
          <Route path="/events"          element={<SchoolEvent />} />
          <Route path="/events/ticket"   element={<EventTicket />} />
          <Route path="/events/checkin/:id" element={<AdminProtected><EventCheckinDesk /></AdminProtected>} />
          <Route path="/events/kiosk/:id" element={<AdminProtected><EventKiosk /></AdminProtected>} />
          <Route path="/developers"      element={<Developers />} />
          <Route path="/join/:code"      element={<JoinSchool />} />
          <Route path="/invite/:code"    element={<InviteLanding />} />
          <Route path="/with/:code/:taskId" element={<VolunteerWith />} />
          <Route path="/terms"           element={<Terms />} />
          <Route path="/refunds"         element={<Refunds />} />
          <Route path="/guides"          element={<GuidesIndex />} />
          <Route path="/volunteer-opportunities" element={<PublicOpportunities />} />
          <Route path="/guides/:slug"    element={<GuidePage />} />
          <Route path="/privacy"         element={<Privacy />} />
          <Route path="/status"         element={<Status />} />
          {/* Each tab is its own URL, so one can be linked, bookmarked and
              reloaded. Status itself normalises the value and redirects
              anything unrecognised back to /status. */}
          <Route path="/status/:tab"    element={<Status />} />
          <Route path="/verify-hours"   element={<VerifyHours />} />
          <Route path="/supervisor-inbox/:token" element={<SupervisorInbox />} />
          {/* Optional supervisor account (#1801): every request sent to one address. */}
          <Route path="/supervisor" element={<SupervisorAccount />} />
          {/* A check-in helper's limited link for one event (#1801): no sign-in. */}
          <Route path="/checkin-helper" element={<CheckinHelper />} />
          <Route path="/sign-certificate/:token" element={<SignCertificate />} />
          <Route path="/partner-signoff/:token" element={<PartnerSignoff />} />
          <Route path="/badge/:code" element={<BadgeCheck />} />
          <Route path="/signup/:token" element={<EmailSignup />} />
          <Route path="/waiver/:token" element={<ParentWaiver />} />
          <Route path="/reference/:token" element={<WriteReference />} />
          <Route path="/handover" element={<AccountHandover />} />
          <Route path="/admin-invite" element={<AdminInvite />} />
          <Route path="/parent-setup" element={<ParentSetup />} />
          <Route path="/account-setup" element={<ParentSetup />} />
          <Route path="/picture-key-reset" element={<PictureKeyReset />} />
          <Route path="/parent-approval" element={<ParentApproval />} />
          <Route path="/email-preferences" element={<EmailPreferences />} />
          <Route path="/waitlist" element={<Waitlist />} />
          {/* An admin's booking page; /book/manage moves or cancels a call from its email. */}
          <Route path="/book/:slug" element={<BookCall />} />
          <Route path="/call/:code" element={<VideoCall />} />
          <Route path="/s/:code" element={<SchoolPage />} />
          <Route path="/impact/:code" element={<PublicImpact />} />
          <Route path="/verify-transcript" element={<VerifyTranscript />} />
          {/* A student's opt-in public volunteer portfolio — open to anyone with the link. */}
          <Route path="/p/:slug"        element={<Portfolio />} />
          {/* A student's Year in review share link (#1005) — totals only, open to anyone with the link. */}
          <Route path="/y/:slug"        element={<YearShare />} />

          <Route path="/"             element={<Home />} />
          <Route path="/welcome"      element={<Protected roles={ROUTE_ROLES['/welcome']}><Welcome /></Protected>} />
          <Route path="/opportunities" element={<Protected roles={ROUTE_ROLES['/opportunities']}><Opportunities /></Protected>} />
          <Route path="/organizers/:id" element={<Protected roles={ROUTE_ROLES['/organizers']}><OrganizerProfile /></Protected>} />
          <Route path="/parent"       element={<Protected roles={ROUTE_ROLES['/parent']}><ParentDashboard /></Protected>} />
          <Route path="/parent/calendar" element={<Protected roles={ROUTE_ROLES['/parent/calendar']}><ParentCalendar /></Protected>} />
          <Route path="/parent/reports" element={<Protected roles={ROUTE_ROLES['/parent/reports']}><ParentReports /></Protected>} />
          <Route path="/log"          element={<Protected roles={ROUTE_ROLES['/log']}><LogHours /></Protected>} />
          <Route path="/calendar"     element={<ParentGoes to="/parent/calendar"><Protected roles={ROUTE_ROLES['/calendar']}><CalendarView /></Protected></ParentGoes>} />
          <Route path="/achievements" element={<Protected roles={ROUTE_ROLES['/achievements']}><Achievements /></Protected>} />
          <Route path="/year-in-review" element={<Protected roles={ROUTE_ROLES['/year-in-review']}><YearInReview /></Protected>} />
          <Route path="/reminders"    element={<Protected roles={ROUTE_ROLES['/reminders']}><Reminders /></Protected>} />
          <Route path="/reports"      element={<ParentGoes to="/parent/reports"><Protected roles={ROUTE_ROLES['/reports']}><Reports /></Protected></ParentGoes>} />
          <Route path="/profile"      element={<Protected roles={ROUTE_ROLES['/profile']}><Profile /></Protected>} />
          <Route path="/settings"     element={<Protected roles={ROUTE_ROLES['/settings']}><Settings /></Protected>} />
          <Route path="/help"         element={<Help />} />
          <Route path="/school-chat"  element={<SchoolChat />} />
          <Route path="/event-chat" element={<Protected roles={ROUTE_ROLES['/event-chat']}><EventChat /></Protected>} />
          <Route path="/event-chat/:taskId" element={<Protected roles={ROUTE_ROLES['/event-chat']}><EventChat /></Protected>} />
          <Route path="/whats-new"    element={<WhatsNew />} />
          <Route path="/review"       element={<Protected><ReviewUs /></Protected>} />
          <Route path="/my-tasks"    element={<Protected roles={ROUTE_ROLES['/my-tasks']}><MyTasks /></Protected>} />
          <Route path="/kiosk/:taskId" element={<Protected roles={ROUTE_ROLES['/kiosk']}><Kiosk /></Protected>} />
          {/* Another device running the kiosk from the organizer's QR (#1197): no sign-in there. */}
          <Route path="/kiosk-device/:taskId" element={<Kiosk device />} />
          <Route path="/attendance"  element={<Protected roles={ROUTE_ROLES['/attendance']}><Attendance /></Protected>} />
          <Route path="/online/:taskId" element={<Protected roles={ROUTE_ROLES['/attendance']}><TaskJoin /></Protected>} />
          <Route path="/admin/:tab?"  element={<AdminProtected><Admin /></AdminProtected>} />
          <Route path="/school/dashboard/:tab?/:sub?" element={<Protected roles={ROUTE_ROLES['/school/dashboard']}><SchoolDashboard /></Protected>} />
          <Route path="/my-documents" element={<Protected roles={ROUTE_ROLES['/my-documents']}><SchoolDashboard /></Protected>} />
          <Route path="/school/flyer"  element={<Protected roles={ROUTE_ROLES['/school/flyer']}><SchoolFlyer /></Protected>} />
          <Route path="/organization/dashboard/:tab?" element={<Protected roles={ROUTE_ROLES['/organization/dashboard']}><OrganizationDashboard /></Protected>} />

          {/* The home page is the dashboard; older sign-in links used /dashboard. */}
          <Route path="/checkin/:taskId" element={<CheckInGate />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <MobileTabBar />
      <BadgeToasts badgeIds={pendingBadges} onDone={dismissBadges} />
      <LegalUpdateGate />
      <AppPermissionsPrompt />
      <WebsiteOnlyNotice />
      <SigninApprovalPrompt />
      <AwayLock />
      <TestAccountBanner />
      <ReminderToasts />
      <HelpAssistant />
      <BigButtonsMode />
    </>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      {/* Apps only: the logo animation each time the app opens (#1667). */}
      <AppIntro />
      {/* Apps only: a kept session is restored behind Face ID / fingerprint /
          passcode before anything signed-in renders. */}
      <AppLock>
        <AuthProvider>
          <DataProvider>
            <Shell />
            <SlowServerNotice />
            <MaintenanceNotice />
            {/* Vercel Analytics counts website visits; inside the apps its
                script isn't served, and the stores' privacy forms are simpler
                with nothing collected. */}
            {!isNativeApp && <Analytics />}
          </DataProvider>
        </AuthProvider>
      </AppLock>
    </ErrorBoundary>
  )
}

// Keyboard users: the first Tab shows "Skip to content", which jumps past the
// header and sidebar to the page's <main>.
// Pages without a <main> (sign-in, sign-up, the home page) skip to their first
// heading instead, so the link always lands somewhere.
const skipTarget = () => document.querySelector('main') || document.querySelector('h1')

function SkipToContent() {
  // Give the target the id the link points at as soon as the link is reached,
  // so following it by keyboard (or without this script) works everywhere.
  const mark = () => {
    const t = skipTarget()
    if (t && !document.getElementById('main')) t.id = 'main'
  }
  const skip = (e) => {
    const main = skipTarget()
    if (!main) return
    e.preventDefault()
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
    main.focus()
    main.scrollIntoView()
  }
  return (
    <a href="#main" onFocus={mark} onClick={skip} className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-white focus:shadow-lg">
      {tr('Skip to content')}
    </a>
  )
}

