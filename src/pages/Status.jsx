import { useState, useEffect } from 'react'
import { isNativeApp } from '@/lib/platform.js'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Activity, CheckCircle2, XCircle, Globe, Clock, Database, Cpu, Monitor, Eye, AlertTriangle, Bell, Server, List, Mail, Tag, Bug, Lightbulb } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { useAuth } from '@/hooks/useAuth.jsx'
import { getHealth, getIncidents, getKnownIssues, HEALTH_UNKNOWN, subscribeToStatus, confirmSubscription, unsubscribeFromStatus } from '@/lib/status.js'

// This page runs three polls per tick, two of which hit /api/status/* and
// share one server-side rate-limit budget. At 30s that was 4 API requests a
// minute — exactly the limiter's 60-per-15-minutes cap, so a single tab left
// open would rate-limit itself and then report the backend as down. See the
// matching headroom on the server limiter in server/routes/status.js.
const POLL_MS = 60000

// Each tab is a URL (/status/incidents), so a tab can be linked to, bookmarked
// and reloaded — "the incidents list" is the thing people actually want to send
// someone. Overview is the bare /status, which keeps every existing link, the
// prerendered dist/status.html and the sitemap entry working unchanged.
// Injected from package.json by vite.config.js, so it tracks the release tags
// rather than being a string somebody has to remember to edit. Undefined only
// if the page is somehow run outside a Vite build.
const APP_VERSION = import.meta.env.VITE_APP_VERSION

// Which version to show depends on the device (#1684): the website shows its
// Web version; the iPhone and Android apps show their App version with the
// store build number and the phone's system, read from the installed app.
function useVersionInfo() {
  const [info, setInfo] = useState(null)
  useEffect(() => {
    if (!isNativeApp) return undefined
    let alive = true
    ;(async () => {
      try {
        const { Capacitor } = await import('@capacitor/core')
        const { App } = await import('@capacitor/app')
        const got = await App.getInfo()
        if (alive) setInfo({ platform: Capacitor.getPlatform(), version: got.version, build: got.build })
      } catch { /* keep the web numbers */ }
    })()
    return () => { alive = false }
  }, [])
  if (!isNativeApp) return { label: 'Web version', value: APP_VERSION ? `v${APP_VERSION}` : '—', device: 'Website' }
  const platform = info?.platform
  const device = platform === 'ios' ? 'iPhone app (iOS)' : platform === 'android' ? 'Android app' : 'Phone app'
  const version = info?.version || APP_VERSION
  return { label: 'App version', value: version ? `v${version}${info?.build ? ` (build ${info.build})` : ''}` : '—', device }
}

const TABS = ['overview', 'incidents', 'system']
const DEFAULT_TAB = 'overview'

function tabPath(tab) {
  return tab === DEFAULT_TAB ? '/status' : `/status/${tab}`
}

function StatusBadge({ ok, label }) {
  return (
    <div className="flex items-center gap-2">
      {ok ? <CheckCircle2 className="w-5 h-5 text-green-600" /> : <XCircle className="w-5 h-5 text-red-600" />}
      <span className="text-sm">{label}</span>
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <p><span className="font-medium text-earth-700 dark:text-earth-200">{label}:</span> <span className="text-earth-600 dark:text-earth-300">{value || '—'}</span></p>
  )
}

const STORAGE_KEYS = [
  'voluntrack:user', 'voluntrack:users', 'voluntrack:logs', 'voluntrack:goals',
  'voluntrack:achievements', 'voluntrack:theme', 'voluntrack:reminders',
  'voluntrack:fired-reminders', 'voluntrack:reviews', 'voluntrack:contacts',
  'voluntrack:dashboard-tour', 'voluntrack:auth_token',
]

export default function Status() {
  // Signed-in users reach this page from their own nav, so "sign in" is the
  // wrong way back for them.
  const { user } = useAuth()
  const versionInfo = useVersionInfo()
  // The tab lives in the URL, not in state, so back/forward and a reload land
  // where you were. Case is normalised (/status/Overview works), and anything
  // unrecognised falls back to Overview rather than rendering a blank page.
  // Declared first because useSeo below reads statusTab.
  const { tab: tabParam } = useParams()
  const navigate = useNavigate()
  const requestedTab = (tabParam || DEFAULT_TAB).toLowerCase()
  const statusTab = TABS.includes(requestedTab) ? requestedTab : DEFAULT_TAB

  // Canonical follows the tab that's actually showing — otherwise all three
  // URLs would claim to be /status and the tabs would read as duplicates.
  useSeo({
    title: statusTab === DEFAULT_TAB ? 'System Status' : `System Status — ${statusTab[0].toUpperCase()}${statusTab.slice(1)}`,
    description: 'Live status and uptime for VolunTrack services.',
    path: tabPath(statusTab),
  })

  useEffect(() => { window.scrollTo(0, 0) }, [])

  const storageOk = (() => {
    try {
      localStorage.setItem('__test__', '1')
      localStorage.removeItem('__test__')
      return true
    } catch { return false }
  })()

  const [online, setOnline] = useState(navigator.onLine)
  const [swStatus, setSwStatus] = useState('checking')
  const [incidents, setIncidents] = useState([])
  // null = the list couldn't load (e.g. the database is down, #1061).
  const [incidentsLoaded, setIncidentsLoaded] = useState(true)
  // Approved bug reports and feature requests (#1065).
  const [knownIssues, setKnownIssues] = useState([])
  useEffect(() => {
    // Replace, not push: a typo'd URL shouldn't leave a history entry that
    // sends the visitor straight back to it when they press back. A correctly
    // spelled but differently cased tab is rewritten to the canonical path too.
    if (tabParam && tabParam !== statusTab) navigate(tabPath(statusTab), { replace: true })
  }, [tabParam, statusTab, navigate])

  const [searchParams, setSearchParams] = useSearchParams()
  const [subscribeEmail, setSubscribeEmail] = useState('')
  const [subscribing, setSubscribing] = useState(false)
  const [subscribeMessage, setSubscribeMessage] = useState('')
  const [linkMessage, setLinkMessage] = useState('')
  // { action: 'confirm' | 'unsubscribe', token } — an email link lands here,
  // but nothing is changed until the visitor presses the button below. Doing
  // the write on page load let mail-security scanners, which fetch every URL
  // in an email, confirm or unsubscribe people who never opened the message.
  const [pendingLink, setPendingLink] = useState(null)
  const [linkBusy, setLinkBusy] = useState(false)

  useEffect(() => {
    const confirmToken = searchParams.get('confirm')
    const unsubscribeToken = searchParams.get('unsubscribe')
    if (!confirmToken && !unsubscribeToken) return
    setPendingLink(confirmToken
      ? { action: 'confirm', token: confirmToken }
      : { action: 'unsubscribe', token: unsubscribeToken })
    setSearchParams({}, { replace: true })
    // Once, when the page opens from an email link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runPendingLink = async () => {
    if (!pendingLink || linkBusy) return
    setLinkBusy(true)
    try {
      if (pendingLink.action === 'confirm') {
        await confirmSubscription(pendingLink.token)
        setLinkMessage("You're subscribed to VolunTrack status updates.")
      } else {
        await unsubscribeFromStatus(pendingLink.token)
        setLinkMessage("You've been unsubscribed from status updates.")
      }
      setPendingLink(null)
    } catch {
      setLinkMessage('That link is invalid or has expired.')
      setPendingLink(null)
    } finally {
      setLinkBusy(false)
    }
  }

  const submitSubscribe = async (e) => {
    e.preventDefault()
    if (!subscribeEmail.trim()) return
    setSubscribing(true)
    setSubscribeMessage('')
    try {
      const result = await subscribeToStatus(subscribeEmail.trim())
      setSubscribeMessage(result.alreadySubscribed ? "You're already subscribed." : 'Check your email to confirm.')
      setSubscribeEmail('')
    } catch (err) {
      setSubscribeMessage(err.message || 'Failed to subscribe.')
    } finally {
      setSubscribing(false)
    }
  }

  useEffect(() => {
    const go = () => setOnline(true)
    const goA = () => setOnline(false)
    window.addEventListener('online', go)
    window.addEventListener('offline', goA)
    return () => { window.removeEventListener('online', go); window.removeEventListener('offline', goA) }
  }, [])

  // Real backend/DB health — replaces the old per-browser feature-detection
  // list. apiOk starts optimistic (true) so the banner doesn't flash red
  // before the first check completes.
  const [apiOk, setApiOk] = useState(true)
  const [health, setHealth] = useState(null)
  // Until the first full reading, say "Checking…" rather than showing an
  // all-clear banner over tiles that say "unknown" (#1770).
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    let retries = 0
    let retryTimer = 0
    const check = async () => {
      const result = await getHealth()
      // The backend answered, just not with health data (a rate-limited poll
      // or a server still waking up). It's reachable — keep the service
      // details we already have rather than flipping them to "unreachable",
      // and with none yet, ask again soon instead of waiting a whole poll.
      if (result === HEALTH_UNKNOWN) {
        setApiOk(true)
        setHealth((h) => {
          if (!h && retries < 3) { retries += 1; retryTimer = setTimeout(check, 5000) } else if (!h) setChecking(false)
          return h
        })
        return
      }
      setApiOk(result !== null)
      setHealth(result)
      setChecking(false)
    }
    check()
    const id = setInterval(check, POLL_MS)
    return () => { clearInterval(id); clearTimeout(retryTimer) }
  }, [])

  useEffect(() => {
    const loadIncidents = async () => {
      const result = await getIncidents()
      if (result) setIncidents(result)
      setIncidentsLoaded(Boolean(result))
      const known = await getKnownIssues()
      if (known) setKnownIssues(known)
    }
    loadIncidents()
    const id = setInterval(loadIncidents, POLL_MS)
    return () => clearInterval(id)
  }, [])

  const [appHealthy, setAppHealthy] = useState(true)

  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}`, { method: 'HEAD', signal: AbortSignal.timeout(5000) })
        setAppHealthy(res.ok)
      } catch { setAppHealthy(false) }
    }
    check()
    const id = setInterval(check, POLL_MS)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        setSwStatus(reg ? 'active' : 'none')
      }).catch(() => { setSwStatus('error') })
    } else {
      setSwStatus('unsupported')
    }
  }, [])

  const used = new TextEncoder().encode(JSON.stringify(localStorage)).length
  const pretty = used > 1024 * 1024
    ? `${(used / 1024 / 1024).toFixed(1)} MB`
    : used > 1024
      ? `${(used / 1024).toFixed(1)} KB`
      : `${used} B`

  const storageBreakdown = STORAGE_KEYS.map((key) => {
    const raw = localStorage.getItem(key)
    let data = null
    if (raw) {
      try {
        data = JSON.parse(raw)
      } catch {
        data = raw
      }
    }
    const count = Array.isArray(data) ? data.length : (data ? 1 : 0)
    const size = raw ? new TextEncoder().encode(raw).length : 0
    const label = key.replace('voluntrack:', '')
    return { key, label, count, size }
  })

  const totalCount = storageBreakdown.reduce((s, i) => s + i.count, 0)

  const sessionOk = (() => { try { sessionStorage.setItem('__test__', '1'); sessionStorage.removeItem('__test__'); return true } catch { return false } })()
  const cacheOk = 'caches' in window

  const dbConfigured = health ? health.checks.database.ok !== null : false
  const dbOk = health ? health.checks.database.ok : true
  const emailOk = health ? health.checks.email.ok : true
  // Older backends only sent `ok`, which then meant "configured".
  const emailConfigured = health ? (health.checks.email.configured ?? health.checks.email.ok) : true
  // No reading yet (first paint, or every poll so far came back without data).
  // These two tiles describe the server's internals, so with nothing to go on
  // the honest answer is "unknown" — the old fallbacks asserted "Database: not
  // configured" and "Email: connected", both of which can be flatly wrong.
  const unknownDetail = health ? null : checking ? 'checking…' : 'unknown'

  // Only real infra checks are "critical" — client capability checks below
  // are informational only, since this app is designed to work offline
  // (see CLAUDE.md: fully usable with no backend running).
  const services = [
    { name: 'Application', ok: appHealthy, critical: true, detail: appHealthy ? 'responding' : 'unreachable' },
    { name: 'Backend API', ok: apiOk, critical: true, detail: apiOk ? 'responding' : 'unreachable' },
    { name: 'Database', ok: dbOk !== false, critical: dbConfigured, detail: unknownDetail ?? (!dbConfigured ? 'not configured' : dbOk ? 'connected' : 'unreachable') },
    { name: 'Email delivery', ok: emailOk, critical: false, detail: unknownDetail ?? (!emailConfigured ? 'not configured' : emailOk ? 'connected' : 'unreachable') },
    { name: 'Local Storage', ok: storageOk, critical: true, detail: storageOk ? 'ready' : 'unavailable' },
    { name: 'Session Storage', ok: sessionOk, critical: false, detail: sessionOk ? 'ready' : 'unavailable' },
    // The phone apps carry the site's files inside them, so they need no
    // service worker or offline cache; their web view doesn't offer one.
    isNativeApp
      ? { name: 'Service Worker', ok: true, critical: false, detail: 'not needed in the app' }
      : { name: 'Service Worker', ok: swStatus === 'active' || swStatus === 'none', critical: false, detail: swStatus },
    isNativeApp && !cacheOk
      ? { name: 'Cache API', ok: true, critical: false, detail: 'not needed in the app' }
      : { name: 'Cache API', ok: cacheOk, critical: false, detail: cacheOk ? 'ready' : 'unavailable' },
    { name: 'Connection', ok: online, critical: false, detail: online ? 'online' : 'offline' },
  ]

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  const mem = navigator.deviceMemory
  const cores = navigator.hardwareConcurrency

  const userAgent = navigator.userAgent
  const platform = navigator.platform || '—'
  const language = navigator.language
  const languages = navigator.languages?.join(', ') || language
  const screenW = window.screen.width
  const screenH = window.screen.height
  const colorDepth = window.screen.colorDepth
  const pixelRatio = window.devicePixelRatio

  const criticalServices = services.filter((s) => s.critical)
  const allOk = criticalServices.every((s) => s.ok)
  // What's down right now, from the live checks (the incident list can be
  // empty or unreadable while something is down, #1061).
  const downNames = criticalServices.filter((s) => !s.ok).map((s) => s.name)
  const active = incidents.filter((i) => i.status !== 'resolved')
  const resolved = incidents.filter((i) => i.status === 'resolved')

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to={user ? '/' : '/login'} className="btn-ghost"><ArrowLeft className="w-4 h-4" /> {user ? 'Back to dashboard' : 'Back to sign in'}</Link>
      </PublicHeader>

      <main id="main" className="max-w-3xl mx-auto px-4 md:px-8 pb-20">
        {/* Three states: still checking, all clear, or something down. With no
            reading at all the banner never claims more than the tiles show. */}
        <div className={`text-center p-6 rounded-2xl mb-6 ${!allOk ? 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800' : checking ? 'bg-earth-50 dark:bg-white/5 border border-earth-200 dark:border-white/10' : 'bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800'}`}>
          <div className="text-4xl mb-2">{!allOk ? '⚠️' : checking ? '⏳' : '✅'}</div>
          <h1 className="text-2xl font-bold text-earth-800 dark:text-earth-100">
            {!allOk ? 'Issues Detected' : checking ? 'Checking VolunTrack…' : 'All Systems Operational'}
          </h1>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
            {!allOk ? [
              `Not working right now: ${downNames.join(', ')}.`,
              active.length ? `${active.length} open ${active.length === 1 ? 'incident' : 'incidents'}.` : '',
            ].filter(Boolean).join(' ')
              : checking ? 'This takes a few seconds while the server answers.'
                : health ? 'VolunTrack is running normally.' : 'VolunTrack is responding. The database and email checks couldn’t be read just now; this page tries again every minute.'}
          </p>
        </div>

        {pendingLink && (
          <div className="text-center text-sm p-4 rounded-lg mb-4 bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300">
            <p className="mb-3">
              {pendingLink.action === 'confirm'
                ? 'Confirm that you want emails when VolunTrack has an incident?'
                : 'Unsubscribe from VolunTrack status update emails?'}
            </p>
            <button type="button" onClick={runPendingLink} disabled={linkBusy} className="btn-primary btn-sm">
              {linkBusy
                ? 'Working…'
                : pendingLink.action === 'confirm' ? 'Confirm subscription' : 'Unsubscribe'}
            </button>
          </div>
        )}

        {linkMessage && (
          <div className="text-center text-sm p-3 rounded-lg mb-4 bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300">
            {linkMessage}
          </div>
        )}

        <Card className="mb-6">
          <form onSubmit={submitSubscribe} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex items-center gap-2 text-sm text-earth-600 dark:text-earth-300 shrink-0">
              <Mail className="w-4 h-4 text-brand-600" />
              Get emailed when there's an incident
            </div>
            <input
              type="email"
              required
              value={subscribeEmail}
              onChange={(e) => setSubscribeEmail(e.target.value)}
              placeholder="you@example.com"
              className="input flex-1"
            />
            <button type="submit" disabled={subscribing} className="btn-primary btn-sm shrink-0">
              {subscribing ? 'Subscribing…' : 'Subscribe'}
            </button>
          </form>
          {subscribeMessage && <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{subscribeMessage}</p>}
        </Card>

        <div className="flex gap-1 mb-6 bg-white/40 dark:bg-[#0f1813]/60 p-1 rounded-xl border border-earth-200 dark:border-earth-700">
          <Link to={tabPath('overview')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${statusTab === 'overview' ? 'bg-brand-500 text-white shadow-sm' : 'text-earth-500 dark:text-earth-400 hover:text-earth-700 dark:hover:text-earth-200'}`}>
            <Server className="w-4 h-4" /> Overview
          </Link>
          <Link to={tabPath('incidents')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all relative ${statusTab === 'incidents' ? 'bg-brand-500 text-white shadow-sm' : 'text-earth-500 dark:text-earth-400 hover:text-earth-700 dark:hover:text-earth-200'}`}>
            <AlertTriangle className="w-4 h-4" /> Incidents
            {active.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[0.5625rem] flex items-center justify-center font-bold">{active.length > 9 ? '9+' : active.length}</span>
            )}
          </Link>
          <Link to={tabPath('system')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${statusTab === 'system' ? 'bg-brand-500 text-white shadow-sm' : 'text-earth-500 dark:text-earth-400 hover:text-earth-700 dark:hover:text-earth-200'}`}>
            <List className="w-4 h-4" /> System
          </Link>
        </div>

        {statusTab === 'overview' && (
          <Card>
            <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-brand-600" /> Services
              <span className="ml-auto text-xs font-normal text-earth-400">{criticalServices.filter(s => s.ok).length}/{criticalServices.length} critical operational</span>
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {services.map((s) => (
                <StatusBadge key={s.name} ok={s.ok} label={`${s.name} — ${s.detail}`} />
              ))}
            </div>
          </Card>
        )}

        {statusTab === 'system' && (
          <div className="grid md:grid-cols-2 gap-4">
            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Tag className="w-5 h-5 text-brand-600" /> Application
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="Device" value={versionInfo.device} />
                <DetailRow label={versionInfo.label} value={versionInfo.value} />
                <DetailRow label="Mode" value={import.meta.env.PROD ? 'production' : 'development'} />
              </div>
            </Card>

            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Database className="w-5 h-5 text-brand-600" /> Data
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="Total records" value={totalCount.toLocaleString()} />
                <DetailRow label="Total size" value={pretty} />
                <div className="mt-3 space-y-1.5">
                  {storageBreakdown.map(({ label, count, size }) => (
                    <div key={label} className="flex items-center justify-between text-xs">
                      <span className="capitalize text-earth-500 dark:text-earth-400">{label}</span>
                      <span className="text-earth-700 dark:text-earth-200 font-medium">{count} item{count !== 1 ? 's' : ''} ({(size / 1024).toFixed(1)} KB)</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Globe className="w-5 h-5 text-brand-600" /> Network
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="API" value={import.meta.env.VITE_API_URL || '/api'} />
                <DetailRow label="Connection type" value={conn?.effectiveType || '—'} />
                <DetailRow label="Downlink" value={conn?.downlink ? `${conn.downlink} Mbps` : '—'} />
                <DetailRow label="RTT" value={conn?.rtt ? `${conn.rtt} ms` : '—'} />
              </div>
            </Card>

            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Monitor className="w-5 h-5 text-brand-600" /> Display
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="Resolution" value={`${screenW} × ${screenH}`} />
                <DetailRow label="Pixel ratio" value={pixelRatio} />
                <DetailRow label="Color depth" value={`${colorDepth}-bit`} />
                <DetailRow label="Language" value={language} />
                <DetailRow label="Languages" value={languages} />
              </div>
            </Card>

            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Cpu className="w-5 h-5 text-brand-600" /> Hardware
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="Platform" value={platform} />
                <DetailRow label="CPU cores" value={cores ? `${cores} logical` : '—'} />
                <DetailRow label="Device memory" value={mem ? `${mem} GB` : '—'} />
              </div>
            </Card>

            <Card>
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Clock className="w-5 h-5 text-brand-600" /> Time
              </h2>
              <div className="text-sm text-earth-600 dark:text-earth-300 space-y-1">
                <DetailRow label="Local time" value={new Date().toLocaleString()} />
                <DetailRow label="UTC time" value={new Date().toUTCString()} />
                <DetailRow label="Timezone" value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
                <DetailRow label="Offset" value={`UTC${new Date().getTimezoneOffset() <= 0 ? '+' : '-'}${Math.abs(new Date().getTimezoneOffset() / 60)}`} />
                <DetailRow label="Locale" value={navigator.language} />
              </div>
            </Card>

            <Card className="md:col-span-2">
              <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
                <Eye className="w-5 h-5 text-brand-600" /> User Agent
              </h2>
              <p className="text-xs text-earth-500 dark:text-earth-400 break-all select-all leading-relaxed">{userAgent}</p>
            </Card>
          </div>
        )}

        {statusTab === 'incidents' && (
          <Card>
            <h2 className="font-display font-semibold text-lg mb-4 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-brand-600" /> Incidents
              {incidents.length > 0 && (
                <span className="ml-auto text-xs font-normal text-earth-400">
                  <Bell className="w-3.5 h-3.5 inline mr-1" />
                  {active.length} active · {resolved.length} resolved
                </span>
              )}
            </h2>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              Besides the checks on the Overview tab, an automated test opens the live site every 6 hours, including signing in and loading the main pages. Anything that fails twice in a row is listed here automatically and marked resolved once it works again.
            </p>
            {!incidentsLoaded && incidents.length === 0 ? (
              <div role="status" className="text-sm text-amber-700 dark:text-amber-300">The incident history can't load right now, usually because the database is down. The live checks on the Overview tab still show what's working.</div>
            ) : incidents.length === 0 ? (
              <div className="text-sm text-earth-500 dark:text-earth-400">No incidents recorded.</div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {incidents.map((inc) => {
                  const isResolved = inc.status === 'resolved'
                  return (
                    <div key={inc.id} className={`flex items-start gap-2 text-sm rounded-lg p-3 border ${isResolved ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800'}`}>
                      {isResolved ? <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-earth-800 dark:text-earth-200">{inc.service}</p>
                          <span className={`text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded ${isResolved ? 'text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-900/30' : 'text-red-700 dark:text-red-300 bg-red-100 dark:bg-red-900/30'}`}>{inc.status}</span>
                        </div>
                        {inc.detail && <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">{inc.detail}</p>}
                        <p className="text-xs text-earth-400 dark:text-earth-500 mt-0.5">{new Date(inc.detectedAt).toLocaleString()}</p>
                        {inc.issueUrl && (
                          <a href={inc.issueUrl} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline mt-0.5 inline-block">
                            GitHub issue ↗
                          </a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )}

        {statusTab === 'incidents' && (
          <Card className="mt-6">
            <h2 className="font-display font-semibold text-lg mb-2 flex items-center gap-2">
              <Bug className="w-5 h-5 text-brand-600" /> Known bugs & requests
              {knownIssues.length > 0 && (
                <span className="ml-auto text-xs font-normal text-earth-400">
                  {knownIssues.filter((k) => k.status !== 'fixed').length} open · {knownIssues.filter((k) => k.status === 'fixed').length} fixed
                </span>
              )}
            </h2>
            <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
              Bugs and feature ideas people sent us through the <Link to="/contact" className="text-brand-600 hover:underline">Contact page</Link>, after we've checked them. Fixed ones stay here for 90 days.
            </p>
            {knownIssues.length === 0 ? (
              <div className="text-sm text-earth-500 dark:text-earth-400">Nothing known right now. Found something? <Link to="/contact" className="text-brand-600 hover:underline">Tell us</Link>.</div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {knownIssues.map((k) => {
                  const fixed = k.status === 'fixed'
                  const isBug = k.kind === 'bug'
                  return (
                    <div key={k.id} className={`flex items-start gap-2 text-sm rounded-lg p-3 border ${fixed ? 'bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800' : 'bg-earth-50 dark:bg-earth-900/20 border-earth-200 dark:border-earth-700'}`}>
                      {fixed ? <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 shrink-0" /> : isBug ? <Bug className="w-4 h-4 text-red-500 mt-0.5 shrink-0" /> : <Lightbulb className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-earth-800 dark:text-earth-200">{k.title}</p>
                          <span className="text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded text-earth-600 dark:text-earth-300 bg-earth-100 dark:bg-earth-800">{isBug ? 'Bug' : 'Feature request'}</span>
                          <span className={`text-[0.625rem] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded ${fixed ? 'text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-900/30' : 'text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/30'}`}>{fixed ? 'Fixed' : isBug ? 'Working on it' : 'Planned'}</span>
                        </div>
                        {k.summary && <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5 whitespace-pre-wrap">{k.summary}</p>}
                        <p className="text-xs text-earth-400 dark:text-earth-500 mt-0.5">
                          {fixed && k.fixedAt ? `Fixed ${new Date(k.fixedAt).toLocaleDateString()}` : k.approvedAt ? `Added ${new Date(k.approvedAt).toLocaleDateString()}` : ''}
                        </p>
                        {k.issueUrl && (
                          <a href={k.issueUrl} target="_blank" rel="noreferrer" className="text-xs text-brand-600 hover:underline mt-0.5 inline-block">GitHub issue ↗</a>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        )}
      </main>

      <Footer />
    </div>
  )
}
