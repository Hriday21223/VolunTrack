import { createPortal } from 'react-dom'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, X } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { setMenuOrigin } from '@/lib/menuOrigin.js'
import { cn } from '@/utils/cn.js'
import { tr, language } from '@/lib/i18n.js'
import { buzz, freshNotifications } from '@/lib/buzz.js'
import { readingMs, groupSame } from '@/lib/toastTiming.js'
import { useToastTimer } from '@/lib/useToastTimer.js'
import { usePresence } from '@/hooks/usePresence.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const POLL_MS = 60 * 1000
// Admins hear about messages sooner, and keep checking in a background tab so
// the desktop notice can reach them (#1275).
const ADMIN_POLL_MS = 20 * 1000
const TOAST_MS = 7000
const PANEL_MAX = 352 // 22rem
const GUTTER = 16

// A heading per kind (server/notifications.js NOTIFICATION_KINDS), so it can
// be translated; the server's English title is the fallback for a kind this
// build doesn't know yet.
const KIND_LABELS = {
  signup_approved: tr('Sign-up approved'),
  event_rescheduled: tr('Event date changed'),
  signup_rejected: tr('Sign-up not accepted'),
  waitlist_spot: tr("You're off the waitlist"),
  new_task: tr('New task'),
  past_volunteer_invite: tr('Invitation'),
  hours_approved: tr('Hours approved'),
  hours_rejected: tr('Hours not approved'),
  hours_reminder: tr('Hours reminder'),
  supervisor_link_expired: tr('Supervisor link expired'),
  supervisor_wrong_person: tr('Check your supervisor’s email'),
  friend_joined: tr('A friend joined'),
  parent_cheer: tr('Proud of you'),
  shoutout: tr('Shoutout'),
  parent_ok_request: tr('Needs your OK'),
  parent_ok_given: tr('Your parent said yes'),
  parent_ok_declined: tr('Your parent said no'),
  comeback_nudge: tr('We miss you'),
  tip: tr('Tip'),
  welcome_step: tr('Getting started'),
  come_back: tr('Welcome back'),
  task_alert: tr('New opportunities'),
  deadline_reminder: tr('Hours due soon'),
  saved_task_reminder: tr('Saved task'),
  task_thanks: tr('A thank-you'),
  cohost_added: tr('You are a co-host'),
  volunteer_late: tr('Volunteer running late'),
  volunteer_cancelled_day_of: tr("Volunteer can't make it"),
  task_question: tr('New question'),
  task_answer: tr('Your question was answered'),
  attendance_nudge: tr('Mark attendance'),
  child_checked_in: tr('Checked in'),
  child_checked_out: tr('Checked out'),
  child_hours_approved: tr('Hours approved'),
  child_hours_rejected: tr('Hours not approved'),
  child_deadline: tr('Hours due soon'),
  parent_account_help: tr('Account help'),
  signin_request: tr('Sign-in request'),
  club_assignment: tr('New club assignment'),
  sign_reminder: tr('Sign the hours'),
  log_hours_nudge: tr('Log your hours'),
  account_handover: tr('New main admin'),
  reference_received: tr('New reference'),
  reference_declined: tr('Reference request'),
  report_approved: tr('Report approved'),
  report_rejected: tr('Report sent back'),
  goal_reached: tr('Goal reached'),
  rate_task: tr('Rate an event'),
  event_message: tr('Event message'),
  your_week: tr('Your week'),
  // The admin panel is English only.
  admin_chat: 'Team chat',
  admin_ok_request: 'Needs your OK',
  admin_ok_answer: 'Your request',
  admin_assigned: 'Inbox',
  admin_help_waiting: 'Help desk',
  admin_time_off: 'Time off',
  admin_meeting: 'Calendar',
  admin_pay: 'Pay',
  admin_task: 'Tasks',
  admin_mention: 'Mentioned you',
  admin_help_shift: 'Help desk shift',
  admin_inbox: 'Inbox',
  admin_report: 'Report',
}

const getToken = () => {
  try { return localStorage.getItem('voluntrack:auth_token') } catch { return null }
}

const relative = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
function timeAgo(value) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000)
  if (!Number.isFinite(seconds)) return ''
  const abs = Math.abs(seconds)
  if (abs < 60) return relative.format(0, 'second')
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute')
  if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour')
  return relative.format(Math.round(seconds / 86400), 'day')
}

// The bell in the app header: approvals, waitlist spots, new tasks from
// followed organizers and hour decisions (server/routes/notifications.js).
// Polls once a minute, only while the tab is visible. A local-only account
// (no token) has no server to ask, so it shows nothing.
export default function NotificationBell({ className }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [unread, setUnread] = useState(0)
  // Rings when the unread count goes up (#1545), not on the first load.
  const [ringing, setRinging] = useState(false)
  const lastUnread = useRef(null)
  useEffect(() => {
    if (lastUnread.current !== null && unread > lastUnread.current) {
      setRinging(true)
      const t = setTimeout(() => setRinging(false), 1000)
      lastUnread.current = unread
      return () => clearTimeout(t)
    }
    lastUnread.current = unread
    return undefined
  }, [unread])
  const [open, setOpen] = useState(false)
  // The panel opens in about 250 ms and closes in about 150 ms (#1822).
  const { mounted: panelShown, closing: panelClosing } = usePresence(open)
  const [loaded, setLoaded] = useState(false)
  const [hasToken, setHasToken] = useState(() => Boolean(getToken()))
  // Where the panel sits, relative to the bell. The bell isn't always at the
  // right edge (the header wraps on a phone), so the panel is clamped to the
  // screen with a 16px gutter rather than hung off the bell's right side.
  const [panel, setPanel] = useState({ left: 0, width: PANEL_MAX })
  const [toast, setToast] = useState(null) // { n, count, rest: [{ item, count }] }
  const [fanned, setFanned] = useState(false)
  const swipeRef = useRef(null)
  const rootRef = useRef(null)
  const userIdRef = useRef(null)
  userIdRef.current = user?.id || null

  const load = useCallback(async () => {
    const token = getToken()
    setHasToken(Boolean(token))
    if (!token) return
    try {
      const r = await fetch(`${apiUrl}/notifications`, { headers: { Authorization: `Bearer ${token}` } })
      if (!r.ok) return
      const d = await r.json()
      const list = d.notifications || []
      setItems(list)
      setUnread(Number(d.unread) || 0)
      setLoaded(true)
      if (userIdRef.current) {
        // A chat you're looking at right now doesn't need to buzz.
        const here = document.visibilityState === 'visible' ? window.location.pathname + window.location.search : ''
        const fresh = freshNotifications(userIdRef.current, list).filter((n) => !(n.kind === 'admin_chat' && here === n.link))
        if (fresh.length) {
          const n = fresh[0]
          buzz(n, () => openRef.current?.(n))
          // The same notice several times shows once with a count; the
          // others stack behind it and fan out on hover or tap.
          const [first, ...rest] = groupSame(fresh)
          setToast({ n: first.item, count: first.count, rest })
          setFanned(false)
        }
      }
    } catch { /* offline or asleep: try again on the next tick */ }
  }, [])

  const isAdmin = user?.role === 'admin'
  useEffect(() => {
    if (!user) return undefined
    load()
    let last = Date.now()
    const tick = () => {
      const visible = document.visibilityState === 'visible'
      const every = isAdmin ? (visible ? ADMIN_POLL_MS : POLL_MS) : POLL_MS
      if ((visible || isAdmin) && Date.now() - last >= every - 1000) { last = Date.now(); load() }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') { last = Date.now(); load() } }
    // A push came in while the app is open (nativePush.js): check right away.
    const onArrived = () => { last = Date.now(); load() }
    const timer = setInterval(tick, isAdmin ? ADMIN_POLL_MS : POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('voluntrack:notification-arrived', onArrived)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('voluntrack:notification-arrived', onArrived)
    }
  }, [user, isAdmin, load])

  // Long enough to read (longer text, longer time; each stacked notice adds
  // a little), paused while hovered or focused.
  const toastText = toast ? [toast.n.title, toast.n.body, ...toast.rest.map((g) => g.item.title)].join(' ') : ''
  const { pause: pauseToast, resume: resumeToast } = useToastTimer(Boolean(toast), toast ? readingMs(toastText, { min: TOAST_MS }) : null, () => setToast(null))

  const place = useCallback(() => {
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return
    const vw = document.documentElement.clientWidth || window.innerWidth
    const width = Math.min(PANEL_MAX, vw - GUTTER * 2)
    const left = Math.min(Math.max(rect.right - width, GUTTER), vw - GUTTER - width)
    setPanel({ left: left - rect.left, width })
  }, [])

  useEffect(() => {
    if (!open) return undefined
    window.addEventListener('resize', place)
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
    }
  }, [open, place])

  const markRead = async (ids) => {
    const token = getToken()
    if (!token) return
    // Optimistic: the badge drops at once; if the server says no, it goes
    // back as it was (#1821), and the next poll corrects anything else.
    const before = { items, unread }
    const now = new Date().toISOString()
    setItems((list) => list.map((n) => (!ids || ids.includes(n.id) ? { ...n, readAt: n.readAt || now } : n)))
    setUnread((n) => (ids ? Math.max(0, n - ids.length) : 0))
    let ok = false
    try {
      const res = await fetch(`${apiUrl}/notifications/read`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(ids ? { ids } : {}),
      })
      ok = res.ok
    } catch { /* rolled back below */ }
    if (!ok) { setItems(before.items); setUnread(before.unread) }
  }

  // Clear one, or all (#1288): gone from the list for good. Optimistic, and
  // put back if the server refuses (#1821).
  const clear = async (id) => {
    const token = getToken()
    if (!token) return
    if (!id && !window.confirm(tr('Clear every notification? This can’t be undone.'))) return
    const before = { items, unread }
    setItems((list) => (id ? list.filter((n) => n.id !== id) : []))
    setUnread((n) => (id ? Math.max(0, n - (items.find((x) => x.id === id && !x.readAt) ? 1 : 0)) : 0))
    let ok = false
    try {
      const res = await fetch(`${apiUrl}/notifications${id ? `/${encodeURIComponent(id)}` : ''}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      ok = res.ok
    } catch { /* rolled back below */ }
    if (!ok) { setItems(before.items); setUnread(before.unread) }
  }

  const openItem = (n) => {
    if (!n.readAt) markRead([n.id])
    setOpen(false)
    setToast(null)
    if (n.link) navigate(n.link)
  }
  const openRef = useRef(null)
  openRef.current = openItem

  if (!user || !hasToken) return null

  const badge = unread > 99 ? '99+' : String(unread)
  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <button
        type="button"
        onClick={() => {
          if (!open) { place(); load() }
          setOpen((o) => !o)
        }}
        className="relative p-2 rounded-lg text-earth-200 hover:text-white hover:bg-white/10"
        aria-label={unread ? tr('Notifications, {n} unread', { n: unread }) : tr('Notifications')}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Bell className={`w-5 h-5 ${ringing ? 'bell-ring' : ''}`} />
        {unread > 0 && (
          <span key={badge} className="animate-pop absolute -top-0.5 -right-0.5 min-w-[1.15rem] h-[1.15rem] px-1 rounded-full bg-red-600 text-white text-[0.625rem] font-bold leading-[1.15rem] text-center">
            {badge}
          </span>
        )}
      </button>

      {panelShown && (
        <div
          ref={(el) => { if (el && !panelClosing) setMenuOrigin(el, el.parentElement?.querySelector('button')) }}
          role="dialog"
          aria-label={tr('Notifications')}
          aria-hidden={panelClosing || undefined}
          style={{ left: panel.left, width: panel.width }}
          className={`menu-pop ${panelClosing ? 'is-closing' : ''} absolute top-full mt-2 z-50 rounded-2xl border border-earth-800 bg-[#0b1a22] shadow-2xl text-earth-100 overflow-hidden`}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-earth-800">
            <span className="font-semibold text-sm">{tr('Notifications')}</span>
            <span className="flex items-center gap-3">
              {unread > 0 && (
                <button type="button" onClick={() => markRead(null)} className="text-xs font-medium text-brand-300 hover:text-brand-200">
                  {tr('Mark all read')}
                </button>
              )}
              {items.length > 0 && (
                <button type="button" onClick={() => clear(null)} className="text-xs font-medium text-earth-400 hover:text-red-300" data-testid="notifications-clear-all">
                  {tr('Clear all')}
                </button>
              )}
            </span>
          </div>
          <div className="max-h-[min(26rem,70vh)] overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-earth-400">
                {loaded ? tr("You're all caught up.") : tr('Loading…')}
              </p>
            ) : (
              <ul className="divide-y divide-earth-800/70">
                {items.map((n) => (
                  <li key={n.id} className="relative group">
                    <button
                      type="button"
                      onClick={() => clear(n.id)}
                      className="absolute right-2 top-2 p-1 rounded text-earth-500 hover:text-white hover:bg-white/10"
                      aria-label={tr('Clear this notification')}
                      title={tr('Clear this notification')}
                      data-testid="notification-clear"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      className={cn('w-full text-left pl-4 pr-9 py-3 flex gap-3 hover:bg-white/5', !n.readAt && 'bg-brand-500/5')}
                    >
                      <span
                        className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-brand-400')}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-earth-400">
                          {KIND_LABELS[n.kind] || tr('Update')} · {timeAgo(n.createdAt)}
                          {!n.readAt && <span className="sr-only"> ({tr('unread')})</span>}
                        </span>
                        <span className={cn('block text-sm truncate', n.readAt ? 'text-earth-200' : 'font-semibold text-white')}>{n.title}</span>
                        {n.body && <span className="block text-xs text-earth-400 line-clamp-2">{n.body}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {toast && createPortal(
        // Phones (#1688): a banner that drops in from the top, under the
        // notch and any test-account bar, like the phone's own notices; swipe
        // it up to close. Computers keep it in the bottom-right corner. In a
        // portal so the app's blurred top bar can't trap its position.
        <div
          role="status"
          data-testid="buzz-toast"
          key={toast.n.id}
          style={{ '--toast-top': 'calc(env(safe-area-inset-top) + var(--test-banner, 0px) + 0.5rem)' }}
          onTouchStart={(e) => { swipeRef.current = e.touches[0].clientY }}
          onTouchEnd={(e) => {
            const start = swipeRef.current
            swipeRef.current = null
            if (start != null && start - e.changedTouches[0].clientY > 30) setToast(null)
          }}
          onMouseEnter={() => { pauseToast(); setFanned(true) }}
          onMouseLeave={() => { resumeToast(); setFanned(false) }}
          onFocus={pauseToast}
          onBlur={resumeToast}
          className="fixed z-[4500] left-3 right-3 top-[var(--toast-top)] animate-toast-down motion-reduce:animate-none md:z-[60] md:left-auto md:right-6 md:top-auto md:bottom-6 md:w-96 md:animate-slide-up"
        >
          {toast.rest.length > 0 && !fanned && (
            // The stacked look: card edges peeking out behind the top one.
            <>
              <span aria-hidden="true" className="absolute inset-x-3 -bottom-1.5 h-4 rounded-b-2xl border border-brand-500/30 bg-[#0b1a22]/90" />
              {toast.rest.length > 1 && <span aria-hidden="true" className="absolute inset-x-6 -bottom-3 h-4 rounded-b-2xl border border-brand-500/20 bg-[#0b1a22]/80" />}
            </>
          )}
          <div className="relative rounded-2xl border border-brand-500/40 bg-[#0b1a22]/95 backdrop-blur-xl shadow-2xl text-earth-100 flex items-start gap-3 p-4">
          <Bell className="w-5 h-5 mt-0.5 shrink-0 text-brand-300" aria-hidden="true" />
          <button type="button" onClick={() => openItem(toast.n)} className="min-w-0 flex-1 text-left">
            <span className="block text-xs font-medium text-earth-400">{KIND_LABELS[toast.n.kind] || tr('Update')}</span>
            <span className="block text-sm font-semibold text-white">
              {toast.n.title}
              {toast.count > 1 && <span data-testid="buzz-toast-count" className="ml-2 align-middle rounded-full bg-brand-500/25 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-brand-200">×{toast.count}</span>}
            </span>
            {toast.n.body && <span className="block text-xs text-earth-300 line-clamp-2">{toast.n.body}</span>}
          </button>
          <button type="button" onClick={() => setToast(null)} className="p-1 -m-1 rounded text-earth-400 hover:text-white" aria-label={tr('Close')}>
            <X className="w-4 h-4" />
          </button>
          </div>
          {toast.rest.length > 0 && (fanned ? (
            <ul data-testid="buzz-toast-stack" className="relative mt-1.5 space-y-1.5">
              {toast.rest.slice(0, 4).map((g) => (
                <li key={g.item.id}>
                  <button type="button" onClick={() => openItem(g.item)} className="w-full text-left rounded-xl border border-brand-500/30 bg-[#0b1a22]/95 backdrop-blur-xl px-4 py-2.5 shadow-xl">
                    <span className="block text-[0.6875rem] font-medium text-earth-400">{KIND_LABELS[g.item.kind] || tr('Update')}</span>
                    <span className="block text-sm text-white truncate">{g.item.title}{g.count > 1 ? ` ×${g.count}` : ''}</span>
                  </button>
                </li>
              ))}
              {toast.rest.length > 4 && <li className="px-4 text-xs text-brand-300">{tr('and {n} more', { n: toast.rest.length - 4 })}</li>}
            </ul>
          ) : (
            <button type="button" onClick={() => { pauseToast(); setFanned(true) }} className="relative mt-3 ml-12 text-xs text-brand-300">
              {tr('and {n} more', { n: toast.rest.reduce((a, g) => a + g.count, 0) })}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  )
}
