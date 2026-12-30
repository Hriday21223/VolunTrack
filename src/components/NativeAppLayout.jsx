import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, RefreshCw } from 'lucide-react'
import NotificationBell from './NotificationBell.jsx'
import QuickSearch from './QuickSearch.jsx'
import ReviewPopup from './ReviewPopup.jsx'
import ReviewConsentPrompt from './ReviewConsentPrompt.jsx'
import OfflineBanner from '@/components/OfflineBanner.jsx'
import { SWIPE_BACK_EVENT, hapticTap, isTabRoot } from '@/lib/nativeUi.js'
import { tr } from '@/lib/i18n.js'
import { useSchoolLook, schoolAppName } from '@/lib/schoolLook.js'
import { runPullRefresh } from '@/lib/pullRefresh.js'
import SchoolLogo from '@/components/SchoolLogo.jsx'
import ReadAloudButton from '@/components/ReadAloudButton.jsx'

const PULL_TRIGGER = 72

// The app's page frame (#1549): an iOS-style large title that shrinks into a
// small title in the top bar as you scroll, a back arrow on inner pages (and a
// swipe from the left edge on iPhone), and pull down to refresh, which
// re-opens the page so its cards load their data again, and runs the page's
// own reload (usePullRefresh in src/lib/pullRefresh.js, #1822). The website uses AppLayout's
// own frame and never sees this.
// Phone apps don't put a sentence under the large title, so `subtitle` (the
// website's) isn't shown here (#1551).
export default function NativeAppLayout({ title, action, children }) {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [compact, setCompact] = useState(false)
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const showBack = !isTabRoot(pathname, search)
  // The student's school, from its Branding settings (#1635).
  const look = useSchoolLook()
  const pullRef = useRef(null)

  const goBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else if (search) navigate(pathname, { replace: true })
    else navigate('/', { replace: true })
  }
  const goBackRef = useRef(goBack)
  goBackRef.current = goBack

  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 44)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!showBack) return undefined
    const onSwipe = () => goBackRef.current()
    window.addEventListener(SWIPE_BACK_EVENT, onSwipe)
    return () => window.removeEventListener(SWIPE_BACK_EVENT, onSwipe)
  }, [showBack])

  // Pull to refresh: only when the page is at the very top and no sheet is open.
  useEffect(() => {
    let start = null
    let armed = false
    const onStart = (e) => {
      if (window.scrollY > 0 || e.touches.length !== 1 || document.querySelector('.fixed.inset-0[class*="bg-black/"]')) { start = null; return }
      start = e.touches[0].clientY
      armed = false
    }
    const onMove = (e) => {
      if (start === null) return
      const dy = e.touches[0].clientY - start
      if (dy <= 0 || window.scrollY > 0) { if (pullRef.current) setPull(0); pullRef.current = 0; return }
      const d = Math.min(120, dy * 0.5)
      pullRef.current = d
      setPull(d)
      if (d >= PULL_TRIGGER && !armed) { armed = true; hapticTap() }
      if (d < PULL_TRIGGER) armed = false
    }
    const onEnd = () => {
      if (start === null) return
      start = null
      const d = pullRef.current || 0
      pullRef.current = 0
      setPull(0)
      if (d >= PULL_TRIGGER) {
        setRefreshing(true)
        setRefreshKey((k) => k + 1)
        // The spinner stays until the page's own reload is done (at least
        // 700 ms, so it reads as "that worked"), then a light tap.
        const minWait = new Promise((resolve) => setTimeout(resolve, 700))
        Promise.all([runPullRefresh(), minWait]).finally(() => { setRefreshing(false); hapticTap() })
      }
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: true })
    document.addEventListener('touchend', onEnd)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
    }
  }, [])

  const spinnerShown = refreshing || pull > 4
  return (
    <div className="relative min-h-screen bg-[#071117] text-earth-100">
      <header className={`native-topbar sticky top-[calc(env(safe-area-inset-top)+var(--test-banner,0px))] z-20 ${compact ? 'is-compact' : ''}`}>
        <div className="relative flex h-12 items-center gap-1 px-2">
          {showBack ? (
            <button type="button" onClick={goBack} className="native-back flex items-center gap-0.5 rounded-full py-2 pl-1 pr-3 text-brand-400" aria-label={tr('Back')}>
              <ChevronLeft className="h-6 w-6" />
            </button>
          ) : look ? (
            <span className="flex min-w-0 max-w-[65%] items-center gap-2 pl-2" title={look.name}>
              <SchoolLogo
                src={look.logo}
                className="h-7 w-7 shrink-0 rounded-lg bg-white object-contain p-0.5"
                fallback={look.color ? <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: look.color }} aria-hidden="true" /> : null}
              />
              <span className={`truncate text-sm font-semibold text-earth-200 transition-opacity ${compact ? 'opacity-0' : ''}`}>{schoolAppName(look.name)}</span>
            </span>
          ) : <span className="w-2" />}
          <p className="native-small-title pointer-events-none absolute inset-x-24 text-center text-[1.0625rem] font-semibold truncate" aria-hidden="true">{title}</p>
          <div className="ml-auto flex items-center gap-1">
            <QuickSearch />
            <NotificationBell />
          </div>
        </div>
        {look?.color && <div className="h-0.5 w-full" style={{ backgroundColor: look.color }} aria-hidden="true" />}
      </header>
      {spinnerShown && (
        <div className="flex justify-center overflow-hidden" style={{ height: refreshing ? 44 : pull }} aria-live="polite">
          <RefreshCw
            className={`mt-3 h-5 w-5 text-brand-400 ${refreshing ? 'animate-spin' : ''}`}
            style={refreshing ? undefined : { transform: `rotate(${pull * 4}deg)`, opacity: Math.min(1, pull / PULL_TRIGGER) }}
            aria-label={refreshing ? tr('Refreshing…') : undefined}
          />
        </div>
      )}
      {/* The title keeps its full width; an action that doesn't fit beside it
          (a wide button, a dashboard's section tabs) moves to its own line. */}
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2 px-5 pb-3 pt-1">
        <div className="flex-[1_0_auto] max-w-full min-w-0">
          {title && <h1 className="native-large-title font-display text-[2.125rem] font-bold leading-tight tracking-tight truncate">{title}</h1>}
        </div>
        {action && <div className="native-title-action min-w-0 max-w-full">{action}</div>}
        <ReadAloudButton className="native-title-action" />
      </div>
      <main id="main" key={`${title}:${refreshKey}`} className="app-page-enter px-4 pt-1 pb-32 w-full">
        <OfflineBanner />
        {children}
      </main>
      <ReviewPopup />
      <ReviewConsentPrompt />
    </div>
  )
}
