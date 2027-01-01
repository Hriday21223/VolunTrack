import { useMemo, useState, useEffect, useCallback, useRef } from 'react'
import AdminMoneyPanel from '@/components/AdminMoneyPanel.jsx'
import AdminLaunchPanel from '@/components/AdminLaunchPanel.jsx'
import CancelPlanPanel from '@/components/CancelPlanPanel.jsx'
import BankStatementMatcher from '@/components/BankStatementMatcher.jsx'
import RefundCalculator from '@/components/RefundCalculator.jsx'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import SlidingHighlight from '@/components/SlidingHighlight.jsx'
import { MessageCircle, Ticket, UserCog, ArrowLeft, Trash2, Mail, MessageSquare, ShieldCheck, XCircle, Sparkles, School, Users, CreditCard, Download, Calendar, Bell, Star, Heart, AlertTriangle, Wrench, CheckCircle2, UserPlus, RefreshCw, Copy, Check, Building2, DollarSign, Receipt, History, Ban, Terminal, Search, Tag, Gift, Send, Compass, Eye, ExternalLink, Megaphone, Flag, Bug, MessagesSquare, LifeBuoy, CalendarClock } from 'lucide-react'
import AutoGrowTextarea from '@/components/AutoGrowTextarea'
import CouponsDialog from '@/components/CouponsDialog.jsx'
import HandoverForm from '@/components/HandoverForm.jsx'
import { HANDOVER_ENDPOINTS } from '@/lib/handover.js'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import AdminCheckIn from '@/components/AdminCheckIn.jsx'
import { useAdminActive } from '@/lib/adminActive.js'
import ActionMenu from '@/components/ActionMenu.jsx'
import RegistrationCodesPanel from '@/components/RegistrationCodesPanel.jsx'
import UpgradeCodesPanel from '@/components/UpgradeCodesPanel.jsx'
import EventCodesPanel from '@/components/EventCodesPanel.jsx'
import SchoolEventsPanel from '@/components/SchoolEventsPanel.jsx'
import AnnouncementComposer from '@/components/AnnouncementComposer.jsx'
import LiveChecksCard from '@/components/LiveChecksCard.jsx'
import Toast from '@/components/Toast.jsx'
import PdfPreview from '@/components/PdfPreview.jsx'
import EmailPreview from '@/components/EmailPreview.jsx'
import SentNotices from '@/components/SentNotices.jsx'
import SpotlightTour from '@/components/SpotlightTour.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { getIncidents, createIncident, resolveIncident, deleteIncident, deleteResolvedIncidents, setIncidentPublished, getHealth, HEALTH_UNKNOWN } from '@/lib/status.js'
import { generateInvoicePDF, generateInvoicesPDFBlob, poLabel } from '@/lib/export.js'
import { NO_PROMO, promoAppliesTo, applyPromoAmount, promoLabel, promoRemaining, PROMO_AUDIENCES, PROMO_PERIODS, PROMO_VISIBILITIES, readCharges, invoiceCharges, MAX_FEE_LINES } from '@promo'
import { fmtDate } from '@/utils/date.js'
import { parseISO, format } from 'date-fns'
import { csvCell } from '@/lib/csv.js'
import ReportsPanel from '@/components/ReportsPanel.jsx'
import FeedbackPanel from '@/components/FeedbackPanel.jsx'
import AdminChatPanel from '@/components/AdminChatPanel.jsx'
import AdminCalendarPanel from '@/components/AdminCalendarPanel.jsx'
import HelpDeskRoster from '@/components/HelpDeskRoster.jsx'
import AdminHelpDeskPanel from '@/components/AdminHelpDeskPanel.jsx'
import AdminAttentionBar from '@/components/AdminAttentionBar.jsx'
import { alertsOn, chime, desktopNotice, unlockSound } from '@/lib/helpDeskAlerts.js'
import AppErrorsCard from '@/components/AppErrorsCard.jsx'
import SiteInsightsCard from '@/components/SiteInsightsCard.jsx'
import { generateDraft, replyLanguage, topicIn, DRAFT_LANGUAGES } from '@/lib/inboxDraft.js'
import PasswordInput from '@/components/PasswordInput.jsx'
import TestAccountsCard from '@/components/TestAccountsCard.jsx'
import AdminTeamCard from '@/components/AdminTeamCard.jsx'
import AdminAccessPanel from '@/components/AdminAccessPanel.jsx'
import FindUserCard from '@/components/FindUserCard.jsx'
import AdminVerifiedPartners from '@/components/AdminVerifiedPartners.jsx'
import AdminSearch from '@/components/AdminSearch.jsx'
import AdminTodayPanel from '@/components/AdminTodayPanel.jsx'
import AdminPayPanel from '@/components/AdminPayPanel.jsx'
import AdminTasksPanel from '@/components/AdminTasksPanel.jsx'
import { CrmBadge, CrmButton, CrmDialog } from '@/components/CustomerCrm.jsx'
import CustomerFilterBar from '@/components/CustomerFilterBar.jsx'
import { useCustomerFilter } from '@/lib/adminCrm.js'
import { matchesFilter } from '@/lib/customerFilters.js'
import BulkEmailDialog, { BulkEmailBar } from '@/components/BulkEmailDialog.jsx'
import { ADMIN_TAB_GROUPS, groupBadge, setAdminNav } from '@/lib/adminNav.js'
import SavedReplies from '@/components/SavedReplies.jsx'
import AdminDesk from '@/components/AdminDesk.jsx'
import WalkInsCard from '@/components/WalkInsCard.jsx'
import { adminDownload } from '@/lib/adminDownload.js'
import InboxThreadState from '@/components/InboxThreadState.jsx'
import MaintenanceSwitchCard from '@/components/MaintenanceSwitchCard.jsx'
import EarlyAccessCard from '@/components/EarlyAccessCard.jsx'
import FeatureSwitchesCard from '@/components/FeatureSwitchesCard.jsx'
import WaitlistAdminCard from '@/components/WaitlistAdminCard.jsx'
import OwnerOkSettingsCard from '@/components/OwnerOkSettingsCard.jsx'
import PayAheadDiscountButton from '@/components/PayAheadDiscountButton.jsx'
import OwnerApprovalsCard from '@/components/OwnerApprovalsCard.jsx'
import { approvalMessage, ownerOkNeeded } from '@/lib/ownerApproval.js'

// Opens Google Translate in a new tab (free, no key). Only on the admin's click.
// "I am a…" from the Contact form (#1137).
const SENDER_ROLE_LABELS = { student: 'Student', parent: 'Parent or guardian', volunteer: 'Volunteer Task Maker', school: 'School or club adviser', organization: 'Organization or district', other: 'Visitor' }
const googleTranslateUrl = (text, to) => `https://translate.google.com/?sl=auto&tl=${to}&op=translate&text=${encodeURIComponent(String(text || '').slice(0, 4500))}`

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const RESOLVED_API_URL = apiUrl.startsWith('http') ? apiUrl : `${window.location.origin}${apiUrl}`

const ADMIN_TOUR_STEPS = [
  { selector: '[data-tour="admin-inbox"]', title: 'Inbox', description: 'Contact-form messages land here, threaded by conversation, with a drafted reply in the sender’s language (any of the 11) you can edit, send or copy.' },
  { selector: '[data-tour="admin-schools"]', title: 'Schools', description: 'Every school: send invoices (per-school prices, fees and tax, coupons), record payments, leave internal notes and switch plans. Organizations have the same on their tab.' },
  { selector: '[data-tour="admin-invites"]', title: 'Invites & events', description: 'Registration, upgrade and event codes, invites, and Events for schools: sessions that show on /events and the home page while they’re coming up.' },
  { selector: '[data-tour="admin-incidents"]', title: 'Incidents', description: 'Real backend/database health checks show up here — resolve them, or log one yourself.' },
]

// Deterministic-but-varied invoice description, seeded by entity name so the
// same school doesn't always get the exact same wording (like the inbox drafts in src/lib/inboxDraft.js).
function generateInvoiceDescription({ entityName, billingPeriod }) {
  const now = new Date()
  const year = now.getFullYear()
  const semester = now.getMonth() >= 6 ? `fall ${year}` : `spring ${year}`
  const periodLabel = billingPeriod === 'yearly' ? 'annual' : billingPeriod === 'one_time' ? 'one-time' : 'monthly'
  const name = entityName || 'this account'

  const seed = String(entityName ?? '').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  const templates = [
    `VolunTrack ${periodLabel} subscription — ${semester} semester for ${name}.`,
    `${name}'s VolunTrack ${periodLabel} plan, covering the ${semester} semester.`,
    `VolunTrack subscription (${periodLabel}) for ${name} — ${semester} semester.`,
  ]
  return templates[seed % templates.length]
}

// Description for the join offer's banner, written from the offer's own
// settings so the words can't promise something the offer doesn't do. Each
// click moves on to the next wording. The code and the end date are left out
// on purpose: the banner prints both itself.
let promoDetailsTurn = 0
function generatePromoDetails(offer) {
  const label = promoLabel(offer)
  const who = offer.audience === 'school' ? 'your school' : offer.audience === 'organization' ? 'your organization' : 'your school or organization'
  const referral = offer.referral
    ? ` Refer someone new and you get ${offer.percentOff}% off your next invoice too.`
    : ''
  const templates = [
    `Join VolunTrack and get ${label}.${referral}`,
    `Sign up ${who} for VolunTrack and get ${label}.${referral}`,
    `New to VolunTrack? Get ${label} when ${who} joins.${referral}`,
  ]
  return templates[promoDetailsTurn++ % templates.length]
}

// Where a drafted reply points a new customer: the configured public site,
// so a reply drafted on a local or preview build never links to localhost.
const SIGNUP_ORIGIN = import.meta.env.VITE_SITE_URL || window.location.origin

// One labelled count per row with a bar showing its share of the total.
function SignupBreakdown({ rows, total }) {
  return (
    <ul className="space-y-2">
      {rows.map(([label, count]) => (
        <li key={label}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-earth-700 dark:text-earth-200">{label}</span>
            <span className="font-semibold tabular-nums text-earth-900 dark:text-earth-100">{count}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-earth-100 dark:bg-earth-800 overflow-hidden">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${total > 0 ? (count / total) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

// Twelve weekly bars, oldest first; each week starts on its Monday.
// A bar per week (sign-ups, hours, help chats: #1164). `unit` is
// [one, many] for the hover text; numbers are shown rounded.
function WeeklySignups({ weeks, unit = ['sign-up', 'sign-ups'], bar = 'bg-brand-500' }) {
  const max = Math.max(1, ...weeks.map((w) => w.count))
  const label = (weekStart) => new Date(`${weekStart}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const shown = (n) => (Number.isInteger(n) ? n : n.toFixed(1))
  return (
    <div className="flex items-end gap-1.5 sm:gap-2">
      {weeks.map((w) => (
        <div key={w.weekStart} className="flex-1 min-w-0 text-center" title={`Week of ${label(w.weekStart)}: ${shown(w.count)} ${w.count === 1 ? unit[0] : unit[1]}`}>
          <p className="text-[0.6875rem] font-semibold tabular-nums text-earth-700 dark:text-earth-200">{shown(w.count)}</p>
          <div className="h-24 flex items-end">
            <div className={`w-full rounded-t ${bar}`} style={{ height: `${Math.max((w.count / max) * 100, w.count > 0 ? 6 : 1)}%` }} />
          </div>
          <p className="mt-1 text-[0.625rem] text-earth-500 dark:text-earth-400 truncate">{label(w.weekStart)}</p>
        </div>
      ))}
    </div>
  )
}

// Inbox by who has it and where it stands (#1164).
const INBOX_WHO = [
  ['all', 'Everything'],
  ['mine', 'Mine'],
  ['unassigned', 'Nobody’s'],
  ['open', 'Needs us'],
  ['waiting', 'Waiting on them'],
  ['done', 'Done'],
]
// Inbox topic filter (#1065): the Contact form's topics.
const INBOX_TOPICS = [
  ['all', 'All'],
  ['bug', 'Bug reports'],
  ['feature', 'Feature requests'],
  ['partnership', 'Partnerships'],
  ['press', 'Press'],
  ['general', 'General'],
]
function threadTopic(thread) {
  const s = String(thread.subject || '')
  if (s === 'Bug report') return 'bug'
  if (s === 'Feature request') return 'feature'
  if (s === 'School or organization partnership') return 'partnership'
  if (s === 'Press or media') return 'press'
  return 'general'
}

// Short names for the areas an admin can be lent for a while (#1235).
const AREA_LABELS = { inbox: 'Inbox', reviews: 'Reviews', schools: 'Schools & billing', invites: 'Invites & codes', events: 'Events', incidents: 'Incidents', reports: 'Reports', announcements: 'Announcements', settings: 'Settings', users: 'Users', test_accounts: 'Test accounts', api: 'API', blueprint: 'Blueprint' }
// Every tab has its own address (Dec 9: one thing per tab). ADMIN_TAB_GROUPS
// in src/lib/adminNav.js orders them; the server's TAB_AREA gates them.
const ADMIN_TABS = ADMIN_TAB_GROUPS.flatMap((g) => g.tabs.map((t) => t.id))
// Addresses from before the split keep working (emails, notifications, bookmarks).
const OLD_TABS = { helpdesk: 'help-desk', orgevents: 'org-events', testaccounts: 'test-accounts', invites: 'signup-codes', users: 'people', settings: 'maintenance' }
const SETTINGS_TABS = ['office-hours', 'join-offer', 'referrals', 'payment-instructions', 'email']

// The backend service's Render dashboard, where the env-var values the Email
// provider card falls back to are set (Environment tab).
const RENDER_BACKEND_DASHBOARD_URL = 'https://dashboard.render.com/web/srv-d9pmh1ajnfac73f017fg'

// What the Blueprint tab says when it can't load the saved links. `problem` is
// 'network' or the HTTP status from GET /settings/blueprint-docs.
function blueprintsProblemText(problem) {
  if (problem === 'network') return "Adding your own needs the server, which couldn't be reached — check your connection, or that the backend is running."
  if (problem === 401) return 'Your admin session has expired — sign in again to add your own.'
  if (problem === 403) return 'Only admins can add their own.'
  if (problem === 429) return 'Too many requests just now — wait a moment, then retry.'
  if (problem === 503) return "Adding your own needs a database, and this server doesn't have one configured."
  return `The server couldn't load your saved links (error ${problem}).`
}

// Living reference pages for how this app is actually built, kept outside the
// repo so they can be updated without a deploy. Admin-only: they describe every
// role's powers and the server's gates, which is not public documentation.
const BLUEPRINT_DOCS = [
  {
    title: 'The VolunTrack Field Guide',
    url: 'https://claude.ai/artifact/6kfF7uqPM7rSG9maQWYKyh',
    summary: 'Every role and feature, read from the source: what each of the seven account types can do, billing and pricing, supervisor verification, public tasks, auth, data custody, and the quirks worth knowing.',
  },
  {
    title: 'App Pipeline',
    url: 'https://claude.ai/artifact/Vgp53Gh2VBkYgQf1SMVAEq',
    summary: 'How a click becomes a stored hour: the localStorage lane, the Postgres lane, the direct-to-bucket proof path, the middleware chain, and all 18 mounted routers with their access gates.',
  },
]

const METHOD_COLORS = {
  GET: 'text-emerald-600 dark:text-emerald-400',
  POST: 'text-sky-600 dark:text-sky-400',
  PATCH: 'text-amber-600 dark:text-amber-400',
  PUT: 'text-amber-600 dark:text-amber-400',
  DELETE: 'text-red-600 dark:text-red-400',
}

function ApiHealthPill({ label, ok, detail }) {
  return (
    <div className={`rounded-lg border px-3 py-2 flex items-center gap-2 ${ok ? 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/10' : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/10'}`}>
      {ok ? <CheckCircle2 className="w-4 h-4 text-green-600 dark:text-green-400 shrink-0" /> : <XCircle className="w-4 h-4 text-red-500 shrink-0" />}
      <div className="min-w-0">
        <p className="text-xs font-semibold text-earth-800 dark:text-earth-100">{label}</p>
        <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{detail}</p>
      </div>
    </div>
  )
}

// Public = shown on /status; private = admins only (#940).
function VisibilityBadge({ published }) {
  return published
    ? <span className="text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-900/30">public</span>
    : <span className="text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded text-earth-700 dark:text-earth-200 bg-earth-200 dark:bg-earth-700">private</span>
}

// An organization priced per school (#964): its price times every school in it,
// e.g. { total: '720.00', label: '8 schools × $90.00 = $720.00' }. Null when the
// price isn't per school or isn't a number.
function orgPerSchoolTotal(org) {
  if (!org?.price_per_school) return null
  const each = Number(String(org.price_amount || '').replace(/[^0-9.]/g, ''))
  if (!Number.isFinite(each) || each <= 0) return null
  const n = Number(org.school_count) || 0
  const total = (Math.round(each * n * 100) / 100).toFixed(2)
  return { total, label: `${n} school${n === 1 ? '' : 's'} × $${each.toFixed(2)} = $${total}` }
}

function NavBadge({ n }) {
  if (!(n > 0)) return null
  return <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[0.5625rem] flex items-center justify-center font-bold">{n > 9 ? '9+' : n}</span>
}

// The open group's tabs; on a phone also a row of groups above them (on a
// computer the groups are in the side menu, Sidebar.jsx).
// Shown instead of a tab to a co-admin who hasn't checked in (#1696): the
// server refuses that tab's requests until they do (adminPermissionGuard), so
// this screen only explains why and what opens afterwards (#1800). Today, Pay,
// Team chat and Your access stay open.
const ADMIN_TAB_LABELS = Object.fromEntries(ADMIN_TAB_GROUPS.flatMap((g) => g.tabs.map((t) => [t.id, t.label])))
function CheckInFirst({ tab, access }) {
  const page = ADMIN_TAB_LABELS[tab] || 'this page'
  const free = (access?.checkInFreeTabs || []).map((t) => ADMIN_TAB_LABELS[t]).filter(Boolean)
  const after = (access?.tabs || []).filter((t) => !(access?.checkInFreeTabs || []).includes(t)).map((t) => ADMIN_TAB_LABELS[t]).filter(Boolean)
  return (
    <Card data-testid="check-in-first">
      <h2 className="font-display font-semibold text-lg mb-1">Check in to use {page}</h2>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
        Co-admins check in before working in the admin panel. It can’t be skipped: until you check in, the server turns down this page’s requests.
      </p>
      <div className="grid sm:grid-cols-2 gap-3 mb-4 text-sm" data-testid="check-in-why">
        <div className="rounded-xl bg-earth-500/5 p-3">
          <p className="font-medium mb-1">Why we ask</p>
          <ul className="list-disc pl-5 space-y-1 text-earth-500 dark:text-earth-400">
            <li><strong>Paid time.</strong> The time you’re checked in is the time you’re paid for. It adds up on your Pay tab.</li>
            <li><strong>A clear record.</strong> Every change you make happens during a shift, so the owner’s activity log shows who did what and when. That protects you as much as the customers.</li>
          </ul>
        </div>
        <div className="rounded-xl bg-earth-500/5 p-3">
          <p className="font-medium mb-1">How it works</p>
          <ol className="list-decimal pl-5 space-y-1 text-earth-500 dark:text-earth-400">
            <li>Press <strong>Check in</strong>. We email you a 6-digit code (it lasts 10 minutes).</li>
            <li>Type the code. This page opens by itself.</li>
            <li>You stay checked in while you’re working. After 20 minutes with no activity you’re checked out, and you check in again with a new code. Check out on the desk row when you’re done.</li>
          </ol>
        </div>
      </div>
      {after.length > 0 && (
        <p className="text-sm mb-2" data-testid="check-in-after">
          <span className="font-medium">After you check in you can use:</span>{' '}
          <span className="text-earth-500 dark:text-earth-400">{after.join(', ')}.</span>
        </p>
      )}
      {free.length > 0 && (
        <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
          Open without checking in: {free.join(', ')}.
        </p>
      )}
      <AdminCheckIn big />
    </Card>
  )
}

function AdminTabNav({ tab, can, badges, onIncidents }) {
  const groups = ADMIN_TAB_GROUPS
    .map((g) => ({ ...g, tabs: g.tabs.filter((t) => can(t.id)) }))
    .filter((g) => g.tabs.length > 0)
  const current = groups.find((g) => g.tabs.some((t) => t.id === tab)) || groups[0]
  const sum = (g) => groupBadge(g, badges)
  // On a phone the rows scroll sideways (#1615): keep the open one in view.
  const navRef = useRef(null)
  const subRef = useRef(null)
  useEffect(() => {
    for (const el of navRef.current?.querySelectorAll('[aria-current]') || []) {
      el.scrollIntoView?.({ block: 'nearest', inline: 'center' })
    }
  }, [tab])
  return (
    <nav ref={navRef} aria-label="Admin sections" className="flex flex-col gap-2" data-testid="admin-tab-nav">
      {/* Phones (#1677): the groups as equal buttons that all fit, icon over
          the name, instead of a row that ran off the screen. */}
      <div className="grid md:hidden gap-1.5" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }} role="list">
        {groups.map((g) => {
          const Icon = g.icon
          const on = current && g.id === current.id
          return (
            <Link key={g.id} role="listitem" to={`/admin/${g.tabs[0].id}`} aria-current={on ? 'true' : undefined} data-testid={`admin-group-${g.id}`}
              className={`relative flex min-w-0 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[0.7rem] font-semibold leading-none ${on ? 'bg-brand-600 text-white' : 'text-earth-500 dark:text-earth-300 bg-earth-100/60 dark:bg-white/5'}`}>
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate">{g.label}</span>
              {!on && <NavBadge n={sum(g)} />}
            </Link>
          )
        })}
      </div>
      {current && current.tabs.length > 1 && (
        <div ref={subRef} className="relative flex md:hidden flex-nowrap gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4 pt-0.5 [mask-image:linear-gradient(to_right,black_85%,transparent)]" data-testid="admin-subtabs">
          <SlidingHighlight selector=".is-active" watch={`${tab}|${current.id}`} className="rounded-xl bg-brand-500/15" />
          {current.tabs.map((t) => {
            const Icon = t.icon
            return (
              <Link
                key={t.id}
                to={`/admin/${t.id}`}
                title={t.title}
                data-tour={t.tour}
                aria-current={tab === t.id ? 'page' : undefined}
                onClick={t.id === 'incidents' ? (e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) onIncidents() } : undefined}
                className={`btn-sm whitespace-nowrap relative z-[1] ${tab === t.id ? 'is-active text-brand-700 dark:text-brand-300 font-semibold' : 'btn-ghost'}`}
              >
                <Icon className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {t.label}
                <NavBadge n={badges[t.id]} />
              </Link>
            )
          })}
        </div>
      )}
    </nav>
  )
}

export default function Admin() {
  const nav = useNavigate()
  const { tab: tabParam } = useParams()
  // The search has its own tab; "/" on any other tab goes there.
  useEffect(() => {
    if (tabParam === 'search') return undefined
    const onKey = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const el = document.activeElement
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      e.preventDefault(); nav('/admin/search')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tabParam, nav])
  const { user } = useAuth()
  const [isAuthorized, setIsAuthorized] = useState(false)
  const [threads, setThreads] = useState([])
  const [inboxTeam, setInboxTeam] = useState({ admins: [], me: null }) // for assigning conversations (#1164)
  const [loadingThreads, setLoadingThreads] = useState(false)
  const [reviews, setReviews] = useState([])
  const [loadingReviews, setLoadingReviews] = useState(false)
  const [schedulingId, setSchedulingId] = useState(null)
  const [scheduleDraft, setScheduleDraft] = useState({ publishAt: '', removeAfterDays: 30 })
  const [drafts, setDrafts] = useState({})
  // The language each open draft is written in (#757): the sender's, unless switched.
  const [draftLangs, setDraftLangs] = useState({})
  const [expandedThreadId, setExpandedThreadId] = useState(null)
  const [threadMessages, setThreadMessages] = useState({})
  const [copiedIdx, setCopiedIdx] = useState(null)
  const [sendingIds, setSendingIds] = useState(() => new Set())
  const [sendErrors, setSendErrors] = useState({})
  const tab = ADMIN_TABS.includes(tabParam) ? tabParam : OLD_TABS[tabParam] || 'today'
  // What this admin may use (#911). The main admin and older admins get every
  // tab; the server refuses the rest anyway (adminPermissionGuard).
  const [access, setAccess] = useState(null)
  useEffect(() => {
    const load = () => {
      const token = localStorage.getItem('voluntrack:auth_token')
      fetch(`${apiUrl}/admin/team/me`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => {
          if (!d) return
          setAccess((was) => {
            // Just checked in (#1696): load the panel again so every tab's
            // data, refused until now, comes in.
            if (was?.needsCheckIn && !was.checkedIn && d.checkedIn) window.location.reload()
            return d
          })
        }).catch(() => {})
    }
    load()
    window.addEventListener('voluntrack:checkin-changed', load)
    return () => window.removeEventListener('voluntrack:checkin-changed', load)
  }, [])
  // Time away from the panel ends a shift (#1698).
  useAdminActive(Boolean(access))
  // Co-admins check in before using most of the panel (#1696).
  const checkInLocked = Boolean(access?.needsCheckIn && !access.checkedIn && !(access.checkInFreeTabs || []).includes(tab))
  // Until /admin/team/me answers, only Today: nothing else is shown or loaded
  // as if allowed (#1784).
  const can = (t) => (access ? access.tabs.includes(t) : t === 'today')
  useEffect(() => { if (access) setAdminNav({ tabs: access.tabs }) }, [access])
  const canArea = (a) => Boolean(access?.permissions.includes(a))
  useEffect(() => {
    if (access && !access.tabs.includes(tab) && access.tabs[0]) nav(`/admin/${access.tabs[0]}`, { replace: true })
  }, [access, tab, nav])
  const setTab = (t) => nav(`/admin/${t}`)
  // Team chat (#1116): unread count for the tab badge, checked every 30 s
  // while the page is visible; the chat tab itself updates it live.
  const [chatUnread, setChatUnread] = useState(0)
  useEffect(() => {
    if (tab === 'chat') return undefined
    const check = () => {
      if (document.hidden) return
      fetch(`${apiUrl}/admin/chat/unread`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
        .then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setChatUnread(d.total) }).catch(() => {})
    }
    check()
    const id = setInterval(check, 30000)
    return () => clearInterval(id)
  }, [tab])
  // Help desk (#1128): chats waiting for a reply, for the tab badge. An admin
  // who is switched on (#1141) keeps checking in every 15 s even with the tab
  // in the background, and gets a chime and desktop notice when someone new
  // joins the line (if they turned alerts on for this device).
  const [helpWaiting, setHelpWaiting] = useState(0)
  const helpOn = useRef(false)
  const newestWaiting = useRef(undefined)
  useEffect(() => {
    let timer
    let stop = false
    const check = async () => {
      if (stop) return
      if (!document.hidden || helpOn.current) {
        try {
          const r = await fetch(`${apiUrl}/help-desk/admin/count`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
          const d = r.ok ? await r.json() : null
          if (d && !stop) {
            helpOn.current = Boolean(d.on)
            if (tab !== 'help-desk') setHelpWaiting(d.needsReply)
            const newest = d.newestWaiting ? Date.parse(d.newestWaiting) : 0
            if (newestWaiting.current !== undefined && newest > newestWaiting.current && d.on && alertsOn()) {
              chime()
              desktopNotice('Someone is waiting for help', `${d.waiting} in the VolunTrack help line`, () => setTab('help-desk'))
            }
            newestWaiting.current = newest
          }
        } catch { /* offline */ }
      }
      timer = setTimeout(check, helpOn.current ? 15000 : 30000)
    }
    check()
    // Sound needs one click on the page after a reload.
    const unlock = () => { if (alertsOn()) unlockSound() }
    window.addEventListener('pointerdown', unlock)
    return () => { stop = true; clearTimeout(timer); window.removeEventListener('pointerdown', unlock) }
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps -- setTab is a fresh closure each render
  const [schools, setSchools] = useState([])
  const [loadingSchools, setLoadingSchools] = useState(false)
  const [payModal, setPayModal] = useState(null) // school id
  const [payNotes, setPayNotes] = useState('')
  const [noteModal, setNoteModal] = useState(null) // school id
  const [noteDraft, setNoteDraft] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [priceModal, setPriceModal] = useState(null) // school id
  const [priceAmountDraft, setPriceAmountDraft] = useState('')
  const [pricePeriodDraft, setPricePeriodDraft] = useState('monthly')
  const [savingPrice, setSavingPrice] = useState(false)
  const [toast, setToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')
  const [dueDateModal, setDueDateModal] = useState(null) // school id
  const [dueDateDraft, setDueDateDraft] = useState('')
  const [savingDueDate, setSavingDueDate] = useState(false)
  const [notifyMsg, setNotifyMsg] = useState('')
  const [notifyAmount, setNotifyAmount] = useState('')
  const [notifyBillingPeriod, setNotifyBillingPeriod] = useState('monthly')
  const [showNotifyModal, setShowNotifyModal] = useState(false)
  const [orgPriceModal, setOrgPriceModal] = useState(null) // org id
  const [orgPriceAmountDraft, setOrgPriceAmountDraft] = useState('')
  // The amount is per school (#964): invoices multiply it by the organization's schools.
  const [orgPricePerSchoolDraft, setOrgPricePerSchoolDraft] = useState(false)
  const [orgPricePeriodDraft, setOrgPricePeriodDraft] = useState('monthly')
  const [savingOrgPrice, setSavingOrgPrice] = useState(false)
  const [orgDueDateModal, setOrgDueDateModal] = useState(null) // org id
  const [orgDueDateDraft, setOrgDueDateDraft] = useState('')
  const [savingOrgDueDate, setSavingOrgDueDate] = useState(false)
  const [orgNoteModal, setOrgNoteModal] = useState(null) // org id
  const [orgNoteDraft, setOrgNoteDraft] = useState('')
  const [savingOrgNote, setSavingOrgNote] = useState(false)
  const [orgPayModal, setOrgPayModal] = useState(null) // org id
  const [orgPayNotes, setOrgPayNotes] = useState('')
  const [notifySchoolId, setNotifySchoolId] = useState(null) // null = all schools, string = specific school
  const [notifyOrgId, setNotifyOrgId] = useState(null) // string = specific organization (org notify has no "all" broadcast)
  const [announceAudience, setAnnounceAudience] = useState(null) // 'schools' | 'orgs' | 'users' while the announcement composer is open
  const [invoiceModal, setInvoiceModal] = useState(null) // { entityType, entityId, entityName }
  const [invoiceAmountDraft, setInvoiceAmountDraft] = useState('')
  const [invoiceBillingPeriodDraft, setInvoiceBillingPeriodDraft] = useState('monthly')
  const [invoiceDescriptionDraft, setInvoiceDescriptionDraft] = useState('')
  const [invoiceDueDateDraft, setInvoiceDueDateDraft] = useState('')
  const [invoicePoNumberDraft, setInvoicePoNumberDraft] = useState('')
  // Fee lines ({ label, amount }) and a tax rate for this invoice (#968).
  const [invoiceFeesDraft, setInvoiceFeesDraft] = useState([])
  const [invoiceTaxDraft, setInvoiceTaxDraft] = useState('')
  const [sendingInvoice, setSendingInvoice] = useState(false)
  // The PDF open in the preview (#942): a draft from the Send invoice window, or
  // an invoice already sent, from Payment history.
  const [invoicePdf, setInvoicePdf] = useState(null) // { title, filename, pdf }
  const [previewingInvoice, setPreviewingInvoice] = useState(false)
  const [invoicePreviewError, setInvoicePreviewError] = useState('')
  const [emailPreview, setEmailPreview] = useState(null) // { to, subject, html, note }
  const [showSentNotices, setShowSentNotices] = useState(false)
  const [previewingNotice, setPreviewingNotice] = useState(false)
  const [noticePreviewError, setNoticePreviewError] = useState('')
  const [historyModal, setHistoryModal] = useState(null) // { entityType, entityId, entityName }
  const [historyEvents, setHistoryEvents] = useState([])
  // Whether this customer may pay several invoices in one payment (#1312).
  const [historyPayTogether, setHistoryPayTogether] = useState(false)
  const [historyRefunds, setHistoryRefunds] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [invoiceActionId, setInvoiceActionId] = useState(null)
  const [customerSearch, setCustomerSearch] = useState('')
  const [officeHoursDraft, setOfficeHoursDraft] = useState({ days: '', hours: '', note: '' })
  // Email provider keys (#302). The keys themselves are write-only: the server
  // only ever says whether each is set and where it comes from.
  const [emailSettings, setEmailSettings] = useState(null)
  const [emailSettingsError, setEmailSettingsError] = useState('')
  const [emailKeyDraft, setEmailKeyDraft] = useState({ brevoApiKey: '', smtpPassword: '' })
  const [savingEmailKeys, setSavingEmailKeys] = useState(false)
  const [sendingTestEmail, setSendingTestEmail] = useState(false)
  const [paymentDraft, setPaymentDraft] = useState({ bankName: '', accountName: '', accountNumber: '', routingNumber: '', swift: '', reference: '', notes: '' })
  const [savingPaymentInfo, setSavingPaymentInfo] = useState(false)
  const [loadingOfficeHours, setLoadingOfficeHours] = useState(false)
  const [savingOfficeHours, setSavingOfficeHours] = useState(false)
  const [promoDraft, setPromoDraft] = useState({ ...NO_PROMO })
  const [loadingPromo, setLoadingPromo] = useState(false)
  const [savingPromo, setSavingPromo] = useState(false)
  const [promoUsed, setPromoUsed] = useState(0)
  const [blueprints, setBlueprints] = useState(BLUEPRINT_DOCS)
  const [blueprintsEditable, setBlueprintsEditable] = useState(false)
  // Why the saved links couldn't load: 'network' or an HTTP status. Each
  // reads differently to the admin — an expired session isn't a database outage.
  const [blueprintsProblem, setBlueprintsProblem] = useState(null)
  const [loadingBlueprints, setLoadingBlueprints] = useState(false)
  const [savingBlueprints, setSavingBlueprints] = useState(false)
  const [blueprintDraft, setBlueprintDraft] = useState({ title: '', url: '', summary: '' })
  const [invitePreview, setInvitePreview] = useState(null) // dry-run result, doubles as the confirm dialog
  const [sendingInvites, setSendingInvites] = useState(false)
  // The offer as it applies to the entity in the open invoice modal, straight
  // from the server — { offer, isFirstInvoice, eligible, reason }.
  const [invoicePromo, setInvoicePromo] = useState(null)
  const [applyPromoToInvoice, setApplyPromoToInvoice] = useState(false)
  // The event-code discount (#907), when this account has one left.
  const [applyEventToInvoice, setApplyEventToInvoice] = useState(false)
  // A percent coupon the account redeemed, waiting for this invoice (#966).
  const [applyCouponToInvoice, setApplyCouponToInvoice] = useState(false)
  // { entityType, entity } whose Coupons dialog is open (#966).
  const [couponsFor, setCouponsFor] = useState(null)
  // { kind, id } whose notes / follow-ups / stage dialog is open (#1266).
  const [crmFor, setCrmFor] = useState(null)
  // Schools and organizations ticked for a bulk email (#1272): [{ kind, id, name }].
  const [bulkPicked, setBulkPicked] = useState([])
  const [bulkOpen, setBulkOpen] = useState(false)
  const isPicked = (kind, id) => bulkPicked.some((p) => p.kind === kind && p.id === id)
  const togglePick = (kind, e) => setBulkPicked((list) => (list.some((p) => p.kind === kind && p.id === e.id) ? list.filter((p) => !(p.kind === kind && p.id === e.id)) : [...list, { kind, id: e.id, name: e.name }]))
  const pickAll = (kind, list) => setBulkPicked((cur) => [...cur, ...list.filter((e) => !cur.some((p) => p.kind === kind && p.id === e.id)).map((e) => ({ kind, id: e.id, name: e.name }))])
  // A referral credit this customer has earned, chosen instead of the join
  // offer — the server rejects both on one invoice.
  const [selectedCreditId, setSelectedCreditId] = useState('')
  const [invites, setInvites] = useState([])
  const [loadingInvites, setLoadingInvites] = useState(false)
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [inviteKind, setInviteKind] = useState('school') // 'school' | 'organization'
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [sendingInvite, setSendingInvite] = useState(false)
  const [organizations, setOrganizations] = useState([])
  const [handoverOrgId, setHandoverOrgId] = useState(null)
  const [loadingOrganizations, setLoadingOrganizations] = useState(false)
  const [incidents, setIncidents] = useState([])
  // The tab badge is a call to action, so resolved history must not count.
  const activeIncidentCount = incidents.filter((i) => i.status !== 'resolved').length
  // The side menu shows the same red badges on its groups.
  useEffect(() => {
    setAdminNav({ badges: { chat: chatUnread, 'help-desk': helpWaiting, incidents: activeIncidentCount } })
  }, [chatUnread, helpWaiting, activeIncidentCount])

  const [loadingIncidents, setLoadingIncidents] = useState(false)
  const [resolvingId, setResolvingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false)
  const [deletingAll, setDeletingAll] = useState(false)
  const [newIncident, setNewIncident] = useState({ service: '', detail: '', issueUrl: '', published: true })
  const [publishingId, setPublishingId] = useState(null)
  const [loggingIncident, setLoggingIncident] = useState(false)

  const loadIncidents = useCallback(async () => {
    setLoadingIncidents(true)
    try {
      // null means the fetch told us nothing (rate-limited, offline) — leave
      // the list on screen rather than blanking it to "no incidents".
      const result = await getIncidents({ all: true })
      if (result) setIncidents(result)
    } finally { setLoadingIncidents(false) }
  }, [])

  const [apiHealth, setApiHealth] = useState(null)
  const [apiRoutes, setApiRoutes] = useState([])
  const [loadingApiInfo, setLoadingApiInfo] = useState(false)
  const [userStats, setUserStats] = useState(null)
  const [loadingUserStats, setLoadingUserStats] = useState(false)
  const [userStatsError, setUserStatsError] = useState('')
  const [apiCopied, setApiCopied] = useState('')

  const loadApiInfo = useCallback(async () => {
    setLoadingApiInfo(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const [health, routesRes] = await Promise.all([
        getHealth(),
        token
          ? fetch(`${apiUrl}/status/routes`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
          : Promise.resolve(null),
      ])
      // HEALTH_UNKNOWN means the backend answered without health data; keep
      // the last real reading if we have one, and never read it as "down".
      setApiHealth((prev) => (health === HEALTH_UNKNOWN && prev && prev !== HEALTH_UNKNOWN ? prev : health))
      setApiRoutes(routesRes?.routes || [])
    } finally {
      setLoadingApiInfo(false)
    }
  }, [])

  const loadUserStats = useCallback(async () => {
    setLoadingUserStats(true)
    setUserStatsError('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/stats/admin/signups`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error('bad status')
      setUserStats(await res.json())
    } catch {
      setUserStatsError('Couldn’t load sign-up numbers. Check that the backend is running, then refresh.')
    } finally {
      setLoadingUserStats(false)
    }
  }, [])

  useEffect(() => { loadIncidents() }, [loadIncidents])
  // Opening the tab (from the side menu or the phone's tab row) reloads the list, as its tab button did.
  useEffect(() => { if (tab === 'incidents') loadIncidents() }, [tab, loadIncidents])

  const submitIncident = async () => {
    if (!newIncident.service.trim()) return
    setLoggingIncident(true)
    try {
      await createIncident(newIncident)
      setNewIncident({ service: '', detail: '', issueUrl: '', published: true })
      await loadIncidents()
      setToastMessage('Incident logged'); setToast(true)
    } catch (error) { setToastMessage(error.message || 'Failed to log incident'); setToast(true) } finally { setLoggingIncident(false) }
  }

  // Automatic incidents start private (#940); the admin decides what the
  // public /status page shows. Going public the first time emails subscribers.
  const togglePublished = async (inc) => {
    setPublishingId(inc.id)
    try {
      await setIncidentPublished(inc.id, !inc.published)
      await loadIncidents()
      setToastMessage(inc.published ? 'Now private: only admins see it' : 'Now public on the status page'); setToast(true)
    } catch (error) { setToastMessage(error.message || 'Failed to change the incident'); setToast(true) } finally { setPublishingId(null) }
  }

  const resolveOne = async (id) => {
    setResolvingId(id)
    try {
      await resolveIncident(id)
      await loadIncidents()
    } catch (error) { setToastMessage(error.message || 'Failed to resolve incident'); setToast(true) } finally { setResolvingId(null) }
  }

  // Two clicks on purpose: deleting is the only way to unpublish an incident
  // from the public /status page, and there's no undo.
  const deleteOne = async (id) => {
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return }
    setDeletingId(id)
    try {
      await deleteIncident(id)
      setConfirmDeleteId(null)
      await loadIncidents()
      setToastMessage('Incident deleted'); setToast(true)
    } catch (error) { setToastMessage(error.message || 'Failed to delete incident'); setToast(true) } finally { setDeletingId(null) }
  }

  // Same two-click pattern as deleteOne: the first click arms the button.
  const deleteAllResolved = async () => {
    if (!confirmDeleteAll) { setConfirmDeleteAll(true); return }
    setDeletingAll(true)
    try {
      const { deleted } = await deleteResolvedIncidents()
      setConfirmDeleteAll(false)
      await loadIncidents()
      setToastMessage(`Deleted ${deleted} resolved incident${deleted === 1 ? '' : 's'}`); setToast(true)
    } catch (error) { setToastMessage(error.message || 'Failed to delete resolved incidents'); setToast(true) } finally { setDeletingAll(false) }
  }

  useEffect(() => {
    setIsAuthorized(user?.role === 'admin')
  }, [user?.role])

  useEffect(() => {
    if (OLD_TABS[tabParam]) nav(`/admin/${OLD_TABS[tabParam]}${window.location.search}`, { replace: true })
    else if (!ADMIN_TABS.includes(tabParam)) nav('/admin/today', { replace: true })
  }, [tabParam, nav])

  const loadSchools = useCallback(async () => {
    setLoadingSchools(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) return
      const res = await fetch(`${apiUrl}/school/admin/list`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 403) { setLoadingSchools(false); return }
      if (!res.ok) return
      const data = await res.json()
      setSchools(data.schools || [])
    } catch {} finally {
      setLoadingSchools(false)
    }
  }, [])

  // Kind-to-endpoint-base map — school and organization invites are separate
  // backend resources (school_invites vs organization_invites tables) but
  // share this one tab in the UI, tagged by `kind` after merging.
  const inviteBase = (kind) => (kind === 'organization' ? `${apiUrl}/organization/admin` : `${apiUrl}/school/admin`)

  const loadInvites = useCallback(async () => {
    setLoadingInvites(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) return
      const [schoolRes, orgRes] = await Promise.all([
        fetch(`${apiUrl}/school/admin/invites`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiUrl}/organization/admin/invites`, { headers: { Authorization: `Bearer ${token}` } }),
      ])
      const schoolData = schoolRes.ok ? await schoolRes.json() : { invites: [] }
      const orgData = orgRes.ok ? await orgRes.json() : { invites: [] }
      const merged = [
        ...(schoolData.invites || []).map((inv) => ({ ...inv, kind: 'school' })),
        ...(orgData.invites || []).map((inv) => ({ ...inv, kind: 'organization' })),
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      setInvites(merged)
    } catch {} finally {
      setLoadingInvites(false)
    }
  }, [])

  const sendInvite = async () => {
    if (!inviteName.trim() || !inviteEmail.trim()) return
    setSendingInvite(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${inviteBase(inviteKind)}/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: inviteName.trim(), email: inviteEmail.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      setShowInviteModal(false); setInviteName(''); setInviteEmail('')
      loadInvites()
      setToastMessage(data.emailSent === false ? 'Invite created, but the email failed to send — check email settings' : 'Invite sent')
      setToast(true)
    } catch (e) { setToastMessage(e.message || 'Failed to send invite'); setToast(true) } finally { setSendingInvite(false) }
  }

  const resendInvite = async (id, kind) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${inviteBase(kind)}/invite/${id}/resend`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      loadInvites()
      setToastMessage(data.emailSent === false ? 'Invite updated, but the email failed to send — check email settings' : 'Invite resent')
      setToast(true)
    } catch (e) { setToastMessage(e.message || 'Failed to resend invite'); setToast(true) }
  }

  const deleteInvite = async (id, kind) => {
    if (!confirm('Delete this invite?')) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${inviteBase(kind)}/invite/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed')
      loadInvites()
    } catch {}
  }

  const loadOrganizations = useCallback(async () => {
    setLoadingOrganizations(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) return
      const res = await fetch(`${apiUrl}/school/admin/organizations`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setOrganizations(data.organizations || [])
    } catch {} finally {
      setLoadingOrganizations(false)
    }
  }, [])

  const markPaid = async (id) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'paid', notes: payNotes }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      setPayModal(null); setPayNotes(''); loadSchools()
      setToastMessage(waiting || 'School marked as paid'); setToast(true)
    } catch { setToastMessage('Failed to update payment'); setToast(true) }
  }

  const rejectPayment = async (id) => {
    const reason = prompt('Why is this payment confirmation being rejected? The school will be emailed this reason.')
    if (!reason || !reason.trim()) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'rejected', notes: reason.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error('Failed')
      loadSchools()
      setToastMessage(
        data.unchanged ? 'Payment was already rejected with that reason'
          : data.emailSent === false ? 'Payment rejected, but the school could not be emailed — check email settings'
          : 'Payment rejected — school notified',
      )
      setToast(true)
    } catch { setToastMessage('Failed to reject payment'); setToast(true) }
  }

  const markUnpaid = async (id) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: 'unpaid' }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      loadSchools()
      setToastMessage(waiting || 'School marked as unpaid'); setToast(true)
    } catch { setToastMessage('Failed to update payment'); setToast(true) }
  }

  const saveNote = async (id) => {
    setSavingNote(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/notes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note: noteDraft }),
      })
      if (!res.ok) throw new Error('Failed')
      setNoteModal(null); setNoteDraft(''); loadSchools()
      setToastMessage('Internal note saved'); setToast(true)
    } catch { setToastMessage('Failed to save note'); setToast(true) } finally { setSavingNote(false) }
  }

  const savePrice = async (id) => {
    setSavingPrice(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/price`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: priceAmountDraft.trim(), period: pricePeriodDraft }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      setPriceModal(null); setPriceAmountDraft(''); setPricePeriodDraft('monthly'); loadSchools()
      setToastMessage(waiting || 'Price saved'); setToast(true)
    } catch { setToastMessage('Failed to save price'); setToast(true) } finally { setSavingPrice(false) }
  }

  // After the owner approves a co-admin's request (#1166), show the result.
  useEffect(() => {
    const reload = () => { loadSchools(); loadOrganizations() }
    window.addEventListener('voluntrack:approved-action', reload)
    return () => window.removeEventListener('voluntrack:approved-action', reload)
  }, [loadSchools, loadOrganizations])

  const deleteSchool = async (id, name) => {
    if (!confirm(`Delete "${name}"? Its students are unlinked and its admin and co-admin logins are removed.`)) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = approvalMessage(await res.json().catch(() => ({})))
      if (waiting) { window.alert(waiting); return }
      loadSchools()
    } catch {}
  }

  const exportCsv = () => {
    const header = 'Name,Account ID,Code,Contact Email,Payment Status,Payment Notes,Students,Joined\n'
    // Through csvCell: school names and payment notes are typed by schools.
    const rows = schools.map((s) =>
      [s.name, s.account_code || '', s.pin, s.contact_email || '', s.payment_status, s.payment_notes || '', s.student_count, new Date(s.created_at).toLocaleDateString()]
        .map(csvCell).join(',')
    ).join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'schools.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  // Free club ⇄ paid school plan (#506). A school on the paid plan is locked
  // until it is marked paid, so a club moved up should be invoiced next.
  const setSchoolPlan = async (id, plan, name) => {
    const ok = window.confirm(plan === 'school'
      ? `Move ${name} to the paid school plan? It is locked until it's marked paid, so invoice it first.`
      : `Make ${name} a free club? It stops being payment-locked and can have at most 50 students.`)
    if (!ok) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/plan`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Failed to change plan')
      const waiting = await ownerOkNeeded(res)
      loadSchools()
      setToastMessage(waiting || (plan === 'school' ? 'Moved to the school plan. It stays locked until marked paid.' : 'Moved to the free club plan'))
      setToast(true)
    } catch (e) { setToastMessage(e.message); setToast(true) }
  }

  // Take a practice school out of the founding clubs, or put it back (#1482).
  const setFoundingExcluded = async (s, excluded) => {
    const ok = window.confirm(excluded
      ? `Take ${s.name} out of the founding clubs?${s.founding_number ? ` Its number #${s.founding_number} goes to the next real club, and it's taken off the public list.` : ''}`
      : `Count ${s.name} as a founding club again? It gets a number if one is free.`)
    if (!ok) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${s.id}/founding`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ excluded }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not change it')
      loadSchools()
      setToastMessage(excluded ? 'Not a founding club now' : (data.foundingNumber ? `Founding club #${data.foundingNumber}` : 'Counts as a founding club (no number free)'))
      setToast(true)
    } catch (e) { setToastMessage(e.message); setToast(true) }
  }

  const saveDueDate = async (id, value = dueDateDraft) => {
    setSavingDueDate(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/admin/${id}/due-date`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ dueDate: value }),
      })
      if (!res.ok) throw new Error('Failed')
      setDueDateModal(null); setDueDateDraft(''); loadSchools()
      setToastMessage(value ? 'Due date saved' : 'Due date cleared'); setToast(true)
    } catch { setToastMessage('Failed to save due date'); setToast(true) } finally { setSavingDueDate(false) }
  }

  const saveOrgPrice = async (id) => {
    setSavingOrgPrice(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/admin/${id}/price`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount: orgPriceAmountDraft.trim(), period: orgPricePeriodDraft, perSchool: orgPricePerSchoolDraft }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      setOrgPriceModal(null); setOrgPriceAmountDraft(''); setOrgPricePeriodDraft('monthly'); setOrgPricePerSchoolDraft(false); loadOrganizations()
      setToastMessage(waiting || 'Price saved'); setToast(true)
    } catch { setToastMessage('Failed to save price'); setToast(true) } finally { setSavingOrgPrice(false) }
  }

  const saveOrgDueDate = async (id, value = orgDueDateDraft) => {
    setSavingOrgDueDate(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/admin/${id}/due-date`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ dueDate: value }),
      })
      if (!res.ok) throw new Error('Failed')
      setOrgDueDateModal(null); setOrgDueDateDraft(''); loadOrganizations()
      setToastMessage(value ? 'Due date saved' : 'Due date cleared'); setToast(true)
    } catch { setToastMessage('Failed to save due date'); setToast(true) } finally { setSavingOrgDueDate(false) }
  }

  const notifyUrl = () => (notifyOrgId
    ? `${apiUrl}/organization/admin/notify-org/${notifyOrgId}`
    : notifySchoolId
      ? `${apiUrl}/school/admin/notify-school/${notifySchoolId}`
      : `${apiUrl}/school/admin/notify-payment`)
  const notifyBody = () => JSON.stringify({
    message: notifyMsg.trim(),
    amount: notifyAmount.trim() || undefined,
    billingPeriod: notifyAmount.trim() ? notifyBillingPeriod : undefined,
  })

  // The email this notice would send (#942); nothing is saved or sent.
  const previewNotify = async () => {
    if (!notifyMsg.trim()) return
    setPreviewingNotice(true)
    setNoticePreviewError('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${notifyUrl()}/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: notifyBody(),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not preview the notice.')
      setEmailPreview(data.email)
    } catch (error) { setNoticePreviewError(error.message) } finally { setPreviewingNotice(false) }
  }

  const sendNotify = async () => {
    if (!notifyMsg.trim()) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(notifyUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: notifyBody(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error('Failed')
      setShowNotifyModal(false); setNotifyMsg(''); setNotifyAmount(''); setNotifyBillingPeriod('monthly'); setNotifySchoolId(null); setNotifyOrgId(null)
      if ('emailsTotal' in data) {
        setToastMessage(data.emailsSent === data.emailsTotal ? `Notification sent to all ${data.emailsTotal} schools` : `Notification sent to ${data.emailsSent}/${data.emailsTotal} schools — some emails failed`)
      } else if (data.hasContactEmail === false) {
        setToastMessage('Notification saved — no contact email on file, nothing was emailed')
      } else if (data.emailSent === false) {
        setToastMessage('Notification saved, but the email failed to send — check email settings')
      } else {
        setToastMessage('Notification sent')
      }
      setToast(true)
    } catch { setToastMessage('Failed to send notification'); setToast(true) }
  }

  const saveOrgNote = async (id) => {
    setSavingOrgNote(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/admin/${id}/notes`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note: orgNoteDraft }),
      })
      if (!res.ok) throw new Error('Failed')
      setOrgNoteModal(null); setOrgNoteDraft(''); loadOrganizations()
      setToastMessage('Internal note saved'); setToast(true)
    } catch { setToastMessage('Failed to save note'); setToast(true) } finally { setSavingOrgNote(false) }
  }

  const updateOrgPayment = async (id, status, notes) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/admin/${id}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, notes }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      if (status === 'paid') { setOrgPayModal(null); setOrgPayNotes('') }
      loadOrganizations()
      setToastMessage(waiting || `Organization marked as ${status}`); setToast(true)
    } catch { setToastMessage('Failed to update payment'); setToast(true) }
  }

  const deleteOrganization = async (id, name) => {
    if (!confirm(`Delete "${name}"? Its schools will be unlinked, not deleted, and its login is removed.`)) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/organization/admin/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = approvalMessage(await res.json().catch(() => ({})))
      if (waiting) { window.alert(waiting); return }
      loadOrganizations()
    } catch {}
  }

  // The live eligibility check for the entity whose invoice modal is open, with
  // the billing period the admin currently has selected folded in — the server
  // deliberately leaves that out, since the admin can still change it here.
  const invoicePromoCheck = useMemo(() => {
    if (!invoicePromo?.offer) return { eligible: false, reason: invoicePromo?.reason || null }
    if (!invoicePromo.eligible) return { eligible: false, reason: invoicePromo.reason }
    return promoAppliesTo(invoicePromo.offer, {
      entityType: invoiceModal?.entityType,
      billingPeriod: invoiceBillingPeriodDraft,
      isFirstInvoice: invoicePromo.isFirstInvoice,
      redemptionsUsed: invoicePromo.redemptionsUsed,
    })
  }, [invoicePromo, invoiceModal, invoiceBillingPeriodDraft])

  // What the customer will actually be billed. Mirrors what the server
  // recomputes on submit, via the same @promo module.
  const invoiceTotals = useMemo(() => {
    const base = Number(invoiceAmountDraft)
    if (!Number.isFinite(base) || base <= 0) return null
    if (applyCouponToInvoice && invoicePromo?.coupon) return applyPromoAmount(base, Number(invoicePromo.coupon.percent_off))
    const credit = (invoicePromo?.credits || []).find((c) => c.id === selectedCreditId)
    if (credit) return applyPromoAmount(base, Number(credit.percent_off))
    if (applyEventToInvoice && invoicePromo?.eventOffer) return applyPromoAmount(base, invoicePromo.eventOffer.percentOff)
    if (!applyPromoToInvoice || !invoicePromoCheck.eligible) return null
    return applyPromoAmount(base, invoicePromo.offer.percentOff)
  }, [invoiceAmountDraft, applyPromoToInvoice, applyEventToInvoice, applyCouponToInvoice, invoicePromoCheck, invoicePromo, selectedCreditId])

  const openInvoiceModal = (entityType, entity) => {
    const perSchool = entityType === 'organization' ? orgPerSchoolTotal(entity) : null
    const numericAmount = perSchool ? perSchool.total : (entity.price_amount || '').replace(/[^0-9.]/g, '')
    setInvoiceModal({ entityType, entityId: entity.id, entityName: entity.name, accountCode: entity.account_code })
    setInvoiceAmountDraft(numericAmount)
    setInvoiceBillingPeriodDraft(entity.price_period || 'monthly')
    setInvoiceDescriptionDraft(perSchool ? perSchool.label : '')
    setInvoiceDueDateDraft(entity.payment_due_date ? String(entity.payment_due_date).slice(0, 10) : '')
    setInvoicePoNumberDraft('')
    setInvoiceFeesDraft([])
    setInvoiceTaxDraft('')
    setInvoicePreviewError('')
    setInvoicePromo(null)
    setApplyPromoToInvoice(false)
    setApplyEventToInvoice(false)
    setApplyCouponToInvoice(false)
    setSelectedCreditId('')
    ;(async () => {
      try {
        const token = localStorage.getItem('voluntrack:auth_token')
        const res = await fetch(`${apiUrl}/invoices/admin/${entityType}/${entity.id}/promo`, { headers: { Authorization: `Bearer ${token}` } })
        if (!res.ok) return
        const data = await res.json()
        setInvoicePromo(data)
        // Pre-tick it: if an offer is running and this account qualifies, the
        // admin almost certainly means to honour what the signup page promised.
        if (data.eligible) setApplyPromoToInvoice(true)
        // A customer with a credit waiting almost always means to spend it,
        // and it can't be combined with the join offer anyway.
        if (data.credits?.length) { setSelectedCreditId(data.credits[0].id); setApplyPromoToInvoice(false) }
        // An account that came through an event code was promised its discount.
        else if (data.eventOffer) { setApplyEventToInvoice(true); setApplyPromoToInvoice(false) }
        // A coupon the customer already used is what they were promised: it
        // goes on this invoice, instead of any other discount.
        if (data.coupon) { setApplyCouponToInvoice(true); setApplyPromoToInvoice(false); setApplyEventToInvoice(false); setSelectedCreditId('') }
      } catch {}
    })()
  }

  // What the form asks for: sent as is to both Preview and Send, so the two
  // can't disagree.
  const invoiceRequestBody = () => JSON.stringify({
    entityType: invoiceModal.entityType,
    entityId: invoiceModal.entityId,
    amount: invoiceAmountDraft.trim(),
    billingPeriod: invoiceBillingPeriodDraft,
    description: invoiceDescriptionDraft.trim() || undefined,
    dueDate: invoiceDueDateDraft || undefined,
    poNumber: invoicePoNumberDraft.trim() || undefined,
    applyPromo: !applyCouponToInvoice && !selectedCreditId && !applyEventToInvoice && applyPromoToInvoice && invoicePromoCheck.eligible,
    applyEventCode: !applyCouponToInvoice && !selectedCreditId && applyEventToInvoice && Boolean(invoicePromo?.eventOffer),
    referralCreditId: (!applyCouponToInvoice && selectedCreditId) || undefined,
    applyCoupon: applyCouponToInvoice && Boolean(invoicePromo?.coupon),
    fees: invoiceFeesDraft,
    taxPercent: invoiceTaxDraft.trim() || undefined,
  })

  // The server prices it (discounts are never worked out here); nothing is
  // created or emailed.
  const previewInvoice = async (kind) => {
    if (!invoiceModal || !invoiceAmountDraft.trim() || !invoiceDescriptionDraft.trim()) return
    setPreviewingInvoice(true)
    setInvoicePreviewError('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: invoiceRequestBody(),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not preview the invoice.')
      if (kind === 'email') { setEmailPreview(data.email); return }
      const p = data.preview
      setInvoicePdf({
        title: `Preview: invoice to ${p.entityName}${p.contactEmail ? ` (will be emailed to ${p.contactEmail})` : ' (no contact email on file)'}`,
        filename: 'invoice-preview.pdf',
        pdf: { ...p, preview: true, invoiceNumber: 'PREVIEW' },
      })
    } catch (error) { setInvoicePreviewError(error.message) } finally { setPreviewingInvoice(false) }
  }

  const sendInvoice = async () => {
    if (!invoiceModal || !invoiceAmountDraft.trim() || !invoiceDescriptionDraft.trim()) return
    setSendingInvoice(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: invoiceRequestBody(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error('Failed')
      setInvoiceModal(null); setInvoiceAmountDraft(''); setInvoiceDescriptionDraft(''); setInvoiceDueDateDraft(''); setInvoicePoNumberDraft('')
      setInvoicePromo(null); setApplyPromoToInvoice(false); setApplyEventToInvoice(false); setApplyCouponToInvoice(false); setSelectedCreditId('')
      if (data.invoice?.hasContactEmail === false) {
        setToastMessage('Invoice created — no contact email on file, nothing was emailed')
      } else if (data.invoice?.emailSent === false) {
        setToastMessage('Invoice created, but the email failed to send — check email settings')
      } else {
        setToastMessage(data.invoice?.discountLabel ? `Invoice sent — $${Number(data.invoice.amount).toFixed(2)} after ${data.invoice.discountPercent}% off` : 'Invoice sent')
      }
      setToast(true)
    } catch { setToastMessage('Failed to send invoice'); setToast(true) } finally { setSendingInvoice(false) }
  }

  const openHistory = async (entityType, entity) => {
    setHistoryModal({ entityType, entityId: entity.id, entityName: entity.name, accountCode: entity.account_code })
    setLoadingHistory(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${entityType}/${entity.id}/history`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = res.ok ? await res.json() : { events: [] }
      setHistoryEvents(data.events || [])
      setHistoryPayTogether(Boolean(data.payTogether))
      setHistoryRefunds(data.refunds || [])
    } catch { setHistoryEvents([]); setHistoryRefunds([]) } finally { setLoadingHistory(false) }
  }

  const togglePayTogether = async () => {
    if (!historyModal) return
    const next = !historyPayTogether
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${historyModal.entityType}/${historyModal.entityId}/pay-together`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ allowed: next }),
      })
      if (!res.ok) throw new Error('Failed')
      setHistoryPayTogether(next)
      setToastMessage(next ? 'They can now pay several invoices in one payment' : 'Each invoice needs its own payment now'); setToast(true)
    } catch { setToastMessage('Could not save that'); setToast(true) }
  }

  // The customer's confirmation number couldn't be matched to a payment (#1312).
  const rejectClaim = async (invoiceId) => {
    const note = prompt('We couldn’t match this payment. What should they check? (sent to them, optional)')
    if (note === null) return
    setInvoiceActionId(invoiceId)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${invoiceId}/reject-claim`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ note }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Failed')
      await openHistory(historyModal.entityType, { id: historyModal.entityId, name: historyModal.entityName, account_code: historyModal.accountCode })
      setToastMessage('They’ve been told to check the number'); setToast(true)
    } catch (e) { setToastMessage(e.message || 'Could not update the invoice'); setToast(true) } finally { setInvoiceActionId(null) }
  }

  // "Yes, it's paid" (#1318): the payment for their confirmation number was
  // found. Marks it paid, and every other invoice paid in the same payment.
  const confirmClaim = async (invoiceId) => {
    setInvoiceActionId(invoiceId)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${invoiceId}/confirm-claim`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed')
      await openHistory(historyModal.entityType, { id: historyModal.entityId, name: historyModal.entityName, account_code: historyModal.accountCode })
      if (historyModal.entityType === 'school') loadSchools(); else loadOrganizations()
      setToastMessage(`Marked paid: ${(data.paid || []).join(', ')}. They’ve been emailed.`); setToast(true)
    } catch (e) { setToastMessage(e.message || 'Could not update the invoice'); setToast(true) } finally { setInvoiceActionId(null) }
  }

  // The payment shows at the bank but is still pending (#1320): the account
  // works meanwhile, and the main admin is reminded until someone decides.
  const markPending = async (invoiceId) => {
    setInvoiceActionId(invoiceId)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${invoiceId}/pending`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed')
      await openHistory(historyModal.entityType, { id: historyModal.entityId, name: historyModal.entityName, account_code: historyModal.accountCode })
      if (historyModal.entityType === 'school') loadSchools(); else loadOrganizations()
      setToastMessage(`Marked pending${data.unlocked ? ' and unlocked' : ''}: ${(data.pending || []).join(', ')}. You’ll be reminded until it clears.`); setToast(true)
    } catch (e) { setToastMessage(e.message || 'Could not update the invoice'); setToast(true) } finally { setInvoiceActionId(null) }
  }

  const resolveInvoice = async (invoiceId, status) => {
    setInvoiceActionId(invoiceId)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/invoices/admin/${invoiceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error('Failed')
      const waiting = await ownerOkNeeded(res)
      if (historyModal) await openHistory(historyModal.entityType, { id: historyModal.entityId, name: historyModal.entityName, account_code: historyModal.accountCode })
      if (historyModal?.entityType === 'school') loadSchools(); else loadOrganizations()
      setToastMessage(waiting || (status === 'paid' ? 'Invoice marked paid' : 'Invoice voided')); setToast(true)
    } catch { setToastMessage('Failed to update invoice'); setToast(true) } finally { setInvoiceActionId(null) }
  }

  const invoicePdfFields = (event) => ({
      invoiceNumber: event.invoice_number,
      poNumber: event.po_number,
      entityName: historyModal?.entityName,
      accountCode: historyModal?.accountCode,
      amount: event.amount,
      subtotal: event.subtotal,
      discountLabel: event.discount_label,
      billingPeriod: event.billing_period,
      description: event.description,
      dueDate: event.due_date,
      createdAt: event.created_at,
      charges: event.charges || null,
      status: event.invoice_status,
      paidAt: event.paid_at || null,
  })

  const downloadInvoicePdf = (event) => generateInvoicePDF(invoicePdfFields(event))

  const viewInvoicePdf = (event) => setInvoicePdf({
    title: `Invoice ${event.invoice_number} to ${historyModal?.entityName || ''}`,
    filename: `${event.invoice_number}.pdf`,
    pdf: invoicePdfFields(event),
  })

  // Every invoice on this account in one document, newest first (#944).
  const sentInvoices = historyEvents.filter((ev) => ev.event_type === 'invoice_sent' && ev.invoice_number)
  const viewAllInvoices = () => setInvoicePdf({
    title: `All ${sentInvoices.length} invoice${sentInvoices.length === 1 ? '' : 's'} for ${historyModal?.entityName || ''}`,
    filename: 'invoices.pdf',
    all: sentInvoices.map((ev) => invoicePdfFields(ev)),
  })

  const loadPaymentInstructions = useCallback(async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/payment-instructions`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        const data = await res.json()
        setPaymentDraft((prev) => ({ ...prev, ...data }))
      }
    } catch {}
  }, [])

  const savePaymentInstructions = async () => {
    setSavingPaymentInfo(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/payment-instructions`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(paymentDraft),
      })
      if (!res.ok) throw new Error('Failed')
      setToastMessage('Payment instructions updated'); setToast(true)
    } catch { setToastMessage('Failed to update payment instructions'); setToast(true) } finally { setSavingPaymentInfo(false) }
  }

  const loadEmailSettings = useCallback(async () => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/email`, { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (res.ok) { setEmailSettings(data); setEmailSettingsError('') }
      else { setEmailSettings(null); setEmailSettingsError(res.status === 401 ? 'Your admin session has expired — sign in again.' : (data.error || `Could not load email settings (error ${res.status}).`)) }
    } catch {
      setEmailSettings(null)
      setEmailSettingsError("Couldn't reach the server.")
    }
  }, [])

  // body is either new keys ({ brevoApiKey, smtpPassword }) or { clear: [field] }.
  const saveEmailKeys = async (body) => {
    setSavingEmailKeys(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/email`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save the email keys')
      setEmailSettings(data)
      setEmailKeyDraft({ brevoApiKey: '', smtpPassword: '' })
      setToastMessage(body.clear ? "Using Render's value again" : 'Email key saved — in use now')
    } catch (e) {
      setToastMessage(e.message || 'Could not save the email keys')
    } finally { setToast(true); setSavingEmailKeys(false) }
  }

  const sendTestEmail = async () => {
    setSendingTestEmail(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/email/test`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send a test email')
      setEmailSettings(data)
      setToastMessage(data.sent ? `Test email sent to ${data.to}` : `Test email failed: ${data.error}`)
    } catch (e) {
      setToastMessage(e.message || 'Could not send a test email')
    } finally { setToast(true); setSendingTestEmail(false) }
  }

  const loadPromo = useCallback(async () => {
    setLoadingPromo(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/promo/admin`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        const data = await res.json()
        setPromoDraft({ ...NO_PROMO, ...(data.offer || {}) })
        setPromoUsed(data.redemptionsUsed || 0)
      }
    } catch {} finally { setLoadingPromo(false) }
  }, [])

  const savePromo = async () => {
    setSavingPromo(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/promo`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...promoDraft,
          endsAt: promoDraft.endsAt || '',
          maxRedemptions: promoDraft.maxRedemptions === '' ? null : promoDraft.maxRedemptions,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      setPromoDraft({ ...NO_PROMO, ...data.offer })
      setPromoUsed(data.redemptionsUsed || 0)
      setToastMessage(data.offer.enabled ? 'Offer is live' : 'Offer saved (not running)')
      setToast(true)
    } catch (e) { setToastMessage(e.message || 'Failed to save the offer'); setToast(true) } finally { setSavingPromo(false) }
  }

  // Two steps on purpose: this fans out real email to every customer, so the
  // admin sees exactly who would be written to before anything is sent.
  const previewInvites = async (force = false) => {
    setSendingInvites(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/referral/admin/send-invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ dryRun: true, force }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      setInvitePreview({ ...data, force })
    } catch (e) { setToastMessage(e.message || 'Could not build the invite list'); setToast(true) } finally { setSendingInvites(false) }
  }

  const sendInvites = async () => {
    setSendingInvites(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/referral/admin/send-invites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ force: invitePreview?.force === true }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed')
      setInvitePreview(null)
      const failed = data.failed?.length ? `, ${data.failed.length} failed` : ''
      setToastMessage(`Sent ${data.sent} invite${data.sent === 1 ? '' : 's'}${data.skipped ? `, ${data.skipped} skipped` : ''}${failed}`)
      setToast(true)
    } catch (e) { setToastMessage(e.message || 'Could not send the invites'); setToast(true) } finally { setSendingInvites(false) }
  }

  const loadBlueprints = useCallback(async () => {
    setLoadingBlueprints(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/blueprint-docs`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) {
        const data = await res.json()
        setBlueprints(Array.isArray(data.docs) ? data.docs : BLUEPRINT_DOCS)
        setBlueprintsEditable(true)
        setBlueprintsProblem(null)
      } else {
        // Show the shipped links read-only rather than an empty tab, and keep
        // the status so the notice can say what actually went wrong.
        setBlueprints(BLUEPRINT_DOCS)
        setBlueprintsEditable(false)
        setBlueprintsProblem(res.status)
      }
    } catch {
      setBlueprints(BLUEPRINT_DOCS)
      setBlueprintsEditable(false)
      setBlueprintsProblem('network')
    } finally { setLoadingBlueprints(false) }
  }, [])

  // One endpoint, one list: adding and removing both send the whole list, so
  // the saved value is always exactly what the tab is showing.
  const saveBlueprints = async (docs) => {
    setSavingBlueprints(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/blueprint-docs`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ docs }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not save the blueprints')
      setBlueprints(data.docs)
      return true
    } catch (e) {
      setToastMessage(e.message || 'Could not save the blueprints')
      setToast(true)
      return false
    } finally { setSavingBlueprints(false) }
  }

  const addBlueprint = async () => {
    const title = blueprintDraft.title.trim()
    const url = blueprintDraft.url.trim()
    const summary = blueprintDraft.summary.trim()
    if (!title || !url) {
      setToastMessage('A blueprint needs a title and an https link.')
      setToast(true)
      return
    }
    const saved = await saveBlueprints([...blueprints, { title, url, summary }])
    if (saved) {
      setBlueprintDraft({ title: '', url: '', summary: '' })
      setToastMessage('Blueprint added')
      setToast(true)
    }
  }

  const removeBlueprint = async (url) => {
    if (!confirm('Remove this blueprint link?')) return
    const saved = await saveBlueprints(blueprints.filter((doc) => doc.url !== url))
    if (saved) {
      setToastMessage('Blueprint removed')
      setToast(true)
    }
  }

  const loadOfficeHours = useCallback(async () => {
    setLoadingOfficeHours(true)
    try {
      const res = await fetch(`${apiUrl}/settings/office-hours`)
      if (res.ok) setOfficeHoursDraft(await res.json())
    } catch {} finally {
      setLoadingOfficeHours(false)
    }
  }, [])

  // The admin activity log (#909) records tab visits the admin actually made,
  // not the background loads every tab does on start-up.
  useEffect(() => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token || !tab) return
    fetch(`${apiUrl}/admin/team/seen/${encodeURIComponent(tab)}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {})
  }, [tab])

  // Loads whichever tab's data is lazy-fetched — runs on mount for a
  // deep link (e.g. /admin/schools) and again on every tab switch.
  useEffect(() => {
    // The box is shared by the Schools and Organizations tabs; a query left
    // over from the other tab would silently hide every row.
    setCustomerSearch('')
    if (tab === 'schools') loadSchools()
    else if (tab === 'signup-codes') loadInvites()
    else if (tab === 'organizations') loadOrganizations()
    else if (SETTINGS_TABS.includes(tab)) { loadOfficeHours(); loadPaymentInstructions(); loadPromo(); loadEmailSettings() }
    // The inbox annotates a quoted coupon with whether it is the live one.
    else if (tab === 'inbox') loadPromo()
    else if (tab === 'signup-stats') loadUserStats()
    else if (tab === 'api') loadApiInfo()
    else if (tab === 'blueprint') loadBlueprints()
  }, [tab, loadSchools, loadInvites, loadOrganizations, loadOfficeHours, loadPaymentInstructions, loadPromo, loadEmailSettings, loadUserStats, loadApiInfo, loadBlueprints])

  // One box filters both customer lists — name, contact email, or the account
  // ID an admin has just read off an incoming bank transfer — plus the filters
  // in the address (#1339: ?pay=&stage=, and ?due=month #1316, ?claims=1
  // #1318, ?risk=1 #1335 from Today's cards), which the team can save.
  const { filter: customerFilter, stageOf, active: customerFilterOn } = useCustomerFilter(customerSearch)
  const matchesSchool = (entity) => matchesFilter(entity, customerFilter, stageOf('school', entity.id))
  const matchesOrg = (entity) => matchesFilter(entity, customerFilter, stageOf('organization', entity.id))

  const saveOfficeHours = async () => {
    if (!officeHoursDraft.days.trim() || !officeHoursDraft.hours.trim()) return
    setSavingOfficeHours(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/settings/office-hours`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(officeHoursDraft),
      })
      if (!res.ok) throw new Error('Failed')
      setToastMessage('Office hours updated'); setToast(true)
    } catch { setToastMessage('Failed to update office hours'); setToast(true) } finally { setSavingOfficeHours(false) }
  }

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) return
      const res = await fetch(`${apiUrl}/contact/admin/threads`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setThreads(data.threads || [])
      setInboxTeam({ admins: data.admins || [], me: data.me || null })
    } catch {} finally {
      setLoadingThreads(false)
    }
  }, [])

  // An Inbox delete the owner just approved (#1168) leaves the list.
  useEffect(() => {
    window.addEventListener('voluntrack:approved-action', loadThreads)
    return () => window.removeEventListener('voluntrack:approved-action', loadThreads)
  }, [loadThreads])

  const loadReviews = useCallback(async () => {
    setLoadingReviews(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      if (!token) return
      const res = await fetch(`${apiUrl}/reviews/admin/list`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) return
      const data = await res.json()
      setReviews(data.reviews || [])
    } catch {} finally {
      setLoadingReviews(false)
    }
  }, [])

  const unpublishReview = async (id) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/reviews/admin/${id}/approve`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ approved: false }),
      })
      if (!res.ok) throw new Error('Failed')
      await loadReviews()
    } catch { setToastMessage('Failed to update review'); setToast(true) }
  }

  const openSchedule = (r) => {
    setSchedulingId(r.id)
    setScheduleDraft({
      publishAt: r.publish_at ? r.publish_at.slice(0, 10) : format(new Date(), 'yyyy-MM-dd'),
      removeAfterDays: 30,
    })
  }

  const confirmSchedule = async (id) => {
    const removeAfterDays = Number(scheduleDraft.removeAfterDays)
    if (!Number.isInteger(removeAfterDays) || removeAfterDays < 1 || removeAfterDays > 365) {
      setToastMessage('Remove-after must be 1–365 days'); setToast(true); return
    }
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/reviews/admin/${id}/approve`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ publishAt: scheduleDraft.publishAt, removeAfterDays }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Failed')
      setSchedulingId(null)
      await loadReviews()
    } catch (e) { setToastMessage(e.message || 'Failed to schedule review'); setToast(true) }
  }

  // Friend or family of the founder: labelled on the home page (FTC rule).
  const toggleInsider = async (r) => {
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/reviews/admin/${r.id}/insider`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ insider: !r.insider }),
      })
      if (!res.ok) throw new Error('Failed')
      setReviews((prev) => prev.map((x) => (x.id === r.id ? { ...x, insider: !r.insider } : x)))
    } catch { setToastMessage('Could not update the review'); setToast(true) }
  }

  const deleteReview = async (id) => {
    if (!confirm('Delete this review permanently?')) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/reviews/admin/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed')
      setReviews((prev) => prev.filter((r) => r.id !== id))
    } catch { setToastMessage('Failed to delete review'); setToast(true) }
  }

  useEffect(() => {
    loadSchools()
  }, [loadSchools])

  useEffect(() => {
    loadReviews()
  }, [loadReviews])

  useEffect(() => {
    loadThreads()
  }, [loadThreads])

  // /admin/inbox?thread=<id> (the new-message email links here) opens that
  // conversation once the inbox has loaded.
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedThread = searchParams.get('thread')
  // /admin/schools?q=… and /admin/organizations?q=… (from the admin search,
  // #1227) fill that tab's search box once, then tidy the address.
  const linkedSearch = searchParams.get('q')
  useEffect(() => {
    if (linkedSearch == null || (tab !== 'schools' && tab !== 'organizations')) return
    setCustomerSearch(linkedSearch)
    const next = new URLSearchParams(searchParams); next.delete('q'); setSearchParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, [linkedSearch, tab])
  // /admin/schools?crm=<id> and /admin/organizations?crm=<id> (a task's link,
  // #1266) open that customer's notes; closing tidies the address.
  const linkedCrm = searchParams.get('crm')
  useEffect(() => {
    if (!linkedCrm || (tab !== 'schools' && tab !== 'organizations')) return
    setCrmFor({ kind: tab === 'schools' ? 'school' : 'organization', id: linkedCrm })
  }, [linkedCrm, tab])
  // Inbox topic filter (#1065), kept in the address: /admin/inbox?topic=bug.
  // A linked thread always shows, whatever the filter.
  const inboxTopic = INBOX_TOPICS.some(([k]) => k === searchParams.get('topic')) ? searchParams.get('topic') : 'all'
  const setInboxTopic = (k) => {
    const next = new URLSearchParams(searchParams)
    if (k === 'all') next.delete('topic'); else next.set('topic', k)
    next.delete('thread')
    setSearchParams(next, { replace: true })
  }
  const topicCounts = Object.fromEntries(INBOX_TOPICS.map(([k]) => [k, k === 'all' ? threads.length : threads.filter((t) => threadTopic(t) === k).length]))
  // Who has it and where it stands (#1164), also in the address (?who=mine).
  const inboxWho = INBOX_WHO.some(([k]) => k === searchParams.get('who')) ? searchParams.get('who') : 'all'
  const setInboxWho = (k) => {
    const next = new URLSearchParams(searchParams)
    if (k === 'all') next.delete('who'); else next.set('who', k)
    next.delete('thread')
    setSearchParams(next, { replace: true })
  }
  const whoMatches = (t, k) => (k === 'all' ? true
    : k === 'mine' ? t.assigned_to === inboxTeam.me && t.state !== 'done'
      : k === 'unassigned' ? !t.assigned_to && t.state !== 'done'
        : (t.state || 'open') === k)
  const topicThreads = inboxTopic === 'all' ? threads : threads.filter((t) => threadTopic(t) === inboxTopic)
  const whoCounts = Object.fromEntries(INBOX_WHO.map(([k]) => [k, topicThreads.filter((t) => whoMatches(t, k)).length]))
  const shownThreads = threads.filter((t) => t.thread_id === linkedThread || ((inboxTopic === 'all' || threadTopic(t) === inboxTopic) && whoMatches(t, inboxWho)))
  const patchThread = (id, patch) => setThreads((prev) => prev.map((t) => (t.thread_id === id ? { ...t, ...patch } : t)))
  const openedLinked = useRef(null)
  useEffect(() => {
    if (!linkedThread || openedLinked.current === linkedThread) return
    if (!threads.some((t) => t.thread_id === linkedThread)) return
    openedLinked.current = linkedThread
    // toggleThreadMessages is defined further down; by the time this runs
    // (after render, with threads loaded) it exists.
    if (expandedThreadId !== linkedThread) toggleThreadMessages(linkedThread)
    setTimeout(() => document.getElementById(`thread-${linkedThread}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once per linked thread, when the list arrives
  }, [linkedThread, threads])

  // Show access denied if user is not authorized
  if (!isAuthorized) {
    return (
      <AppLayout title="Admin" subtitle="Access denied">
        <Card>
          <div className="text-center py-12">
            <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 grid place-items-center text-red-600 mx-auto mb-4">
              <XCircle className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-semibold text-earth-900 dark:text-earth-100 mb-2">Access Denied</h2>
            <p className="text-earth-600 dark:text-earth-400 mb-6">
              You don't have permission to access this area.
            </p>
            <button onClick={() => nav(-1)} className="btn-primary">
              Go Back
            </button>
          </div>
        </Card>
      </AppLayout>
    )
  }


  const toggleDraft = (threadId) => {
    setDrafts((prev) => {
      const next = { ...prev }
      if (next[threadId]) {
        delete next[threadId]
      } else {
        const thread = threads.find((t) => t.thread_id === threadId)
        const lang = replyLanguage(thread)
        setDraftLangs((l) => ({ ...l, [threadId]: lang }))
        next[threadId] = generateDraft(thread, SIGNUP_ORIGIN, lang)
      }
      return next
    })
  }

  const toggleThreadMessages = async (threadId) => {
    if (expandedThreadId === threadId) {
      setExpandedThreadId(null)
      return
    }
    setExpandedThreadId(threadId)
    if (threadMessages[threadId]) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/contact/admin/threads/${threadId}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed to load conversation')
      const data = await res.json()
      setThreadMessages((prev) => ({ ...prev, [threadId]: data.messages || [] }))
    } catch {
      setToastMessage('Could not load full conversation')
      setToast(true)
      setExpandedThreadId(null)
    }
  }

  const copyDraft = async (threadId) => {
    try {
      await navigator.clipboard.writeText(drafts[threadId])
      setCopiedIdx(threadId)
      setTimeout(() => setCopiedIdx((cur) => (cur === threadId ? null : cur)), 2000)
    } catch {
      setToastMessage('Could not copy — select and copy the text manually.')
      setToast(true)
    }
  }

  const copyApiText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text)
      setApiCopied(key)
      setTimeout(() => setApiCopied((cur) => (cur === key ? '' : cur)), 2000)
    } catch {
      setToastMessage('Could not copy — select and copy the text manually.')
      setToast(true)
    }
  }

  const removeThread = async (threadId) => {
    if (!confirm('Delete this entire conversation?')) return
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/contact/admin/threads/${threadId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) throw new Error('Failed to delete')
      const waiting = await ownerOkNeeded(res)
      if (waiting) { setToastMessage(waiting); setToast(true); return }
      setThreads((prev) => prev.filter((t) => t.thread_id !== threadId))
    } catch {
      setToastMessage('Failed to delete conversation')
      setToast(true)
    }
  }

  const sendDraft = async (threadId) => {
    const draft = drafts[threadId]
    if (!draft) return
    const thread = threads.find((t) => t.thread_id === threadId)
    const replySubject = topicIn(draftLangs[threadId] || 'en', thread?.subject || '')
    setSendingIds((prev) => new Set(prev).add(threadId))
    setSendErrors((prev) => { const next = { ...prev }; delete next[threadId]; return next })
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/contact/admin/threads/${threadId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: draft, subject: replySubject || undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to send')
      if (!data.sent) throw new Error('Reply saved, but the email could not be delivered')
      setDrafts((prev) => { const next = { ...prev }; delete next[threadId]; return next })
      setToastMessage('Reply sent')
      setToast(true)
      loadThreads()
    } catch (e) {
      setSendErrors((prev) => ({ ...prev, [threadId]: e.message }))
      setToastMessage(e.message)
      setToast(true)
    } finally {
      setSendingIds((prev) => { const next = new Set(prev); next.delete(threadId); return next })
    }
  }

  return (
    <AppLayout
      title={ADMIN_TAB_GROUPS.flatMap((g) => g.tabs).find((t) => t.id === tab)?.heading || ADMIN_TAB_GROUPS.flatMap((g) => g.tabs).find((t) => t.id === tab)?.label || 'Manage schools'}
      subtitle={tab === 'today' ? new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : tab === 'tasks' ? 'The team’s to-do list and follow-ups' : tab === 'pay' ? 'Check-ins, hours and pay for co-admins' : tab === 'access' ? 'What you can use, next to the owner' : tab === 'money' ? 'Money in, owed and renewals coming up' : tab === 'launch' ? 'What must work before launch day, Feb 28' : tab === 'search' ? 'Find people, schools, organizations and events' : tab === 'inbox' ? `${threads.length} conversation${threads.length === 1 ? '' : 's'}` : tab === 'chat' ? 'Talk with the other admins' : tab === 'calendar' ? 'Book team, school and organization meetings without clashes' : tab === 'help-desk' ? 'Live chat with people who need help' : tab === 'feedback' ? 'Bug reports and feature requests from the Contact page' : tab === 'reviews' ? `${reviews.length} review${reviews.length === 1 ? '' : 's'} submitted` : tab === 'incidents' ? `${incidents.length} incident${incidents.length === 1 ? '' : 's'} logged` : tab === 'signup-codes' ? `Registration and upgrade codes · ${invites.length} invite${invites.length === 1 ? '' : 's'} sent` : tab === 'events' ? 'Sessions for school staff' : tab === 'event-codes' ? 'One code per team member for an event' : tab === 'walk-ins' ? 'Walk-in check-ins and codes stuck on a limit' : tab === 'org-events' ? 'Events for districts, school networks and nonprofits' : tab === 'organizations' ? `${organizations.length} organization${organizations.length === 1 ? '' : 's'}` : tab === 'maintenance' ? 'Pause changes across the site' : tab === 'owner-ok' ? 'Which co-admin actions wait for your OK' : tab === 'office-hours' ? 'Shown on the public Contact page' : tab === 'join-offer' ? 'A discount for new schools and organizations' : tab === 'referrals' ? 'Email customers their referral code' : tab === 'payment-instructions' ? 'How schools and organizations pay you' : tab === 'email' ? 'The email provider and its keys' : tab === 'test-accounts' ? 'Try the live site as each kind of account' : tab === 'admin-team' ? 'Admins, what they can use, and what they did' : tab === 'site-health' ? 'Live checks, app errors and site insights' : tab === 'people' ? 'Find a user by name, email or account ID' : tab === 'signup-stats' ? (userStats ? `${userStats.total} ${userStats.total === 1 ? 'person has' : 'people have'} registered` : 'Who has registered') : tab === 'api' ? `${apiRoutes.length} route${apiRoutes.length === 1 ? '' : 's'} live` : tab === 'reports' ? 'Volunteer tasks people reported' : tab === 'blueprint' ? 'How this app is built, end to end' : `${schools.length} school${schools.length === 1 ? '' : 's'} registered`}
      actionWide
      action={
        <AdminTabNav
          tab={tab}
          can={can}
          badges={{ chat: chatUnread, 'help-desk': helpWaiting, incidents: activeIncidentCount }}
          onIncidents={loadIncidents}
        />
      }
    >
      {/* The attention bar, My work row and requests waiting for the OK live
          on Today only (the owner's wish, Dec 9); the tab badges still alert. */}
      {tab === 'today' && (
        <>
          <AdminAttentionBar />
          <AdminDesk />
          {access?.temporary?.length > 0 && (
            <p className="mb-4 text-xs text-earth-500" data-testid="temp-access-note">
              For a while you can also use: {access.temporary.map((t) => `${AREA_LABELS[t.area] || t.area} (until ${new Date(t.expiresAt).toLocaleDateString([], { month: 'short', day: 'numeric' })})`).join(', ')}.
            </p>
          )}
          <OwnerApprovalsCard />
        </>
      )}
      {tab === 'inbox' && !loadingThreads && !checkInLocked && (
        <SpotlightTour storageKey="voluntrack:tour-seen:admin" steps={ADMIN_TOUR_STEPS} />
      )}
      {!access && tab !== 'today' ? (
        <Card data-testid="admin-access-loading"><p className="text-center text-earth-400 py-8">Checking what you can use…</p></Card>
      ) : checkInLocked ? (
        <CheckInFirst tab={tab} access={access} />
      ) : tab === 'reviews' ? (
        loadingReviews ? (
          <Card><p className="text-center text-earth-400 py-8">Loading reviews…</p></Card>
        ) : reviews.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <Star className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">No reviews yet</p>
              <p className="text-sm mt-1">Reviews submitted by users will appear here.</p>
            </div>
          </Card>
        ) : (
          <div className="space-y-4">
            {reviews.map((r) => {
              const status = r.status || (r.approved ? 'live' : 'pending')
              const STATUS_STYLE = {
                pending: { label: 'Awaiting reviewer', cls: 'bg-amber-500/10 text-amber-400' },
                declined: { label: 'Declined by reviewer', cls: 'bg-red-500/10 text-red-400' },
                awaiting_admin: { label: 'Ready for approval', cls: 'bg-blue-500/10 text-blue-400' },
                scheduled: { label: 'Scheduled', cls: 'bg-amber-500/10 text-amber-400' },
                live: { label: 'Live · public', cls: 'bg-emerald-500/10 text-emerald-400' },
                expired: { label: 'Expired', cls: 'bg-earth-500/10 text-earth-400' },
              }[status]
              const canSchedule = status === 'awaiting_admin' || status === 'scheduled' || status === 'expired'
              return (
                <Card key={r.id} padded={false} className="p-5">
                  <div className="flex items-start gap-4">
                    <div className="flex gap-1 shrink-0">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} className={`w-5 h-5 ${n <= r.rating ? 'fill-brand-400 text-brand-400' : 'text-earth-600'}`} />
                      ))}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-earth-300">{r.name || `Anonymous${r.role ? ` (${r.role})` : ''}`}</span>
                        {r.email && <span className="text-xs text-earth-500">{r.email}</span>}
                        {(/@test\.com$/i.test(r.email || '') || r.role === 'admin') && <span className="text-xs text-amber-300">Test or admin account: never shown on the home page</span>}
                        <span className="text-xs text-earth-500">{new Date(r.created_at).toLocaleString()}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_STYLE.cls}`}>
                          {STATUS_STYLE.label}
                        </span>
                        {(status === 'live' || status === 'scheduled' || status === 'expired') && r.publish_at && r.expires_at && (
                          <span className="text-xs text-earth-500">
                            {new Date(r.publish_at).toLocaleDateString()} – {new Date(r.expires_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                      {r.comment && (
                        <p className="mt-2 text-sm text-earth-300 whitespace-pre-wrap">{r.comment}</p>
                      )}
                      {!r.comment && (
                        <p className="mt-2 text-xs text-earth-500 italic">No comment left</p>
                      )}
                      {schedulingId === r.id && (
                        <div className="mt-3 flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
                          <label className="text-xs text-earth-400">
                            Show starting
                            <input
                              type="date"
                              value={scheduleDraft.publishAt}
                              onChange={(e) => setScheduleDraft((d) => ({ ...d, publishAt: e.target.value }))}
                              className="mt-1 block rounded-lg border border-white/10 bg-slate-900/70 px-2 py-1.5 text-sm text-white"
                            />
                          </label>
                          <label className="text-xs text-earth-400">
                            Remove after (days)
                            <input
                              type="number"
                              min={1}
                              max={365}
                              value={scheduleDraft.removeAfterDays}
                              onChange={(e) => setScheduleDraft((d) => ({ ...d, removeAfterDays: e.target.value }))}
                              className="mt-1 block w-24 rounded-lg border border-white/10 bg-slate-900/70 px-2 py-1.5 text-sm text-white"
                            />
                          </label>
                          <button onClick={() => confirmSchedule(r.id)} className="btn-sm btn-primary">Confirm</button>
                          <button onClick={() => setSchedulingId(null)} className="btn-sm btn-ghost">Cancel</button>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {(status === 'live' || status === 'scheduled') && (
                        <button onClick={() => unpublishReview(r.id)} className="p-2 rounded-lg text-amber-400 hover:bg-amber-500/10" title="Unpublish">
                          <XCircle className="w-4 h-4" />
                        </button>
                      )}
                      {canSchedule && (
                        <button onClick={() => openSchedule(r)} className="p-2 rounded-lg text-emerald-400 hover:bg-emerald-500/10" title={status === 'expired' ? 'Reschedule' : 'Approve & schedule'}>
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button onClick={() => toggleInsider(r)} aria-pressed={Boolean(r.insider)} className={`btn-sm ${r.insider ? 'btn-secondary text-amber-300' : 'btn-ghost'}`} title="Written by a friend or family member of the founder: shown with a label, left out of the rating">
                        {r.insider ? 'Friend of the founder ✓' : 'Friend or family?'}
                      </button>
                      <button onClick={() => deleteReview(r.id)} className="p-2 rounded-lg text-red-400 hover:bg-red-500/10" title="Delete">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        )
      ) : tab === 'schools' ? (
        loadingSchools ? (
          <Card><p className="text-center text-earth-400 py-8">Loading schools…</p></Card>
        ) : schools.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <School className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">No schools registered</p>
              <p className="text-sm mt-1">Schools will appear here when they register.</p>
              <button onClick={() => { setInviteKind('school'); setShowInviteModal(true) }} className="btn-primary inline-flex mt-4">Invite a school</button>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 mb-4">
              {(() => {
                const upcoming = schools
                  .filter((s) => s.payment_due_date && s.payment_status !== 'paid' && s.plan !== 'club')
                  .map((s) => ({ ...s, daysLeft: Math.ceil((parseISO(String(s.payment_due_date).slice(0, 10)) - new Date()) / (1000 * 60 * 60 * 24)) }))
                  .filter((s) => s.daysLeft >= 0 && s.daysLeft <= 10)
                  .sort((a, b) => a.daysLeft - b.daysLeft)
                if (upcoming.length > 0) {
                  const soonest = upcoming[0]
                  return (
                    <div className="w-full p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-sm mb-2">
                      <Calendar className="w-4 h-4 inline mr-1" />
                      {upcoming.length} school{upcoming.length === 1 ? '' : 's'} with payment due within 10 days — soonest is <strong>{soonest.name}</strong> in <strong>{soonest.daysLeft} day{soonest.daysLeft === 1 ? '' : 's'}</strong>
                    </div>
                  )
                }
                return null
              })()}
              <button onClick={exportCsv} className="btn-sm btn-ghost">
                <Download className="w-3.5 h-3.5 mr-1" /> Export CSV
              </button>
              <button onClick={() => adminDownload('/invoices/admin/export', 'voluntrack-invoices.csv').catch((e) => window.alert(e.message))} className="btn-sm btn-ghost">
                <Download className="w-3.5 h-3.5 mr-1" /> Invoices CSV
              </button>
              <PayAheadDiscountButton />
              <BankStatementMatcher onPaid={() => { loadSchools(); loadOrganizations() }} />
              <button onClick={() => { setNotifySchoolId(null); setShowNotifyModal(true) }} className="btn-sm btn-ghost">
                <Bell className="w-3.5 h-3.5 mr-1" /> Notify all schools
              </button>
              <button onClick={() => setShowSentNotices(true)} className="btn-sm btn-ghost">
                <History className="w-3.5 h-3.5 mr-1" /> Sent notices
              </button>
              <button onClick={() => setAnnounceAudience('schools')} className="btn-sm btn-ghost">
                <Megaphone className="w-3.5 h-3.5 mr-1" /> Announcement
              </button>
              <button onClick={() => { setInviteKind('school'); setShowInviteModal(true) }} className="btn-sm btn-primary ml-auto">
                <UserPlus className="w-3.5 h-3.5 mr-1" /> Invite school
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-earth-400 shrink-0" />
              <input
                className="input flex-1"
                placeholder="Search by name, email, or account ID…"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
              />
            </div>
            <CustomerFilterBar kind="school" search={customerSearch} setSearch={setCustomerSearch} shown={schools.filter(matchesSchool).length} total={schools.length} isMain={!!access?.isMain} userId={user?.id} />
            {customerFilterOn && schools.filter(matchesSchool).length === 0 && (
              <p className="text-sm text-earth-500 text-center py-8">{customerSearch.trim() && Object.keys(customerFilter).length === 1 ? <>No schools match “{customerSearch.trim()}”.</> : 'No schools match this filter.'}</p>
            )}
            <div className="flex items-center justify-end">
              <button type="button" className="text-xs text-brand-400 hover:underline" onClick={() => pickAll('school', schools.filter(matchesSchool))} data-testid="bulk-pick-all">Pick all {schools.filter(matchesSchool).length} shown for an email</button>
            </div>
            <BulkEmailBar picked={bulkPicked} onOpen={() => setBulkOpen(true)} onClear={() => setBulkPicked([])} />
            {schools.filter(matchesSchool).map((s) => (
              <Card key={s.id} padded={false} className="p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input type="checkbox" className="shrink-0" checked={isPicked('school', s.id)} onChange={() => togglePick('school', s)} aria-label={`Pick ${s.name} for an email`} data-testid="bulk-pick" />
                    <School className="w-8 h-8 text-brand-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm">{s.name}</p>
                      <CrmBadge kind="school" id={s.id} />
                      <p className="text-xs text-earth-400">
                        {s.account_code && <>Account ID: <span className="font-mono">{s.account_code}</span> · </>}
                        Code: <span className="font-mono">{s.pin}</span>
                        {s.contact_email && ` · ${s.contact_email}`}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        <span className="text-xs text-earth-500">
                          <Users className="w-3 h-3 inline mr-1" />
                          {Number(s.student_count) || 0} student{Number(s.student_count) === 1 ? '' : 's'} ·
                          Joined {new Date(s.created_at).toLocaleDateString()}
                        </span>
                        {/* A free club never pays, so no payment badge for it. */}
                        {s.plan !== 'club' && <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          s.payment_status === 'paid'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : s.payment_status === 'pending'
                            ? 'bg-blue-500/10 text-blue-400'
                            : s.payment_status === 'rejected'
                            ? 'bg-red-500/10 text-red-400'
                            : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {s.payment_status === 'paid' ? (s.trial_ends_at ? `Free trial until ${new Date(s.trial_ends_at).toLocaleDateString()}` : 'Paid') : s.payment_status === 'pending' ? 'Pending review' : s.payment_status === 'rejected' ? 'Rejected' : 'Unpaid'}
                        </span>}
                        {s.at_risk && (
                          <button type="button" onClick={() => setCrmFor({ kind: 'school', id: s.id })} data-testid="risk-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25" title={`No hours, sign-ins or new students for 30 days${s.last_active_at ? ` (last active ${new Date(s.last_active_at).toLocaleDateString()})` : ''}. Open their notes.`}>
                            At risk
                          </button>
                        )}
                        {s.renewal_stopped_at && (
                          <button type="button" onClick={() => openHistory('school', s)} data-testid="renewal-stopped-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-500/15 text-red-300 hover:bg-red-500/25" title="They pressed Stop renewing. Don't send invoices for later periods; close it with Cancel plan in Payment history when it ends.">
                            Stopped renewing ({new Date(s.renewal_stopped_at).toLocaleDateString([], { month: 'short', day: 'numeric' })})
                          </button>
                        )}
                        {s.claims_waiting > 0 && (
                          <button type="button" onClick={() => openHistory('school', s)} data-testid="claims-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-500/20 text-amber-400 hover:bg-amber-500/30" title="They sent a bank confirmation number. Open Payment history to check it.">
                            Says paid ({s.claims_waiting})
                          </button>
                        )}
                        {s.founding_number && (
                          <span data-testid="founding-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-400/15 text-amber-300" title={s.founding_listed ? 'Founding club, listed on /founding-clubs' : 'Founding club, not listed on /founding-clubs'}>
                            Founding #{s.founding_number}{s.founding_listed ? ' · listed' : ''}
                          </span>
                        )}
                        {s.founding_excluded && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-earth-500/15 text-earth-300" title="Taken out of the founding clubs (a practice school)">Not a founding club</span>
                        )}
                        {s.plan === 'club' && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/15 text-brand-300" title="Free club plan: up to 50 students, never payment-locked">Free club</span>
                        )}
                        {s.had_trial_at && !s.trial_ends_at && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-earth-500/15 text-earth-300" title="A school gets one free trial; a trial upgrade code is refused">Had a free trial ({new Date(s.had_trial_at).toLocaleDateString()})</span>
                        )}
                        {s.price_amount && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/10 text-brand-400">
                            {s.price_amount}{s.price_period === 'monthly' ? ' / month' : s.price_period === 'yearly' ? ' / year' : s.price_period === 'one_time' ? ' one-time' : ''}
                          </span>
                        )}
                        {s.payment_due_date && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-earth-500/10 text-earth-400">
                            Due {fmtDate(String(s.payment_due_date).slice(0, 10))}
                          </span>
                        )}
                      </div>
                      {s.payment_confirmation_ref && s.payment_status === 'pending' && (
                        <p className="text-xs text-earth-500 mt-0.5">Ref: <span className="font-mono">{s.payment_confirmation_ref}</span></p>
                      )}
                      {s.payment_notes && (
                        <p className="text-xs text-earth-500 mt-0.5">{s.payment_notes}</p>
                      )}
                      {s.admin_notes && (
                        <p className="text-xs text-amber-500/80 mt-0.5 flex items-start gap-1">
                          <ShieldCheck className="w-3 h-3 mt-0.5 shrink-0" />
                          <span><span className="font-medium">Internal note (admin only):</span> {s.admin_notes}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 sm:shrink-0">
                    {s.payment_status === 'paid' ? (
                      <button onClick={() => markUnpaid(s.id)} className="text-amber-400 hover:text-amber-300 p-2" title="Mark as unpaid">
                        <CreditCard className="w-4 h-4" />
                      </button>
                    ) : (
                      <button onClick={() => { setPayModal(s.id); setPayNotes('') }} className="text-emerald-400 hover:text-emerald-300 p-2" title="Mark as paid">
                        <CreditCard className="w-4 h-4" />
                      </button>
                    )}
                    {s.payment_status === 'pending' && (
                      <button onClick={() => rejectPayment(s.id)} className="text-red-400 hover:text-red-300 p-2" title="Reject payment confirmation">
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => openInvoiceModal('school', s)} className="text-brand-400 hover:text-brand-300 p-2" title="Send invoice">
                      <Receipt className="w-4 h-4" />
                    </button>
                    <button onClick={() => openHistory('school', s)} className="text-earth-400 hover:text-earth-300 p-2" title="Payment history">
                      <History className="w-4 h-4" />
                    </button>
                    <CrmButton kind="school" id={s.id} onClick={() => setCrmFor({ kind: 'school', id: s.id })} />
                    {/* The rest under More, so the card isn't a wall of icons (#1627). */}
                    <ActionMenu
                      label="More"
                      buttonClassName="px-2 py-1.5 text-xs font-medium text-earth-400 hover:text-earth-200 rounded-lg"
                      items={[
                        { key: 'notify', icon: Bell, label: 'Notify this school', onClick: () => { setNotifySchoolId(s.id); setNotifyAmount(s.price_amount || ''); setNotifyBillingPeriod(s.price_period || 'monthly'); setShowNotifyModal(true) } },
                        { key: 'price', icon: DollarSign, label: s.price_amount ? `Price (${s.price_amount})` : 'Set price', onClick: () => { setPriceModal(s.id); setPriceAmountDraft(s.price_amount || ''); setPricePeriodDraft(s.price_period || 'monthly') } },
                        { key: 'due', icon: Calendar, label: s.payment_due_date ? 'Change due date' : 'Set due date', onClick: () => { setDueDateModal(s.id); setDueDateDraft(s.payment_due_date ? String(s.payment_due_date).slice(0, 10) : '') } },
                        { key: 'coupons', icon: Ticket, label: 'Coupons', onClick: () => setCouponsFor({ entityType: 'school', entity: s }) },
                        { key: 'note', icon: ShieldCheck, label: s.admin_notes ? 'Edit internal note' : 'Internal note', onClick: () => { setNoteModal(s.id); setNoteDraft(s.admin_notes || '') } },
                        { key: 'plan', icon: School, label: s.plan === 'club' ? 'Upgrade to school' : 'Make free club', title: s.plan === 'club' ? 'Move to the paid school plan (then invoice it)' : 'Move to the free club plan (50 students, never locked)', onClick: () => setSchoolPlan(s.id, s.plan === 'club' ? 'school' : 'club', s.name) },
                        (s.founding_number || s.founding_excluded) && { key: 'founding', icon: Star, label: s.founding_excluded ? 'Count as founding club' : 'Not a founding club', onClick: () => setFoundingExcluded(s, !s.founding_excluded) },
                        { key: 'delete', icon: Trash2, label: 'Delete school', danger: true, onClick: () => deleteSchool(s.id, s.name) },
                      ]}
                    />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'signup-codes' ? (
        <div className="space-y-6">
        <RegistrationCodesPanel />
        <UpgradeCodesPanel />
        {loadingInvites ? (
          <Card><p className="text-center text-earth-400 py-8">Loading invites…</p></Card>
        ) : invites.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <UserPlus className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">No invites sent</p>
              <p className="text-sm mt-1">Invite a school or organization and they'll get a link to finish setup themselves.</p>
              <div className="flex gap-2 justify-center mt-4">
                <button onClick={() => { setInviteKind('school'); setShowInviteModal(true) }} className="btn-primary inline-flex">
                  <UserPlus className="w-3.5 h-3.5 mr-1" /> Invite a school
                </button>
                <button onClick={() => { setInviteKind('organization'); setShowInviteModal(true) }} className="btn-ghost inline-flex">
                  <Building2 className="w-3.5 h-3.5 mr-1" /> Invite an organization
                </button>
              </div>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end gap-2 mb-4">
              <button onClick={() => { setInviteKind('school'); setShowInviteModal(true) }} className="btn-sm btn-primary">
                <UserPlus className="w-3.5 h-3.5 mr-1" /> Invite school
              </button>
              <button onClick={() => { setInviteKind('organization'); setShowInviteModal(true) }} className="btn-sm btn-ghost">
                <Building2 className="w-3.5 h-3.5 mr-1" /> Invite organization
              </button>
            </div>
            {invites.map((inv) => (
              <Card key={`${inv.kind}-${inv.id}`} padded={false} className="p-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {inv.kind === 'organization' ? (
                      <Building2 className="w-8 h-8 text-brand-600 shrink-0" />
                    ) : (
                      <UserPlus className="w-8 h-8 text-brand-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-sm">{inv.name}</p>
                      <p className="text-xs text-earth-400">{inv.email}</p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        <span className="text-xs text-earth-500 uppercase tracking-wide">{inv.kind === 'organization' ? 'Organization' : 'School'}</span>
                        <span className="text-xs text-earth-500">Sent {new Date(inv.created_at).toLocaleDateString()}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          inv.effective_status === 'completed'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : inv.effective_status === 'expired'
                            ? 'bg-red-500/10 text-red-400'
                            : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {inv.effective_status === 'completed' ? 'Set up' : inv.effective_status === 'expired' ? 'Expired' : 'Pending'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {inv.effective_status !== 'completed' && (
                      <button onClick={() => resendInvite(inv.id, inv.kind)} className="text-brand-400 hover:text-brand-300 p-2" title="Resend invite">
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => deleteInvite(inv.id, inv.kind)} className="text-red-400 hover:text-red-300 p-2" title="Delete invite">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
        </div>
      ) : tab === 'events' ? (
        // Events for schools (their own tab since #1185).
        <SchoolEventsPanel />
      ) : tab === 'event-codes' ? (
        <EventCodesPanel />
      ) : tab === 'walk-ins' ? (
        <WalkInsCard />
      ) : tab === 'org-events' ? (
        // Events for organizations (#1189): the same panel, its own list and slides.
        <SchoolEventsPanel audience="orgs" />
      ) : tab === 'organizations' ? (
        loadingOrganizations ? (
          <Card><p className="text-center text-earth-400 py-8">Loading organizations…</p></Card>
        ) : organizations.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <Building2 className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">No organizations yet</p>
              <p className="text-sm mt-1">Organizations register themselves and add their own schools — you set their price and payment due date here.</p>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Search className="w-4 h-4 text-earth-400 shrink-0" />
              <input
                className="input flex-1 min-w-[12rem]"
                placeholder="Search by name, email, or account ID…"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
              />
              <button onClick={() => setShowSentNotices(true)} className="btn-sm btn-ghost shrink-0">
                <History className="w-3.5 h-3.5 mr-1" /> Sent notices
              </button>
              <PayAheadDiscountButton className="shrink-0" />
              <BankStatementMatcher onPaid={() => { loadSchools(); loadOrganizations() }} />
              <button onClick={() => setAnnounceAudience('orgs')} className="btn-sm btn-ghost shrink-0">
                <Megaphone className="w-3.5 h-3.5 mr-1" /> Announcement
              </button>
            </div>
            <CustomerFilterBar kind="organization" search={customerSearch} setSearch={setCustomerSearch} shown={organizations.filter(matchesOrg).length} total={organizations.length} isMain={!!access?.isMain} userId={user?.id} />
            {customerFilterOn && organizations.filter(matchesOrg).length === 0 && (
              <p className="text-sm text-earth-500 text-center py-8">{customerSearch.trim() && Object.keys(customerFilter).length === 1 ? <>No organizations match “{customerSearch.trim()}”.</> : 'No organizations match this filter.'}</p>
            )}
            <div className="flex items-center justify-end">
              <button type="button" className="text-xs text-brand-400 hover:underline" onClick={() => pickAll('organization', organizations.filter(matchesOrg))}>Pick all {organizations.filter(matchesOrg).length} shown for an email</button>
            </div>
            <BulkEmailBar picked={bulkPicked} onOpen={() => setBulkOpen(true)} onClear={() => setBulkPicked([])} />
            {organizations.filter(matchesOrg).map((org) => (
              <Card key={org.id} padded={false} className="p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input type="checkbox" className="shrink-0" checked={isPicked('organization', org.id)} onChange={() => togglePick('organization', org)} aria-label={`Pick ${org.name} for an email`} data-testid="bulk-pick" />
                    <Building2 className="w-8 h-8 text-brand-600 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium text-sm">{org.name}</p>
                      <CrmBadge kind="organization" id={org.id} />
                      <p className="text-xs text-earth-400">
                        {org.account_code && <>Account ID: <span className="font-mono">{org.account_code}</span> · </>}
                        {org.contact_email}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        <span className="text-xs text-earth-500">
                          <School className="w-3 h-3 inline mr-1" />
                          {org.school_count} school{Number(org.school_count) === 1 ? '' : 's'} ·
                          Joined {new Date(org.created_at).toLocaleDateString()}
                        </span>
                        {org.price_amount && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-brand-500/10 text-brand-400">
                            {org.price_amount}{org.price_per_school ? ' per school' : ''}{org.price_period === 'monthly' ? ' / month' : org.price_period === 'yearly' ? ' / year' : org.price_period === 'one_time' ? ' one-time' : ''}
                            {orgPerSchoolTotal(org) && ` · ${orgPerSchoolTotal(org).label}`}
                          </span>
                        )}
                        {org.payment_due_date && (
                          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-earth-500/10 text-earth-400">
                            Due {fmtDate(String(org.payment_due_date).slice(0, 10))}
                          </span>
                        )}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          org.payment_status === 'paid' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
                        }`}>
                          {org.payment_status === 'paid' ? (org.trial_ends_at ? `Free trial until ${new Date(org.trial_ends_at).toLocaleDateString()}` : 'Paid') : 'Unpaid'}
                        </span>
                        {org.at_risk && (
                          <button type="button" onClick={() => setCrmFor({ kind: 'organization', id: org.id })} data-testid="risk-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25" title={`No hours, sign-ins or new students for 30 days${org.last_active_at ? ` (last active ${new Date(org.last_active_at).toLocaleDateString()})` : ''}. Open their notes.`}>
                            At risk
                          </button>
                        )}
                        {org.renewal_stopped_at && (
                          <button type="button" onClick={() => openHistory('organization', org)} data-testid="renewal-stopped-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-500/15 text-red-300 hover:bg-red-500/25" title="They pressed Stop renewing. Don't send invoices for later periods; close it with Cancel plan in Payment history when it ends.">
                            Stopped renewing ({new Date(org.renewal_stopped_at).toLocaleDateString([], { month: 'short', day: 'numeric' })})
                          </button>
                        )}
                        {org.claims_waiting > 0 && (
                          <button type="button" onClick={() => openHistory('organization', org)} data-testid="claims-badge" className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-500/20 text-amber-400 hover:bg-amber-500/30" title="They sent a bank confirmation number. Open Payment history to check it.">
                            Says paid ({org.claims_waiting})
                          </button>
                        )}
                      </div>
                      {org.payment_notes && (
                        <p className="text-xs text-earth-500 mt-0.5">{org.payment_notes}</p>
                      )}
                      {org.admin_notes && (
                        <p className="text-xs text-amber-500/80 mt-0.5 flex items-start gap-1">
                          <ShieldCheck className="w-3 h-3 mt-0.5 shrink-0" />
                          <span><span className="font-medium">Internal note (admin only):</span> {org.admin_notes}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 sm:shrink-0">
                    {org.payment_status === 'paid' ? (
                      <button onClick={() => updateOrgPayment(org.id, 'unpaid')} className="text-amber-400 hover:text-amber-300 p-2" title="Mark as unpaid">
                        <CreditCard className="w-4 h-4" />
                      </button>
                    ) : (
                      <button onClick={() => { setOrgPayModal(org.id); setOrgPayNotes('') }} className="text-emerald-400 hover:text-emerald-300 p-2" title="Mark as paid">
                        <CreditCard className="w-4 h-4" />
                      </button>
                    )}
                    <button onClick={() => openInvoiceModal('organization', org)} className="text-brand-400 hover:text-brand-300 p-2" title="Send invoice">
                      <Receipt className="w-4 h-4" />
                    </button>
                    <button onClick={() => openHistory('organization', org)} className="text-earth-400 hover:text-earth-300 p-2" title="Payment history">
                      <History className="w-4 h-4" />
                    </button>
                    <CrmButton kind="organization" id={org.id} onClick={() => setCrmFor({ kind: 'organization', id: org.id })} />
                    <ActionMenu
                      label="More"
                      buttonClassName="px-2 py-1.5 text-xs font-medium text-earth-400 hover:text-earth-200 rounded-lg"
                      items={[
                        { key: 'notify', icon: Bell, label: 'Notify this organization', onClick: () => { setNotifyOrgId(org.id); setNotifyAmount(orgPerSchoolTotal(org)?.total || org.price_amount || ''); setNotifyBillingPeriod(org.price_period || 'monthly'); setShowNotifyModal(true) } },
                        { key: 'price', icon: DollarSign, label: org.price_amount ? `Price (${org.price_amount})` : 'Set price', onClick: () => { setOrgPriceModal(org.id); setOrgPriceAmountDraft(org.price_amount || ''); setOrgPricePeriodDraft(org.price_period || 'monthly'); setOrgPricePerSchoolDraft(Boolean(org.price_per_school)) } },
                        { key: 'due', icon: Calendar, label: org.payment_due_date ? 'Change due date' : 'Set due date', onClick: () => { setOrgDueDateModal(org.id); setOrgDueDateDraft(org.payment_due_date ? String(org.payment_due_date).slice(0, 10) : '') } },
                        { key: 'coupons', icon: Ticket, label: 'Coupons', onClick: () => setCouponsFor({ entityType: 'organization', entity: org }) },
                        { key: 'note', icon: ShieldCheck, label: org.admin_notes ? 'Edit internal note' : 'Internal note', onClick: () => { setOrgNoteModal(org.id); setOrgNoteDraft(org.admin_notes || '') } },
                        { key: 'handover', icon: UserCog, label: 'New main contact', onClick: () => setHandoverOrgId(handoverOrgId === org.id ? null : org.id) },
                        { key: 'delete', icon: Trash2, label: 'Delete organization', danger: true, onClick: () => deleteOrganization(org.id, org.name) },
                      ]}
                    />
                  </div>
                </div>
                {handoverOrgId === org.id && (
                  <div className="mt-3 border-t border-earth-200 dark:border-white/10 pt-3">
                    <p className="text-xs text-earth-500 mb-2">
                      For when the organization’s person has left. The new contact gets an email to accept; the current login is removed from {org.name} and signed out.
                    </p>
                    <HandoverForm path={HANDOVER_ENDPOINTS.adminOrg(org.id)} needsPassword={false} place={org.name} role="contact" onCancel={() => setHandoverOrgId(null)} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )
      ) : tab === 'site-health' ? (
        <div className="space-y-6">
          <LiveChecksCard />
          <LiveChecksCard kind="app" />
          <AppErrorsCard />
          <SiteInsightsCard />
        </div>
      ) : tab === 'incidents' ? (
        <>
          {loadingIncidents ? (
            <Card><p className="text-sm text-earth-400 py-4">Loading…</p></Card>
          ) : incidents.filter((i) => i.status !== 'resolved').length === 0 ? (
            <Card>
              <div className="text-center py-12 text-earth-500">
                <AlertTriangle className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="font-medium text-earth-900 dark:text-earth-100">No active incidents</p>
                <p className="text-sm mt-1">All services are running normally.</p>
              </div>
            </Card>
          ) : (
            <div className="space-y-3 mb-6">
                {incidents.filter((i) => i.status !== 'resolved').map((inc) => (
                  <Card key={inc.id} padded={false} className="p-4 border bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800">
                    <div className="flex items-start gap-3">
                      <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-sm text-earth-800 dark:text-earth-200">{inc.service}</p>
                          <span className="text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30">{inc.status}</span>
                          {inc.source === 'admin' && (
                            <span className="text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded text-earth-600 dark:text-earth-300 bg-earth-100 dark:bg-earth-800">manual</span>
                          )}
                          <VisibilityBadge published={inc.published} />
                        </div>
                        {inc.detail && <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">{inc.detail}</p>}
                        <p className="text-xs text-earth-400 dark:text-earth-500 mt-0.5">{new Date(inc.detectedAt).toLocaleString()}</p>
                        {inc.issueUrl && (
                          <a href={inc.issueUrl} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline mt-0.5 inline-block">
                            GitHub issue ↗
                          </a>
                        )}
                        {!inc.published && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">Only admins can see this. Make it public if people should know; that also emails the status subscribers.</p>}
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button onClick={() => togglePublished(inc)} disabled={publishingId === inc.id} className="text-xs font-semibold px-2.5 py-1 rounded border border-earth-300 dark:border-earth-700 text-earth-700 dark:text-earth-200 hover:bg-earth-100 dark:hover:bg-earth-800 disabled:opacity-50">
                            {publishingId === inc.id ? 'Saving...' : inc.published ? 'Make private' : 'Make public'}
                          </button>
                          <button onClick={() => resolveOne(inc.id)} disabled={resolvingId === inc.id} className="text-xs font-semibold px-2.5 py-1 rounded bg-green-500 text-white hover:bg-green-600 disabled:opacity-50">
                            {resolvingId === inc.id ? 'Resolving...' : 'Resolve'}
                          </button>
                          <button onClick={() => deleteOne(inc.id)} disabled={deletingId === inc.id} className="text-xs font-semibold px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-50">
                            {deletingId === inc.id ? 'Deleting...' : confirmDeleteId === inc.id ? 'Confirm delete?' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </Card>
                ))}
            </div>
          )}

          {incidents.some((i) => i.status === 'resolved') && (
            <Card className="mb-6">
              <div className="flex items-center justify-between gap-2 mb-1">
                <h3 className="font-display font-semibold text-base">Resolved history</h3>
                <button onClick={deleteAllResolved} onBlur={() => setConfirmDeleteAll(false)} disabled={deletingAll} className="text-xs font-semibold px-2.5 py-1 rounded shrink-0 border border-red-300 dark:border-red-800 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-50">
                  {deletingAll
                    ? 'Deleting...'
                    : confirmDeleteAll
                      ? `Confirm delete all ${incidents.filter((i) => i.status === 'resolved').length}?`
                      : 'Delete all'}
                </button>
              </div>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
                Public ones are still listed on /status after they're resolved. Make one private to hide it, or delete it.
              </p>
              <div className="space-y-2">
                {incidents.filter((i) => i.status === 'resolved').map((inc) => (
                  <div key={inc.id} className="flex items-start justify-between gap-2 border-b border-earth-100 dark:border-earth-800 pb-2 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-sm text-earth-800 dark:text-earth-200 truncate flex items-center gap-2">{inc.service} <VisibilityBadge published={inc.published} /></p>
                      <p className="text-xs text-earth-400 dark:text-earth-500">{new Date(inc.detectedAt).toLocaleString()}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                    <button onClick={() => togglePublished(inc)} disabled={publishingId === inc.id} className="text-xs font-semibold px-2.5 py-1 rounded border border-earth-300 dark:border-earth-700 text-earth-700 dark:text-earth-200 hover:bg-earth-100 dark:hover:bg-earth-800 disabled:opacity-50">
                      {publishingId === inc.id ? 'Saving...' : inc.published ? 'Make private' : 'Make public'}
                    </button>
                    <button onClick={() => deleteOne(inc.id)} disabled={deletingId === inc.id} className="text-xs font-semibold px-2.5 py-1 rounded shrink-0 border border-red-300 dark:border-red-800 text-red-600 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/30 disabled:opacity-50">
                      {deletingId === inc.id ? 'Deleting...' : confirmDeleteId === inc.id ? 'Confirm delete?' : 'Delete'}
                    </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-brand-600" /> Log an incident
            </h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              Database and email failures, and backend outages, are logged automatically and start private: you decide whether the public status page shows them. Use this for anything else (e.g. a third-party outage or planned maintenance).
            </p>
            <div className="space-y-3 max-w-sm">
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Service</label>
                <input
                  type="text"
                  value={newIncident.service}
                  onChange={(e) => setNewIncident({ ...newIncident, service: e.target.value })}
                  placeholder="e.g. Payment provider"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Detail</label>
                <input
                  type="text"
                  value={newIncident.detail}
                  onChange={(e) => setNewIncident({ ...newIncident, detail: e.target.value })}
                  placeholder="Optional details"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">GitHub issue</label>
                <input
                  type="url"
                  value={newIncident.issueUrl}
                  onChange={(e) => setNewIncident({ ...newIncident, issueUrl: e.target.value })}
                  placeholder="https://github.com/org/repo/issues/123"
                  className="input mt-1"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-earth-700 dark:text-earth-300">
                <input type="checkbox" checked={newIncident.published} onChange={(e) => setNewIncident({ ...newIncident, published: e.target.checked })} />
                Show it on the public status page (and email subscribers)
              </label>
              <button onClick={submitIncident} disabled={loggingIncident || !newIncident.service.trim()} className="btn-primary btn-sm">
                {loggingIncident ? 'Logging…' : 'Log incident'}
              </button>
            </div>
          </Card>
        </>
      ) : tab === 'maintenance' ? (
        <div className="space-y-4">
          <MaintenanceSwitchCard />
          <EarlyAccessCard />
          <FeatureSwitchesCard tenant="admin" />
          <WaitlistAdminCard />
        </div>
      ) : tab === 'owner-ok' ? (
        <OwnerOkSettingsCard />
      ) : tab === 'office-hours' ? (
        <div className="space-y-6">
        <Card>
          <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-brand-600" /> Office hours
          </h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">Shown on the public Contact page.</p>
          {loadingOfficeHours ? (
            <p className="text-sm text-earth-400 py-4">Loading…</p>
          ) : (
            <div className="space-y-3 max-w-sm">
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Days</label>
                <input
                  type="text"
                  value={officeHoursDraft.days}
                  onChange={(e) => setOfficeHoursDraft({ ...officeHoursDraft, days: e.target.value })}
                  placeholder="Monday – Friday"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Hours</label>
                <input
                  type="text"
                  value={officeHoursDraft.hours}
                  onChange={(e) => setOfficeHoursDraft({ ...officeHoursDraft, hours: e.target.value })}
                  placeholder="9:00 AM – 5:00 PM (CT)"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Note</label>
                <input
                  type="text"
                  value={officeHoursDraft.note}
                  onChange={(e) => setOfficeHoursDraft({ ...officeHoursDraft, note: e.target.value })}
                  placeholder="Replies may take up to 48 hours."
                  className="input mt-1"
                />
              </div>
              <button onClick={saveOfficeHours} disabled={savingOfficeHours} className="btn-primary btn-sm">
                {savingOfficeHours ? 'Saving…' : 'Save'}
              </button>
            </div>
          )}
        </Card>
        </div>
      ) : tab === 'join-offer' ? (
        <div className="space-y-6">
        <Card>
          <div className="flex items-start justify-between gap-3 mb-3">
            <h3 className="font-display font-semibold text-base flex items-center gap-2">
              <Tag className="w-4 h-4 text-brand-600" /> Join offer
            </h3>
            <label className="inline-flex items-center gap-2 text-sm shrink-0">
              <input
                type="checkbox"
                checked={promoDraft.enabled}
                onChange={(e) => setPromoDraft({ ...promoDraft, enabled: e.target.checked })}
              />
              Running
            </label>
          </div>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
            A discount for schools and organizations that sign up — shown on the home page, the signup pages and their
            dashboards, and offered as a one-click discount when you invoice a new account. Switch it off to take it down
            everywhere; invoices already sent keep the price they were sent at.
          </p>
          {loadingPromo ? (
            <p className="text-sm text-earth-400 py-4">Loading…</p>
          ) : (
            <div className="space-y-3 max-w-sm">
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Headline</label>
                <input
                  type="text"
                  value={promoDraft.headline}
                  onChange={(e) => setPromoDraft({ ...promoDraft, headline: e.target.value })}
                  placeholder="Launch offer"
                  className="input mt-1"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Percent off</label>
                  <input
                    type="number" min="1" max="100" step="1"
                    value={promoDraft.percentOff}
                    onChange={(e) => setPromoDraft({ ...promoDraft, percentOff: e.target.value })}
                    className="input mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Ends (optional)</label>
                  <input
                    type="date"
                    value={promoDraft.endsAt || ''}
                    onChange={(e) => setPromoDraft({ ...promoDraft, endsAt: e.target.value })}
                    className="input mt-1"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Code (optional)</label>
                  <input
                    type="text"
                    value={promoDraft.code}
                    onChange={(e) => setPromoDraft({ ...promoDraft, code: e.target.value.toUpperCase() })}
                    placeholder="LAUNCH10"
                    className="input mt-1 font-mono tracking-wider"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Usage limit</label>
                  <input
                    type="number" min="1" step="1"
                    value={promoDraft.maxRedemptions ?? ''}
                    onChange={(e) => setPromoDraft({ ...promoDraft, maxRedemptions: e.target.value === '' ? null : Number(e.target.value) })}
                    placeholder="Unlimited"
                    className="input mt-1"
                  />
                </div>
              </div>
              <p className="text-xs text-earth-500 dark:text-earth-400 -mt-1">
                The code is printed on the banner for customers to quote. A usage limit needs one, since claims are
                counted against it.
                {promoDraft.code && (
                  <>
                    {' '}<strong>{promoUsed}</strong> claimed
                    {promoDraft.maxRedemptions
                      ? ` of ${promoDraft.maxRedemptions} — ${promoRemaining(promoDraft, promoUsed)} left.`
                      : ' so far.'}
                    {' '}Voiding an invoice gives its use back.
                  </>
                )}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Who it&apos;s for</label>
                  <select
                    className="input mt-1"
                    value={promoDraft.audience}
                    onChange={(e) => setPromoDraft({ ...promoDraft, audience: e.target.value })}
                  >
                    {PROMO_AUDIENCES.map((a) => (
                      <option key={a} value={a}>{a === 'both' ? 'Schools & organizations' : a === 'school' ? 'Schools only' : 'Organizations only'}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Billing period</label>
                  <select
                    className="input mt-1"
                    value={promoDraft.appliesTo}
                    onChange={(e) => setPromoDraft({ ...promoDraft, appliesTo: e.target.value })}
                  >
                    {PROMO_PERIODS.map((period) => (
                      <option key={period} value={period}>{period === 'any' ? 'Any' : period === 'one_time' ? 'One-time' : period === 'monthly' ? 'Monthly' : 'Yearly'}</option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={promoDraft.firstInvoiceOnly}
                  onChange={(e) => setPromoDraft({ ...promoDraft, firstInvoiceOnly: e.target.checked })}
                />
                <span>First invoice only — an account that has already been invoiced can&apos;t claim it again.</span>
              </label>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Where it shows</label>
                <select
                  className="input mt-1"
                  value={promoDraft.visibility}
                  onChange={(e) => setPromoDraft({ ...promoDraft, visibility: e.target.value })}
                >
                  {PROMO_VISIBILITIES.map((v) => (
                    <option key={v} value={v}>
                      {v === 'public' ? 'Public — home page, signup pages, dashboards' : 'Invite only — never shown on the site'}
                    </option>
                  ))}
                </select>
                {promoDraft.visibility === 'invite' && (
                  <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                    Nothing renders on the landing page, signup pages or About. Existing customers still see it on their
                    own dashboard, which is where they get their referral code.
                  </p>
                )}
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={promoDraft.referral}
                  onChange={(e) => setPromoDraft({ ...promoDraft, referral: e.target.checked })}
                />
                <span>
                  Referral — a customer who sends someone new also gets {promoDraft.percentOff || 10}% off their next
                  invoice, as well as the discount for whoever joins.
                </span>
              </label>
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Details</label>
                  <button
                    type="button"
                    onClick={() => setPromoDraft({ ...promoDraft, details: generatePromoDetails(promoDraft) })}
                    className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" /> Generate with AI
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={promoDraft.details}
                  onChange={(e) => setPromoDraft({ ...promoDraft, details: e.target.value })}
                  placeholder={`Get ${promoLabel(promoDraft)} when your school joins.`}
                  className="input mt-1"
                />
                <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
                  Leave blank and the banner reads &ldquo;Get {promoLabel(promoDraft)}.&rdquo;
                </p>
              </div>
              <button onClick={savePromo} disabled={savingPromo} className="btn-primary btn-sm">
                {savingPromo ? 'Saving…' : 'Save'}
              </button>
            </div>
          )}
        </Card>
        </div>
      ) : tab === 'referrals' ? (
        <div className="space-y-6">
        <Card>
          <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
            <Gift className="w-4 h-4 text-brand-600" /> Invite existing customers
          </h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
            Email every school and organization their own referral code so they can pass it on. Each one gets a separate
            message — never a shared thread — and it is sent as an automated email they can&apos;t reply to. Anyone already
            invited is skipped, so sending twice won&apos;t mail them again.
          </p>
          {!promoDraft.referral || !promoDraft.enabled ? (
            <p className="text-sm text-earth-500 dark:text-earth-400">
              Turn on a running offer with <strong>Referral</strong> ticked on the <Link to="/admin/join-offer" className="underline">Join offer</Link> tab, then save, to send invites.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => previewInvites(false)} disabled={sendingInvites} className="btn-primary btn-sm inline-flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5" /> {sendingInvites ? 'Working…' : 'Preview recipients'}
              </button>
              <button onClick={() => previewInvites(true)} disabled={sendingInvites} className="btn-ghost btn-sm">
                Include already-invited
              </button>
            </div>
          )}
        </Card>
        </div>
      ) : tab === 'payment-instructions' ? (
        <div className="space-y-6">
        <Card>
          <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-brand-600" /> Payment instructions
          </h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
            How schools and organizations pay you. Shown on their dashboards next to their account ID, and included in
            invoice emails and payment notices. Leave a field blank to hide it.
          </p>
          <div className="space-y-3 max-w-sm">
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Bank name</label>
                <input
                  type="text"
                  value={paymentDraft.bankName || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, bankName: e.target.value })}
                  placeholder="First National Bank"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Account name</label>
                <input
                  type="text"
                  value={paymentDraft.accountName || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, accountName: e.target.value })}
                  placeholder="VolunTrack LLC"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Account number</label>
                <input
                  type="text"
                  value={paymentDraft.accountNumber || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, accountNumber: e.target.value })}
                  placeholder="000123456789"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Routing number</label>
                <input
                  type="text"
                  value={paymentDraft.routingNumber || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, routingNumber: e.target.value })}
                  placeholder="021000021"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">SWIFT / BIC</label>
                <input
                  type="text"
                  value={paymentDraft.swift || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, swift: e.target.value })}
                  placeholder="FNBAUS33"
                  className="input mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Payment reference</label>
                <input
                  type="text"
                  value={paymentDraft.reference || ''}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, reference: e.target.value })}
                  placeholder="{accountId} and the invoice number"
                  className="input mt-1"
                />
                <p className="text-xs text-earth-500 mt-1">Each customer sees their own Account ID here, filled in. Write {'{accountId}'} to place it in your own words; other text shows under it as a note.</p>
              </div>
            <div>
              <label className="text-xs font-medium text-earth-500 dark:text-earth-400">Other notes</label>
              <textarea
                rows={3}
                value={paymentDraft.notes || ''}
                onChange={(e) => setPaymentDraft({ ...paymentDraft, notes: e.target.value })}
                placeholder="Cheques payable to VolunTrack LLC, 123 Main St…"
                className="input mt-1"
              />
            </div>
            <button onClick={savePaymentInstructions} disabled={savingPaymentInfo} className="btn-primary btn-sm">
              {savingPaymentInfo ? 'Saving…' : 'Save'}
            </button>
          </div>
        </Card>
        </div>
      ) : tab === 'email' ? (
        <div className="space-y-6">
        <Card>
          <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
            <Mail className="w-4 h-4 text-brand-600" /> Email provider
          </h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
            If email stops sending because a key was revoked or expired, paste a new one here. It's stored encrypted and used
            straight away, with no redeploy. Clearing it goes back to the value set on Render.
          </p>
          <a
            href={RENDER_BACKEND_DASHBOARD_URL}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1 -mt-2 mb-4"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Open the backend on Render
          </a>
          {!emailSettings ? (
            <p className="text-sm text-earth-400 py-2">{emailSettingsError || 'Loading…'}</p>
          ) : (
            <div className="space-y-4 max-w-sm">
              <div className="text-sm space-y-1">
                <p>
                  <span className="text-earth-500 dark:text-earth-400">Sending with: </span>
                  <span className="font-medium">{emailSettings.provider === 'brevo' ? 'Brevo' : emailSettings.provider === 'smtp' ? 'SMTP' : 'nothing — email is off'}</span>
                </p>
                <p>
                  <span className="text-earth-500 dark:text-earth-400">Status: </span>
                  {emailSettings.health?.ok === true ? 'connected' : emailSettings.health?.ok === false ? `failing${emailSettings.health.errorCode ? ` (${emailSettings.health.errorCode})` : ''}` : 'not checked yet'}
                </p>
              </div>
              {!emailSettings.encryptionAvailable && (
                <p className="text-sm text-earth-500 dark:text-earth-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Keys can't be saved here until APP_ENCRYPTION_KEY is set on the server.
                </p>
              )}
              {[
                { field: 'brevoApiKey', label: 'Brevo API key', status: emailSettings.brevo, placeholder: 'xkeysib-…' },
                { field: 'smtpPassword', label: 'SMTP password', status: emailSettings.smtp, placeholder: 'Gmail app password' },
              ].map(({ field, label, status, placeholder }) => (
                <div key={field}>
                  <label htmlFor={`email-key-${field}`} className="text-xs font-medium text-earth-500 dark:text-earth-400">
                    {label} <span className="text-earth-400">— {status.override ? 'set here (overrides Render)' : status.env ? 'from Render' : 'not set'}</span>
                  </label>
                  <PasswordInput
                    id={`email-key-${field}`}
                   
                    autoComplete="off"
                    value={emailKeyDraft[field]}
                    onChange={(e) => setEmailKeyDraft({ ...emailKeyDraft, [field]: e.target.value })}
                    placeholder={status.override || status.env ? 'Paste a new key to replace it' : placeholder}
                    disabled={!emailSettings.encryptionAvailable}
                    className="input mt-1"
                  />
                  {status.override && (
                    <button onClick={() => saveEmailKeys({ clear: [field] })} disabled={savingEmailKeys} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 mt-1">
                      {status.env ? "Use Render's value" : 'Remove'}
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => saveEmailKeys(emailKeyDraft)}
                  disabled={savingEmailKeys || !emailSettings.encryptionAvailable || !(emailKeyDraft.brevoApiKey.trim() || emailKeyDraft.smtpPassword.trim())}
                  className="btn-primary btn-sm"
                >
                  {savingEmailKeys ? 'Saving…' : 'Save key'}
                </button>
                <button onClick={sendTestEmail} disabled={sendingTestEmail || !emailSettings.provider} className="btn-ghost btn-sm">
                  {sendingTestEmail ? 'Sending…' : 'Send test email'}
                </button>
              </div>
            </div>
          )}
        </Card>
        </div>
      ) : tab === 'people' ? (
        <div className="space-y-6">
          <FindUserCard />
          <AdminVerifiedPartners />
        </div>
      ) : tab === 'admin-team' ? (
        <div className="space-y-6">
          <AdminTeamCard />
        </div>
      ) : tab === 'signup-stats' ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-earth-500 dark:text-earth-400">
              Accounts created on the website or in the apps. Someone using VolunTrack without an account isn’t counted.
            </p>
            <div className="flex items-center gap-3 shrink-0">
              <button onClick={() => setAnnounceAudience('users')} className="btn-sm btn-ghost">
                <Megaphone className="w-3.5 h-3.5 mr-1" /> Announcement
              </button>
              <button onClick={loadUserStats} disabled={loadingUserStats} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 inline-flex items-center gap-1">
                <RefreshCw className={`w-3 h-3 ${loadingUserStats ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
          </div>
          {userStatsError ? (
            <Card><p className="text-center text-sm text-red-600 dark:text-red-300 py-8">{userStatsError}</p></Card>
          ) : !userStats ? (
            <Card><p className="text-center text-earth-400 py-8">Loading sign-up numbers…</p></Card>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  ['Registered', userStats.total, 'all time'],
                  ['New this week', userStats.last7Days, 'last 7 days'],
                  ['New this month', userStats.last30Days, 'last 30 days'],
                  ['Active', userStats.activeLast30Days, 'logged hours in the last 30 days'],
                ].map(([label, value, detail]) => (
                  <Card key={label}>
                    <p className="text-xs font-semibold text-earth-500 dark:text-earth-400">{label}</p>
                    <p className="font-display text-3xl font-semibold text-earth-900 dark:text-earth-100 mt-1 tabular-nums">{value}</p>
                    <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mt-1">{detail}</p>
                  </Card>
                ))}
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <Card>
                  <h3 className="font-display font-semibold text-base mb-3">Where they signed up</h3>
                  <SignupBreakdown
                    total={userStats.total}
                    rows={[
                      ['Website', userStats.byPlatform.web],
                      ['Android app', userStats.byPlatform.android],
                      ['iPhone app', userStats.byPlatform.ios],
                      ['Unknown', userStats.byPlatform.unknown],
                    ]}
                  />
                  <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mt-3">
                    Unknown covers accounts created before this was recorded, students a school added, and school single sign-on accounts.
                  </p>
                </Card>
                <Card>
                  <h3 className="font-display font-semibold text-base mb-3">By role</h3>
                  <SignupBreakdown
                    total={userStats.total}
                    rows={[
                      ['Students', userStats.byRole.student],
                      ['Volunteers', userStats.byRole.volunteer],
                      ['Parents', userStats.byRole.parent],
                      ['School admins', userStats.byRole.school],
                      ['School staff', userStats.byRole.school_staff],
                      ['Organization admins', userStats.byRole.org],
                    ]}
                  />
                  <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mt-3">
                    {userStats.schools} school{userStats.schools === 1 ? '' : 's'} and {userStats.organizations} organization{userStats.organizations === 1 ? '' : 's'} registered.
                  </p>
                </Card>
              </div>

              <Card>
                <h3 className="font-display font-semibold text-base mb-3">Sign-ups per week</h3>
                <WeeklySignups weeks={userStats.weekly} />
              </Card>
              {userStats.weeklyHours && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 [&>*]:min-w-0">
                  <Card>
                    <h3 className="font-display font-semibold text-base mb-1">Hours logged per week</h3>
                    <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mb-3">By when they were logged; rejected entries left out.</p>
                    <WeeklySignups weeks={userStats.weeklyHours} unit={['hour', 'hours']} bar="bg-emerald-500" />
                  </Card>
                  <Card>
                    <h3 className="font-display font-semibold text-base mb-1">Help desk chats per week</h3>
                    <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mb-3">Chats people started from the Help box.</p>
                    <WeeklySignups weeks={userStats.weeklyChats} unit={['chat', 'chats']} bar="bg-amber-500" />
                  </Card>
                </div>
              )}

              {userStats.excluded > 0 && (
                <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400">
                  These numbers leave out {userStats.excluded} admin and test account{userStats.excluded === 1 ? '' : 's'}.
                </p>
              )}
            </>
          )}
        </div>
      ) : tab === 'test-accounts' ? (
        <div className="space-y-6">
          <TestAccountsCard />
        </div>
      ) : tab === 'api' ? (
        <div className="space-y-6">
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-semibold text-base flex items-center gap-2">
                <Terminal className="w-4 h-4 text-brand-600" /> Backend health
              </h3>
              <button onClick={loadApiInfo} disabled={loadingApiInfo} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 inline-flex items-center gap-1">
                <RefreshCw className={`w-3 h-3 ${loadingApiInfo ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>
            <div className="flex items-center gap-2 mb-4 text-xs">
              <a
                href={RESOLVED_API_URL}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-brand-600 dark:text-brand-400 hover:underline truncate"
                title="Open the backend base URL"
              >
                {RESOLVED_API_URL}
              </a>
              <button
                onClick={() => copyApiText(RESOLVED_API_URL, 'url')}
                className="shrink-0 text-earth-400 hover:text-earth-600 dark:hover:text-earth-200"
                title="Copy backend URL"
              >
                {apiCopied === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            {apiHealth === null && loadingApiInfo ? (
              <p className="text-sm text-earth-400 py-2">Checking…</p>
            ) : apiHealth === null ? (
              <p className="text-sm text-red-500 py-2 flex items-center gap-1.5"><XCircle className="w-4 h-4" /> Backend unreachable</p>
            ) : apiHealth === HEALTH_UNKNOWN ? (
              <p className="text-sm text-earth-500 dark:text-earth-400 py-2 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Backend responding, but health details are unavailable right now.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <ApiHealthPill label="Backend" ok={true} detail="responding" />
                <ApiHealthPill
                  label="Database"
                  ok={apiHealth.checks.database.ok !== false}
                  detail={apiHealth.checks.database.ok === null ? 'not configured' : apiHealth.checks.database.ok ? 'connected' : 'unreachable'}
                />
                <ApiHealthPill
                  label="Email"
                  ok={apiHealth.checks.email.ok}
                  detail={!(apiHealth.checks.email.configured ?? apiHealth.checks.email.ok) ? 'not configured' : apiHealth.checks.email.ok ? 'connected' : 'unreachable'}
                />
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-display font-semibold text-base mb-3 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-brand-600" /> Routes
            </h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              Every route currently mounted on the backend, read live off the running Express routers.
            </p>
            {loadingApiInfo && apiRoutes.length === 0 ? (
              <p className="text-sm text-earth-400 py-4">Loading…</p>
            ) : apiRoutes.length === 0 ? (
              <p className="text-sm text-earth-400 py-4">No routes returned.</p>
            ) : (
              <div className="space-y-5">
                {Object.entries(
                  apiRoutes.reduce((groups, route) => {
                    (groups[route.group] ||= []).push(route)
                    return groups
                  }, {})
                ).map(([group, routes]) => (
                  <div key={group}>
                    <p className="text-xs font-semibold uppercase tracking-wider text-earth-400 dark:text-earth-500 mb-2">{group} · {routes.length}</p>
                    <div className="space-y-1">
                      {routes.map((r) => (
                        <div key={`${r.method}-${r.path}`} className="flex items-center gap-2 text-xs py-1 px-2 rounded hover:bg-earth-50 dark:hover:bg-earth-800/40">
                          <span className={`font-mono font-semibold w-14 shrink-0 ${METHOD_COLORS[r.method] || 'text-earth-500'}`}>{r.method}</span>
                          <span className="font-mono text-earth-600 dark:text-earth-300 truncate">{r.path}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-brand-600" /> Example request
            </h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
              Uses your own signed-in session token.
            </p>
            {(() => {
              const token = localStorage.getItem('voluntrack:auth_token') || ''
              const maskedToken = token ? `${token.slice(0, 8)}…` : '<not signed in>'
              const maskedCurl = `curl -H "Authorization: Bearer ${maskedToken}" \\\n  ${RESOLVED_API_URL}/status/health`
              const realCurl = `curl -H "Authorization: Bearer ${token}" \\\n  ${RESOLVED_API_URL}/status/health`
              return (
                <div className="relative">
                  <pre className="text-xs font-mono bg-earth-50 dark:bg-earth-800/40 border border-earth-200 dark:border-earth-700 rounded-lg p-3 pr-20 overflow-x-auto whitespace-pre-wrap">{maskedCurl}</pre>
                  <button
                    onClick={() => copyApiText(realCurl, 'curl')}
                    disabled={!token}
                    className="absolute top-2 right-2 flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300 hover:text-brand-900 dark:hover:text-brand-100 disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Copy a working curl command"
                  >
                    {apiCopied === 'curl' ? (
                      <><Check className="w-3.5 h-3.5" /> Copied</>
                    ) : (
                      <><Copy className="w-3.5 h-3.5" /> Copy</>
                    )}
                  </button>
                </div>
              )
            })()}
          </Card>
        </div>
      ) : tab === 'reports' ? (
        <ReportsPanel canPause={canArea('users')} />
      ) : tab === 'today' ? (
        <AdminTodayPanel />
      ) : tab === 'tasks' ? (
        <AdminTasksPanel />
      ) : tab === 'pay' ? (
        <AdminPayPanel />
      ) : tab === 'access' ? (
        <AdminAccessPanel access={access} />
      ) : tab === 'money' ? (
        <AdminMoneyPanel />
      ) : tab === 'launch' ? (
        <AdminLaunchPanel />
      ) : tab === 'search' ? (
        <AdminSearch autoFocus />
      ) : tab === 'chat' ? (
        <AdminChatPanel onUnreadChange={setChatUnread} />
      ) : tab === 'calendar' ? (
        <div className="space-y-4"><AdminCalendarPanel /><HelpDeskRoster /></div>
      ) : tab === 'help-desk' ? (
        <div className="space-y-4">
          {/* WhatsApp messages are answered in Zernio, outside VolunTrack. */}
          <a href="https://zernio.com/dashboard/users" target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm" data-testid="whatsapp-link">
            <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp link <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
          </a>
          <AdminHelpDeskPanel onCountChange={setHelpWaiting} /><HelpDeskRoster />
        </div>
      ) : tab === 'feedback' ? (
        <FeedbackPanel />
      ) : tab === 'blueprint' ? (
        <div className="space-y-6">
          <Card>
            <h3 className="font-display font-semibold text-base mb-2 flex items-center gap-2">
              <Compass className="w-4 h-4 text-brand-600" /> Reference pages
            </h3>
            <p className="text-sm text-earth-500 dark:text-earth-400">
              Written by reading <code className="font-mono text-xs">src/</code> and <code className="font-mono text-xs">server/</code> directly. They live outside the repo, so they can be refreshed without a deploy — and they are admin-only, since they spell out every role's powers and every server gate.
            </p>
          </Card>

          {loadingBlueprints ? (
            <Card><p className="text-center text-earth-400 py-8">Loading blueprints…</p></Card>
          ) : blueprints.length === 0 ? (
            <Card>
              <div className="text-center py-10 text-earth-500">
                <Compass className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="font-medium text-earth-900 dark:text-earth-100">No blueprints yet</p>
                <p className="text-sm mt-1">Add a link below and it will show up here for every admin.</p>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {blueprints.map((doc) => (
                <Card key={doc.url}>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="font-display font-semibold text-base">{doc.title}</h3>
                    {blueprintsEditable && (
                      <button
                        onClick={() => removeBlueprint(doc.url)}
                        disabled={savingBlueprints}
                        className="shrink-0 text-earth-400 hover:text-red-500 disabled:opacity-50"
                        title="Remove this blueprint"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {doc.summary && <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">{doc.summary}</p>}
                  <div className="flex items-center gap-2">
                    <a href={doc.url} target="_blank" rel="noreferrer" className="btn-primary btn-sm inline-flex">
                      <ExternalLink className="w-3.5 h-3.5 mr-1" /> Open
                    </a>
                    <button
                      onClick={() => copyApiText(doc.url, doc.url)}
                      className="btn-ghost btn-sm inline-flex"
                      title="Copy link"
                    >
                      {apiCopied === doc.url ? (
                        <><Check className="w-3.5 h-3.5 mr-1" /> Copied</>
                      ) : (
                        <><Copy className="w-3.5 h-3.5 mr-1" /> Copy link</>
                      )}
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}

          {blueprintsEditable ? (
            <Card>
              <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
                <Compass className="w-4 h-4 text-brand-600" /> Add a blueprint
              </h3>
              <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
                Paste the link to another reference page — a doc, a diagram, a runbook. It has to be an https link, and every admin sees what you add.
              </p>
              <div className="space-y-3">
                <div>
                  <label htmlFor="blueprint-title" className="block text-xs font-medium text-earth-500 dark:text-earth-400 mb-1">Title</label>
                  <input
                    id="blueprint-title"
                    className="input"
                    placeholder="Database schema walkthrough"
                    maxLength={120}
                    value={blueprintDraft.title}
                    onChange={(e) => setBlueprintDraft((d) => ({ ...d, title: e.target.value }))}
                  />
                </div>
                <div>
                  <label htmlFor="blueprint-url" className="block text-xs font-medium text-earth-500 dark:text-earth-400 mb-1">Link</label>
                  <input
                    id="blueprint-url"
                    className="input font-mono text-sm"
                    placeholder="https://…"
                    maxLength={500}
                    value={blueprintDraft.url}
                    onChange={(e) => setBlueprintDraft((d) => ({ ...d, url: e.target.value }))}
                  />
                </div>
                <div>
                  <label htmlFor="blueprint-summary" className="block text-xs font-medium text-earth-500 dark:text-earth-400 mb-1">What it covers <span className="text-earth-400">(optional)</span></label>
                  <textarea
                    id="blueprint-summary"
                    className="input min-h-[72px]"
                    placeholder="One or two lines on what a reader will find in it."
                    maxLength={800}
                    value={blueprintDraft.summary}
                    onChange={(e) => setBlueprintDraft((d) => ({ ...d, summary: e.target.value }))}
                  />
                </div>
                <button onClick={addBlueprint} disabled={savingBlueprints} className="btn-primary btn-sm inline-flex">
                  {savingBlueprints ? 'Saving…' : 'Add blueprint'}
                </button>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-earth-500 dark:text-earth-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  These are the shipped links. {blueprintsProblemText(blueprintsProblem)}
                </p>
                {blueprintsProblem !== 503 && (
                  <button onClick={loadBlueprints} disabled={loadingBlueprints} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 inline-flex items-center gap-1 shrink-0">
                    <RefreshCw className={`w-3 h-3 ${loadingBlueprints ? 'animate-spin' : ''}`} /> Retry
                  </button>
                )}
              </div>
            </Card>
          )}
        </div>
      ) : loadingThreads ? (
        <Card><p className="text-center text-earth-400 py-8">Loading messages…</p></Card>
      ) : threads.length === 0 ? (
        <Card>
          <div className="text-center py-12 text-earth-500">
            <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <p className="font-medium text-earth-900 dark:text-earth-100">No messages yet</p>
            <p className="text-sm mt-1">New contact submissions will appear here automatically.</p>
            <Link to="/contact" className="btn-primary inline-flex mt-4">Go to contact page</Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by topic">
            {INBOX_TOPICS.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={inboxTopic === k} onClick={() => setInboxTopic(k)} className={`btn-sm ${inboxTopic === k ? 'btn-primary' : 'btn-ghost'}`}>
                {label} <span className="ml-1 opacity-70">{topicCounts[k]}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter by who has it">
            {INBOX_WHO.map(([k, label]) => (
              <button key={k} role="tab" aria-selected={inboxWho === k} onClick={() => setInboxWho(k)} className={`text-xs rounded-full px-3 py-1 border ${inboxWho === k ? 'bg-brand-600 text-white border-brand-600' : 'border-earth-200 dark:border-earth-700 text-earth-700 dark:text-earth-200 hover:bg-earth-50 dark:hover:bg-earth-800'}`}>
                {label} <span className="ml-0.5 opacity-70">{whoCounts[k]}</span>
              </button>
            ))}
          </div>
          {shownThreads.length === 0 && (
            <Card><p className="text-center text-earth-500 py-8 text-sm">No conversations here.</p></Card>
          )}
          {shownThreads.map((c) => {
            const id = c.thread_id
            return (
            <Card key={id} id={`thread-${id}`} padded={false} className={`p-5 scroll-mt-28 ${linkedThread === id ? 'ring-2 ring-brand-500' : ''}`}>
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-earth-900 dark:text-earth-100">{c.name || 'Unknown'}</span>
                    <a href={`mailto:${c.email}`} className="text-brand-700 dark:text-brand-300 hover:underline text-sm break-all">{c.email}</a>
                    <span className="text-xs text-earth-500 whitespace-nowrap">{new Date(c.created_at).toLocaleString()}</span>
                    {Number(c.message_count) > 1 && (
                      <button
                        onClick={() => toggleThreadMessages(id)}
                        className="text-xs px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-600 dark:text-brand-300 font-medium hover:bg-brand-500/20"
                      >
                        {c.message_count} messages{expandedThreadId === id ? ' · hide' : ' · view conversation'}
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-medium uppercase tracking-wide text-earth-600 dark:text-earth-300">
                    {c.subject || 'General question'}
                  </div>
                  <InboxThreadState thread={c} admins={inboxTeam.admins} me={inboxTeam.me} onChange={(patch) => patchThread(id, patch)} />
                  {replyLanguage(c) !== 'en' && (
                    <div className="mt-1 text-xs text-earth-500">
                      Written in {DRAFT_LANGUAGES[replyLanguage(c)]}
                      {' · '}
                      <a href={googleTranslateUrl(c.message, 'en')} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 dark:text-brand-300 hover:underline">Translate to English ↗</a>
                    </div>
                  )}
                  {c.sender_role && (
                    <div className="mt-1 text-xs text-earth-500">
                      I am a: <span className="font-medium text-earth-700 dark:text-earth-200">{SENDER_ROLE_LABELS[c.sender_role] || c.sender_role}</span>
                      {c.sender_signed_in ? ' · signed in (from their account)' : ' · not signed in (they picked it)'}
                    </div>
                  )}
                  {c.account_code && (
                    <div className="mt-1 text-xs text-earth-500">
                      Customer ID: <span className="font-mono">{c.account_code}</span>
                      {c.account_name ? ` · ${c.account_name}` : ' · no matching account'}
                    </div>
                  )}
                  {c.coupon_code && (
                    <div className="mt-1 text-xs text-earth-500">
                      Coupon: <span className="font-mono">{c.coupon_code}</span>
                      {promoDraft.code
                        ? (c.coupon_code === promoDraft.code ? ' · matches the running offer' : ' · does not match the running offer')
                        : ' · no offer is running'}
                    </div>
                  )}
                  <p className="mt-2 text-sm text-earth-800 dark:text-earth-200 whitespace-pre-wrap">{c.message}</p>
                  {expandedThreadId === id && (
                    <div className="mt-3 space-y-2 border-l-2 border-earth-200 dark:border-earth-700 pl-3">
                      {expandedThreadId === id && !threadMessages[id] ? (
                        <p className="text-xs text-earth-500">Loading conversation…</p>
                      ) : (
                        (threadMessages[id] || []).map((m) => (
                          <div key={m.id}>
                            <div className="text-xs font-semibold text-earth-600 dark:text-earth-300">
                              {m.direction === 'outbound' ? 'VolunTrack' : c.name || 'Them'}
                              <span className="ml-2 font-normal text-earth-500">{new Date(m.created_at).toLocaleString()}</span>
                            </div>
                            <p className="text-sm text-earth-800 dark:text-earth-200 whitespace-pre-wrap">{m.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                  {drafts[id] && (
                    <div className="mt-3 p-3 rounded-xl bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2 text-xs font-semibold text-brand-700 dark:text-brand-300">
                          AI draft in
                          <select
                            aria-label="Draft language"
                            className="rounded-md border border-brand-200 dark:border-brand-800 bg-transparent px-1 py-0.5 text-xs"
                            value={draftLangs[id] || 'en'}
                            onChange={(e) => {
                              const lang = e.target.value
                              setDraftLangs((l) => ({ ...l, [id]: lang }))
                              setDrafts((prev) => ({ ...prev, [id]: generateDraft(c, SIGNUP_ORIGIN, lang) }))
                            }}
                          >
                            {Object.entries(DRAFT_LANGUAGES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                          </select>
                        </div>
                        <button
                          onClick={() => copyDraft(id)}
                          className="flex items-center gap-1 text-xs font-medium text-brand-700 dark:text-brand-300 hover:text-brand-900 dark:hover:text-brand-100"
                          title="Copy draft to clipboard"
                        >
                          {copiedIdx === id ? (
                            <><Check className="w-3.5 h-3.5" /> Copied</>
                          ) : (
                            <><Copy className="w-3.5 h-3.5" /> Copy</>
                          )}
                        </button>
                      </div>
                      <AutoGrowTextarea
                        className="input w-full text-sm text-earth-700 dark:text-earth-300 leading-relaxed"
                        aria-label="Reply draft"
                        value={drafts[id]}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [id]: e.target.value }))}
                      />
                      <SavedReplies draft={drafts[id]} senderName={c.name} onUse={(text) => setDrafts((prev) => ({ ...prev, [id]: text }))} />
                      {(draftLangs[id] || 'en') !== 'en' && (
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer text-brand-700 dark:text-brand-300 font-medium">Show this draft in English</summary>
                          <p className="mt-1 whitespace-pre-wrap text-earth-600 dark:text-earth-400">{generateDraft(c, SIGNUP_ORIGIN, 'en')}</p>
                          <p className="mt-1 text-earth-500">
                            Changed the text above in English? <a href={googleTranslateUrl(drafts[id], draftLangs[id])} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 dark:text-brand-300 hover:underline">Translate your text to {DRAFT_LANGUAGES[draftLangs[id]]} ↗</a> and paste it back.
                          </p>
                        </details>
                      )}
                      <div className="flex items-center gap-2 mt-3 flex-wrap">
                        <button
                          onClick={() => { if (sendErrors[id] || confirm(`Send this reply to ${c.email}?`)) sendDraft(id) }}
                          className={`btn-sm ${sendErrors[id] ? 'btn-danger' : 'btn-primary'}`}
                          disabled={sendingIds.has(id)}
                        >
                          {sendErrors[id] ? (
                            <><RefreshCw className="w-3.5 h-3.5 mr-1" /> {sendingIds.has(id) ? 'Resending…' : 'Resend'}</>
                          ) : (
                            <><Mail className="w-3.5 h-3.5 mr-1" /> {sendingIds.has(id) ? 'Sending…' : 'Send reply'}</>
                          )}
                        </button>
                        {sendErrors[id] && (
                          <span className="text-xs text-red-500">Failed: {sendErrors[id]}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <button onClick={() => toggleDraft(id)} className="p-2 rounded-lg text-earth-500 hover:text-brand-700 hover:bg-brand-500/10 self-start"
                    title={drafts[id] ? 'Hide draft' : 'Generate draft reply'}>
                    <Sparkles className={`w-4 h-4 ${drafts[id] ? 'text-brand-600' : ''}`} />
                  </button>
                  <button onClick={() => removeThread(id)} className="p-2 rounded-lg text-earth-500 hover:text-red-600 hover:bg-red-500/10 self-start" title="Delete conversation">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
            )
          })}
        </div>
      )}

      {payModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPayModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">Mark school as paid</h3>
            <p className="text-sm text-earth-400 mb-4">Record how they paid (cash, check, Venmo, etc.)</p>
            <div className="space-y-3">
              <textarea
                className="input" rows={3}
                placeholder="e.g. Paid via check #1024 on June 1"
                value={payNotes} onChange={(e) => setPayNotes(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setPayModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => markPaid(payModal)} className="btn-primary flex-1">Mark as paid</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowInviteModal(false)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">{inviteKind === 'organization' ? 'Invite an organization' : 'Invite a school'}</h3>
            <p className="text-sm text-earth-400 mb-4">
              {inviteKind === 'organization'
                ? "They'll get an email with a link to set their own password, then they can add their own schools. The link expires in 3 days."
                : "They'll get an email with a link to set their own password and school code. The link expires in 3 days."}
            </p>
            <div className="space-y-3">
              <input
                className="input" placeholder={inviteKind === 'organization' ? 'Organization name' : 'School name'}
                value={inviteName} onChange={(e) => setInviteName(e.target.value)}
              />
              <input
                className="input" type="email" placeholder={inviteKind === 'organization' ? 'admin@district.edu' : 'admin@school.edu'}
                value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setShowInviteModal(false)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={sendInvite} className="btn-primary flex-1" disabled={sendingInvite || !inviteName.trim() || !inviteEmail.trim()}>
                  {sendingInvite ? 'Sending…' : 'Send invite'}
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {priceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPriceModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><DollarSign className="w-4 h-4 text-brand-400" /> School price</h3>
            <p className="text-sm text-earth-400 mb-4">Saved per school. Used as the default amount when you send this school a payment notice.</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Amount</label>
                  <input
                    type="text" className="input"
                    placeholder="e.g. $200"
                    value={priceAmountDraft} onChange={(e) => setPriceAmountDraft(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Billing period</label>
                  <select
                    className="input" value={pricePeriodDraft}
                    onChange={(e) => setPricePeriodDraft(e.target.value)}
                    disabled={!priceAmountDraft.trim()}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setPriceModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => savePrice(priceModal)} className="btn-primary flex-1" disabled={savingPrice}>{savingPrice ? 'Saving…' : 'Save price'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {noteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setNoteModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-amber-400" /> Internal note</h3>
            <p className="text-sm text-earth-400 mb-4">Only visible to admins — the school never sees this.</p>
            <div className="space-y-3">
              <textarea
                className="input" rows={4}
                placeholder="e.g. Called 6/1, they're waiting on district approval for the wire"
                value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setNoteModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => saveNote(noteModal)} className="btn-primary flex-1" disabled={savingNote}>{savingNote ? 'Saving…' : 'Save note'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {orgNoteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOrgNoteModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-amber-400" /> Internal note</h3>
            <p className="text-sm text-earth-400 mb-4">Only visible to admins — the organization never sees this.</p>
            <div className="space-y-3">
              <textarea
                className="input" rows={4}
                placeholder="e.g. Called 6/1, they're waiting on district approval for the wire"
                value={orgNoteDraft} onChange={(e) => setOrgNoteDraft(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setOrgNoteModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => saveOrgNote(orgNoteModal)} className="btn-primary flex-1" disabled={savingOrgNote}>{savingOrgNote ? 'Saving…' : 'Save note'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {orgPayModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOrgPayModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">Mark organization as paid</h3>
            <p className="text-sm text-earth-400 mb-4">Record how they paid (wire, check, etc.)</p>
            <div className="space-y-3">
              <textarea
                className="input" rows={3}
                placeholder="e.g. Paid via wire on June 1"
                value={orgPayNotes} onChange={(e) => setOrgPayNotes(e.target.value)}
              />
              <div className="flex gap-2">
                <button onClick={() => setOrgPayModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => updateOrgPayment(orgPayModal, 'paid', orgPayNotes)} className="btn-primary flex-1">Mark as paid</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {dueDateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => { setDueDateModal(null); setDueDateDraft('') }}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">Payment due date</h3>
            <p className="text-sm text-earth-400 mb-4">Saved for this school only.</p>
            <div className="space-y-3">
              <input type="date" className="input" value={dueDateDraft} onChange={(e) => setDueDateDraft(e.target.value)} />
              <div className="flex gap-2">
                <button onClick={() => { setDueDateModal(null); setDueDateDraft('') }} className="btn-ghost flex-1">Cancel</button>
                {dueDateDraft && <button onClick={() => saveDueDate(dueDateModal, '')} className="btn-ghost flex-1" disabled={savingDueDate}>Clear</button>}
                <button onClick={() => saveDueDate(dueDateModal)} className="btn-primary flex-1" disabled={savingDueDate || !dueDateDraft}>{savingDueDate ? 'Saving…' : 'Save'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {bulkOpen && <BulkEmailDialog picked={bulkPicked} onClose={(sent) => { setBulkOpen(false); if (sent) setBulkPicked([]) }} />}
      {crmFor && <CrmDialog kind={crmFor.kind} id={crmFor.id} onClose={() => { setCrmFor(null); if (searchParams.get('crm')) { const n = new URLSearchParams(searchParams); n.delete('crm'); setSearchParams(n, { replace: true }) } }} />}
      {couponsFor && <CouponsDialog entityType={couponsFor.entityType} entity={couponsFor.entity} onClose={() => setCouponsFor(null)} />}

      {orgPriceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOrgPriceModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><DollarSign className="w-4 h-4 text-brand-400" /> Organization price</h3>
            <p className="text-sm text-earth-400 mb-4">Saved for this organization only.</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Amount</label>
                  <input
                    type="text" className="input"
                    placeholder="e.g. $2000"
                    value={orgPriceAmountDraft} onChange={(e) => setOrgPriceAmountDraft(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Billing period</label>
                  <select
                    className="input" value={orgPricePeriodDraft}
                    onChange={(e) => setOrgPricePeriodDraft(e.target.value)}
                    disabled={!orgPriceAmountDraft.trim()}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={orgPricePerSchoolDraft} onChange={(e) => setOrgPricePerSchoolDraft(e.target.checked)} disabled={!orgPriceAmountDraft.trim()} />
                <span>Price per school<span className="block text-xs text-earth-400">The invoice is this amount times every school in the organization when you send it.</span></span>
              </label>
              {orgPricePerSchoolDraft && (() => {
                const org = organizations.find((o) => o.id === orgPriceModal)
                const t = org && orgPerSchoolTotal({ ...org, price_amount: orgPriceAmountDraft, price_per_school: true })
                return t ? <p className="text-xs text-brand-400">Today: {t.label}</p> : null
              })()}
              <div className="flex gap-2">
                <button onClick={() => setOrgPriceModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={() => saveOrgPrice(orgPriceModal)} className="btn-primary flex-1" disabled={savingOrgPrice}>{savingOrgPrice ? 'Saving…' : 'Save price'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {orgDueDateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => { setOrgDueDateModal(null); setOrgDueDateDraft('') }}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">Payment due date</h3>
            <p className="text-sm text-earth-400 mb-4">Saved for this organization only.</p>
            <div className="space-y-3">
              <input type="date" className="input" value={orgDueDateDraft} onChange={(e) => setOrgDueDateDraft(e.target.value)} />
              <div className="flex gap-2">
                <button onClick={() => { setOrgDueDateModal(null); setOrgDueDateDraft('') }} className="btn-ghost flex-1">Cancel</button>
                {orgDueDateDraft && <button onClick={() => saveOrgDueDate(orgDueDateModal, '')} className="btn-ghost flex-1" disabled={savingOrgDueDate}>Clear</button>}
                <button onClick={() => saveOrgDueDate(orgDueDateModal)} className="btn-primary flex-1" disabled={savingOrgDueDate || !orgDueDateDraft}>{savingOrgDueDate ? 'Saving…' : 'Save'}</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {announceAudience && (
        <AnnouncementComposer defaultAudience={announceAudience} onClose={() => setAnnounceAudience(null)} />
      )}

      {showNotifyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => { setShowNotifyModal(false); setNotifySchoolId(null); setNotifyOrgId(null); setNotifyAmount(''); setNotifyBillingPeriod('monthly') }}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2">
              {notifyOrgId ? 'Notify this organization' : notifySchoolId ? 'Notify this school' : 'Notify all schools'}
            </h3>
            <p className="text-sm text-earth-400 mb-4">
              {notifyOrgId
                ? 'Sent by email to the organization\'s contact address. The due date on file is included automatically. Amount is prefilled from this organization\'s saved price — edit it here to override just this email.'
                : <>
                    Sent by email and shown on the school dashboard. The due date on file is included automatically.
                    {notifySchoolId ? ' Amount is prefilled from this school\'s saved price — edit it here to override just this email.' : ' Leave amount blank to use each school\'s own saved price; filling it in overrides every school for this send.'}
                  </>}
            </p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Amount owed (optional)</label>
                  <input
                    type="text" className="input"
                    placeholder="e.g. $500"
                    value={notifyAmount} onChange={(e) => setNotifyAmount(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Billing period</label>
                  <select
                    className="input" value={notifyBillingPeriod}
                    onChange={(e) => setNotifyBillingPeriod(e.target.value)}
                    disabled={!notifyAmount.trim()}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Payment instructions</label>
                <textarea
                  className="input" rows={3}
                  placeholder="e.g. Pay by bank transfer to Acct #1234, Routing #5678, memo: your school code"
                  value={notifyMsg} onChange={(e) => setNotifyMsg(e.target.value)}
                />
              </div>
              {noticePreviewError && <p role="alert" className="text-sm text-red-500">{noticePreviewError}</p>}
              <button type="button" onClick={previewNotify} className="btn-ghost w-full" disabled={previewingNotice || !notifyMsg.trim()}>
                <Eye className="w-4 h-4 mr-1.5" /> {previewingNotice ? 'Opening…' : 'Preview email'}
              </button>
              <div className="flex gap-2">
                <button onClick={() => { setShowNotifyModal(false); setNotifySchoolId(null); setNotifyOrgId(null); setNotifyAmount(''); setNotifyBillingPeriod('monthly') }} className="btn-ghost flex-1">Cancel</button>
                <button onClick={sendNotify} className="btn-primary flex-1" disabled={!notifyMsg.trim()}>Send</button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {invitePreview && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setInvitePreview(null)}>
          <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><Gift className="w-4 h-4 text-brand-400" /> Send referral invites</h3>
            <p className="text-sm text-earth-400 mb-3">
              {invitePreview.wouldSend === 0
                ? 'Nobody to send to — everyone listed has already been invited.'
                : `${invitePreview.wouldSend} separate email${invitePreview.wouldSend === 1 ? '' : 's'} will be sent, one per customer.`}
            </p>
            <div className="max-h-60 overflow-y-auto rounded-xl bg-earth-500/5 p-2 space-y-1">
              {invitePreview.recipients.map((r) => (
                <div key={`${r.entityType}:${r.entityId}`} className={`text-xs flex items-center justify-between gap-2 ${r.skipped ? 'opacity-50' : ''}`}>
                  <span className="min-w-0 truncate">{r.name} <span className="text-earth-500">· {r.email}</span></span>
                  <span className="font-mono shrink-0">{r.skipped || r.code}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setInvitePreview(null)} className="btn-ghost flex-1">Cancel</button>
              <button onClick={sendInvites} disabled={sendingInvites || invitePreview.wouldSend === 0} className="btn-primary flex-1">
                {sendingInvites ? 'Sending…' : `Send ${invitePreview.wouldSend}`}
              </button>
            </div>
          </Card>
        </div>
      )}
      {invoiceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setInvoiceModal(null)}>
          <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><Receipt className="w-4 h-4 text-brand-400" /> Send invoice</h3>
            <p className="text-sm text-earth-400 mb-4">To {invoiceModal.entityName}. Emailed immediately and added to their payment history.</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Amount</label>
                  <input
                    type="number" step="0.01" min="0" className="input"
                    placeholder="e.g. 200"
                    value={invoiceAmountDraft} onChange={(e) => setInvoiceAmountDraft(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Billing period</label>
                  <select className="input" value={invoiceBillingPeriodDraft} onChange={(e) => setInvoiceBillingPeriodDraft(e.target.value)}>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="one_time">One-time</option>
                  </select>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="label">Description</label>
                  <button
                    type="button"
                    onClick={() => setInvoiceDescriptionDraft(generateInvoiceDescription({ entityName: invoiceModal.entityName, billingPeriod: invoiceBillingPeriodDraft }))}
                    className="text-xs text-brand-400 hover:text-brand-300 inline-flex items-center gap-1 mb-1"
                  >
                    <Sparkles className="w-3 h-3" /> Generate with AI
                  </button>
                </div>
                <textarea
                  className="input" rows={2}
                  placeholder="e.g. VolunTrack subscription — fall semester"
                  value={invoiceDescriptionDraft} onChange={(e) => setInvoiceDescriptionDraft(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Due date (optional)</label>
                <input type="date" className="input" value={invoiceDueDateDraft} onChange={(e) => setInvoiceDueDateDraft(e.target.value)} />
              </div>
              <div>
                <label className="label">Purchase order number (optional)</label>
                <input
                  type="text" className="input" maxLength={64}
                  placeholder="The PO number the customer gave you"
                  value={invoicePoNumberDraft} onChange={(e) => setInvoicePoNumberDraft(e.target.value)}
                />
              </div>
              {/* Fee lines and tax (#968): tax is on the price after any discount plus the fees. */}
              <div className="rounded-xl p-3 text-sm border border-white/10 space-y-2">
                <p className="font-medium">Fees and tax (optional)</p>
                {invoiceFeesDraft.map((f, i) => (
                  <div key={i} className="flex gap-2">
                    <input className="input flex-1" maxLength={80} placeholder="e.g. Sign-up fee" aria-label="Fee name" value={f.label}
                      onChange={(e) => setInvoiceFeesDraft((rows) => rows.map((r, j) => (j === i ? { ...r, label: e.target.value } : r)))} />
                    <input className="input w-28" inputMode="decimal" placeholder="$" aria-label="Fee amount" value={f.amount}
                      onChange={(e) => setInvoiceFeesDraft((rows) => rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))} />
                    <button type="button" className="btn-ghost btn-sm" aria-label="Remove fee" onClick={() => setInvoiceFeesDraft((rows) => rows.filter((_, j) => j !== i))}>✕</button>
                  </div>
                ))}
                {invoiceFeesDraft.length < MAX_FEE_LINES && (
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setInvoiceFeesDraft((rows) => [...rows, { label: '', amount: '' }])}>+ Add a fee</button>
                )}
                <div className="flex items-center gap-2">
                  <label htmlFor="invoice-tax" className="text-earth-400">Tax %</label>
                  <input id="invoice-tax" className="input w-24" inputMode="decimal" placeholder="0" value={invoiceTaxDraft} onChange={(e) => setInvoiceTaxDraft(e.target.value)} />
                </div>
                {(() => {
                  const base = Number(invoiceAmountDraft)
                  if (!Number.isFinite(base) || base <= 0) return null
                  const asked = readCharges(invoiceFeesDraft, invoiceTaxDraft)
                  if (asked.error) return <p className="text-xs text-red-400">{asked.error}</p>
                  if (!asked.fees.length && !asked.taxPercent) return null
                  const c = invoiceCharges(invoiceTotals ? invoiceTotals.total : base, asked.fees, asked.taxPercent)
                  return (
                    <p className="text-xs text-earth-300">
                      Price ${c.priceTotal.toFixed(2)}{c.feesTotal ? ` + fees $${c.feesTotal.toFixed(2)}` : ''}{c.taxPercent ? ` + tax $${c.taxAmount.toFixed(2)}` : ''} = <strong>${c.total.toFixed(2)}</strong>
                    </p>
                  )
                })()}
              </div>
              {invoicePromo?.credits?.length > 0 && !applyCouponToInvoice && (
                <div className="rounded-xl p-3 text-sm bg-brand-500/10 border border-brand-500/30">
                  <p className="font-medium flex items-center gap-1.5"><Gift className="w-3.5 h-3.5 text-brand-400" /> Referral credits</p>
                  <div className="mt-2 space-y-1.5">
                    {invoicePromo.credits.map((c) => (
                      <label key={c.id} className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="referral-credit"
                          className="mt-0.5"
                          checked={selectedCreditId === c.id}
                          onChange={() => { setSelectedCreditId(c.id); setApplyPromoToInvoice(false) }}
                        />
                        <span>{Number(c.percent_off)}% off — for referring {c.referred_name || 'a new customer'}</span>
                      </label>
                    ))}
                    <label className="flex items-start gap-2 text-earth-500">
                      <input
                        type="radio"
                        name="referral-credit"
                        className="mt-0.5"
                        checked={selectedCreditId === ''}
                        onChange={() => setSelectedCreditId('')}
                      />
                      <span>Don&apos;t use a credit</span>
                    </label>
                  </div>
                </div>
              )}
              {invoicePromo?.coupon && (
                <div className="rounded-xl p-3 text-sm bg-brand-500/10 border border-brand-500/30">
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-0.5" checked={applyCouponToInvoice} onChange={(e) => setApplyCouponToInvoice(e.target.checked)} />
                    <span>
                      <span className="font-medium">Apply their coupon</span>
                      {' — '}{Number(invoicePromo.coupon.percent_off) >= 100 ? 'free' : `${Number(invoicePromo.coupon.percent_off)}% off`}
                      <span className="text-earth-500"> · <span className="font-mono">…{invoicePromo.coupon.code_hint}</span>{invoicePromo.coupon.note ? ` (${invoicePromo.coupon.note})` : ''}</span>
                    </span>
                  </label>
                  {applyCouponToInvoice && invoiceTotals && (
                    <p className="text-xs text-earth-600 dark:text-earth-300 mt-1.5 ml-6">They pay ${invoiceTotals.total.toFixed(2)} instead of ${invoiceTotals.subtotal.toFixed(2)}.</p>
                  )}
                </div>
              )}
              {invoicePromo?.eventOffer && !selectedCreditId && !applyCouponToInvoice && (
                <div className="rounded-xl p-3 text-sm bg-brand-500/10 border border-brand-500/30">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={applyEventToInvoice}
                      onChange={(e) => { setApplyEventToInvoice(e.target.checked); if (e.target.checked) setApplyPromoToInvoice(false) }}
                    />
                    <span>
                      <span className="font-medium">Apply the event code</span>
                      {' — '}{invoicePromo.eventOffer.percentOff}% off
                      <span className="text-earth-500"> · <span className="font-mono">{invoicePromo.eventOffer.code}</span> ({invoicePromo.eventOffer.teamMember}{invoicePromo.eventOffer.eventName ? `, ${invoicePromo.eventOffer.eventName}` : ''})</span>
                    </span>
                  </label>
                  {applyEventToInvoice && invoiceTotals && (
                    <p className="text-xs text-earth-600 dark:text-earth-300 mt-1.5 ml-6">
                      ${invoiceTotals.subtotal.toFixed(2)} − ${invoiceTotals.discountAmount.toFixed(2)} ={' '}
                      <strong>${invoiceTotals.total.toFixed(2)}</strong> due
                    </p>
                  )}
                </div>
              )}
              {invoicePromo?.offer && !selectedCreditId && !applyEventToInvoice && !applyCouponToInvoice && (
                <div className={`rounded-xl p-3 text-sm ${invoicePromoCheck.eligible ? 'bg-brand-500/10 border border-brand-500/30' : 'bg-earth-500/5'}`}>
                  <label className={`flex items-start gap-2 ${invoicePromoCheck.eligible ? '' : 'opacity-60'}`}>
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      disabled={!invoicePromoCheck.eligible}
                      checked={applyPromoToInvoice && invoicePromoCheck.eligible}
                      onChange={(e) => setApplyPromoToInvoice(e.target.checked)}
                    />
                    <span>
                      <span className="font-medium">Apply {invoicePromo.offer.headline || 'the join offer'}</span>
                      {' — '}{promoLabel(invoicePromo.offer)}
                      {invoicePromo.offer.code && (
                        <span className="text-earth-500"> · <span className="font-mono">{invoicePromo.offer.code}</span></span>
                      )}
                    </span>
                  </label>
                  {typeof invoicePromo.remaining === 'number' && (
                    <p className="text-xs text-earth-500 mt-1.5 ml-6">
                      {invoicePromo.remaining} of {invoicePromo.offer.maxRedemptions} uses left.
                    </p>
                  )}
                  {!invoicePromoCheck.eligible && invoicePromoCheck.reason && (
                    <p className="text-xs text-earth-500 mt-1.5 ml-6">{invoicePromoCheck.reason}</p>
                  )}
                  {invoiceTotals && (
                    <p className="text-xs text-earth-600 dark:text-earth-300 mt-1.5 ml-6">
                      ${invoiceTotals.subtotal.toFixed(2)} − ${invoiceTotals.discountAmount.toFixed(2)} ={' '}
                      <strong>${invoiceTotals.total.toFixed(2)}</strong> due
                    </p>
                  )}
                </div>
              )}
              {invoicePreviewError && <p role="alert" className="text-sm text-red-500">{invoicePreviewError}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => previewInvoice('pdf')} className="btn-ghost flex-1" disabled={previewingInvoice || !invoiceAmountDraft.trim() || !invoiceDescriptionDraft.trim()}>
                  <Eye className="w-4 h-4 mr-1.5" /> Preview PDF
                </button>
                <button type="button" onClick={() => previewInvoice('email')} className="btn-ghost flex-1" disabled={previewingInvoice || !invoiceAmountDraft.trim() || !invoiceDescriptionDraft.trim()}>
                  <Mail className="w-4 h-4 mr-1.5" /> Preview email
                </button>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setInvoiceModal(null)} className="btn-ghost flex-1">Cancel</button>
                <button onClick={sendInvoice} className="btn-primary flex-1" disabled={sendingInvoice || !invoiceAmountDraft.trim() || !invoiceDescriptionDraft.trim()}>
                  {sendingInvoice ? 'Sending…' : invoiceTotals ? `Send $${invoiceTotals.total.toFixed(2)}` : 'Send invoice'}
                </button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {emailPreview && <EmailPreview email={emailPreview} onClose={() => setEmailPreview(null)} />}
      {showSentNotices && <SentNotices onClose={() => setShowSentNotices(false)} />}

      {invoicePdf && (
        <PdfPreview
          title={invoicePdf.title}
          filename={invoicePdf.filename}
          getBlob={(opts) => (invoicePdf.all
            ? generateInvoicesPDFBlob(invoicePdf.all, opts)
            : generateInvoicePDF({ ...invoicePdf.pdf, returnBlob: true, ...opts }))}
          onClose={() => setInvoicePdf(null)}
        />
      )}

      {historyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setHistoryModal(null)}>
          <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold mb-2 flex items-center gap-2"><History className="w-4 h-4 text-earth-400" /> Payment history</h3>
            <p className="text-sm text-earth-400 mb-3">{historyModal.entityName}</p>
            {!loadingHistory && (
              <label className="flex items-start gap-2 text-sm mb-4 cursor-pointer" data-testid="pay-together-toggle">
                <input type="checkbox" className="mt-0.5" checked={historyPayTogether} onChange={togglePayTogether} />
                <span>Can pay several invoices in one payment<span className="block text-xs text-earth-400">Off: each invoice is paid, and confirmed, on its own.</span></span>
              </label>
            )}
            {!loadingHistory && (
              <CancelPlanPanel
                key={historyModal.entityId}
                entityType={historyModal.entityType}
                entityId={historyModal.entityId}
                refunds={historyRefunds}
                onChange={(msg) => {
                  openHistory(historyModal.entityType, { id: historyModal.entityId, name: historyModal.entityName, account_code: historyModal.accountCode })
                  if (historyModal.entityType === 'school') loadSchools(); else loadOrganizations()
                  setToastMessage(msg); setToast(true)
                }}
              />
            )}
            {!loadingHistory && sentInvoices.length > 0 && (
              <button type="button" onClick={viewAllInvoices} className="btn-primary w-full mb-3">
                <Eye className="w-4 h-4 mr-1.5" /> See all {sentInvoices.length} invoice{sentInvoices.length === 1 ? '' : 's'}
              </button>
            )}
            {loadingHistory ? (
              <p className="text-sm text-earth-400 py-4 text-center">Loading…</p>
            ) : historyEvents.length === 0 ? (
              <p className="text-sm text-earth-400 py-4 text-center">No invoices or payment changes yet.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {historyEvents.map((ev) => (
                  <div key={ev.id} className="p-2.5 rounded-lg bg-earth-500/5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {ev.event_type === 'invoice_sent' && `Invoice ${ev.invoice_number} sent`}
                        {ev.event_type === 'invoice_paid' && `Invoice ${ev.invoice_number} paid`}
                        {ev.event_type === 'invoice_void' && `Invoice ${ev.invoice_number} voided`}
                        {ev.event_type === 'status_paid' && 'Marked paid'}
                        {ev.event_type === 'status_unpaid' && 'Marked unpaid'}
                        {ev.event_type === 'status_rejected' && 'Payment rejected'}
                        {ev.event_type === 'invoice_claimed' && `They say ${ev.invoice_number} is paid`}
                        {ev.event_type === 'invoice_claim_rejected' && `${ev.invoice_number}: payment not matched`}
                        {ev.event_type === 'invoice_pending' && `${ev.invoice_number}: pending at the bank`}
                        {ev.event_type === 'refund_started' && 'Cancellation started'}
                        {ev.event_type === 'refund_confirmed' && 'They confirmed cancelling'}
                        {ev.event_type === 'refund_sent' && 'Refund sent'}
                        {ev.event_type === 'refund_withdrawn' && 'Cancellation withdrawn'}
                      </span>
                      {ev.amount != null && <span className="text-earth-400">${Number(ev.amount).toFixed(2)}</span>}
                    </div>
                    <p className="text-xs text-earth-400 mt-0.5">{new Date(ev.created_at).toLocaleString()}{ev.po_number && ` · ${poLabel(ev.po_number)}`}</p>
                    {ev.notes && <p className="text-xs text-earth-500 mt-1">{ev.notes}</p>}
                    {ev.event_type === 'invoice_sent' && ev.reminders?.length > 0 && (
                      <p className="text-xs text-amber-500 mt-1" data-testid="invoice-reminders">
                        Reminders: {ev.reminders.map((r) => `${{ before: '3 days before', due: 'due day', after: '7 days late' }[r.stage]} (${new Date(r.sentAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}${r.status === 'logged' ? ', test address' : ''})`).join(' · ')}
                      </p>
                    )}
                    {ev.event_type === 'invoice_sent' && ev.invoice_status === 'sent' && ev.claimed_at && (
                      <p className={`text-xs mt-1 ${ev.claim_rejected_at ? 'text-red-400' : 'text-amber-500'}`} data-testid="invoice-claim">
                        {ev.claim_rejected_at ? 'Not matched' : ev.payment_pending_at ? `Pending at the bank since ${new Date(ev.payment_pending_at).toLocaleDateString([], { month: 'short', day: 'numeric' })} · account works meanwhile` : 'They say it’s paid'} · ref <span className="font-mono">{ev.claim_ref}</span> · {new Date(ev.claimed_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                        {ev.claim_paid_on && ` · they paid ${new Date(`${ev.claim_paid_on}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}${ev.claim_paid_time ? ` at ${new Date(`2000-01-01T${ev.claim_paid_time}`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}`}
                        {ev.claim_with && ` · paid together with ${ev.claim_with}`}
                        {ev.claim_rejected_at && ev.claim_reject_note && ` · ${ev.claim_reject_note}`}
                      </p>
                    )}
                    {ev.event_type === 'invoice_sent' && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        <button onClick={() => viewInvoicePdf(ev)} className="btn-sm btn-ghost">
                          <Eye className="w-3.5 h-3.5 mr-1" /> View
                        </button>
                        <button onClick={() => downloadInvoicePdf(ev)} className="btn-sm btn-ghost">
                          <Download className="w-3.5 h-3.5 mr-1" /> PDF
                        </button>
                        {ev.invoice_status === 'paid' && ev.billing_period !== 'one_time' && <RefundCalculator invoice={ev} />}
                        {ev.invoice_status === 'sent' && (
                          <>
                            {ev.claimed_at && !ev.claim_rejected_at ? (
                              <button onClick={() => confirmClaim(ev.invoice_id)} disabled={invoiceActionId === ev.invoice_id} className="btn-sm btn-primary" data-testid="confirm-claim" title="You found this payment: mark it paid and email them">
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> {ev.claim_waiting_with > 0 ? `Yes, all ${ev.claim_waiting_with + 1} are paid` : 'Yes, it’s paid'}
                              </button>
                            ) : (
                              <button onClick={() => resolveInvoice(ev.invoice_id, 'paid')} disabled={invoiceActionId === ev.invoice_id} className="btn-sm btn-primary">
                                Mark paid
                              </button>
                            )}
                            {ev.claimed_at && !ev.claim_rejected_at && !ev.payment_pending_at && (
                              <button onClick={() => markPending(ev.invoice_id)} disabled={invoiceActionId === ev.invoice_id} className="btn-sm btn-ghost text-sky-400" data-testid="mark-pending" title="It shows at the bank but hasn't cleared: keep their account working until you decide">
                                <Clock className="w-3.5 h-3.5 mr-1" /> Pending at bank
                              </button>
                            )}
                            {ev.claimed_at && !ev.claim_rejected_at && (
                              <button onClick={() => rejectClaim(ev.invoice_id)} disabled={invoiceActionId === ev.invoice_id} className="btn-sm btn-ghost text-amber-500" title="The confirmation number didn't match a payment">
                                Not matched
                              </button>
                            )}
                            <button onClick={() => { if (confirm('Void this invoice? It cannot be reopened.')) resolveInvoice(ev.invoice_id, 'void') }} disabled={invoiceActionId === ev.invoice_id} className="btn-sm btn-ghost text-red-400">
                              <Ban className="w-3.5 h-3.5 mr-1" /> Void
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2 mt-4">
              <button onClick={() => setHistoryModal(null)} className="btn-ghost flex-1">Close</button>
            </div>
          </Card>
        </div>
      )}

      <Toast open={toast} onClose={() => setToast(false)}>{toastMessage}</Toast>
    </AppLayout>
  )
}
