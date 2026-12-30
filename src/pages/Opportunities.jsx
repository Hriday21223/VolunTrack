import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import TravelTimeLink from '@/components/TravelTimeLink.jsx'
import { Link, useSearchParams } from 'react-router-dom'
import { MapPin, Calendar as CalIcon, Users, Flag, X, Bell, BellRing, ChevronDown, Bookmark, BookmarkCheck, Search, Share2, List, Map as MapIcon, Loader2, IdCard, FileSignature, Video } from 'lucide-react'
import { addDays, format, nextSaturday, isSaturday, isSunday } from 'date-fns'
import { ACTIVITY_CATEGORIES, categoryColor } from '@/lib/categories.js'
import AddToCalendar from '@/components/AddToCalendar.jsx'
import ScanCheckinButton from '@/components/ScanCheckinButton.jsx'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import Toast from '@/components/Toast.jsx'
import { isNativeApp } from '@/lib/platform.js'
import { usesMiles, radiusOptions, formatDistance, radiusLabel } from '@/lib/distance.js'
import { fmtClock, fmtDate } from '@/utils/date.js'
import ReportTaskDialog from '@/components/ReportTaskDialog.jsx'
import CancelSignup from '@/components/CancelSignup.jsx'
import InviteFriends from '@/components/InviteFriends.jsx'
import VolunteerWithMe from '@/components/VolunteerWithMe.jsx'
import { clearVolunteerWith } from '@/lib/volunteerWith.js'
import GuestSignup from '@/components/GuestSignup.jsx'
import VolunteerBadge from '@/components/VolunteerBadge.jsx'
import WaiverDialog from '@/components/WaiverDialog.jsx'
import ShiftPicker from '@/components/ShiftPicker.jsx'
import ForYouTasks from '@/components/ForYouTasks.jsx'
import PartnersCard from '@/components/PartnersCard.jsx'
import TaskDetailBadges from '@/components/TaskDetailBadges.jsx'
import TaskCoverPhoto from '@/components/TaskCoverPhoto.jsx'
import TaskQuestions from '@/components/TaskQuestions.jsx'
import WeatherChip from '@/components/WeatherChip.jsx'
import { EventMapToggle, RescheduleBadge } from '@/components/EventExtras.jsx'
import { useTaskStatuses } from '@/lib/eventExtras.js'
import { taskMapsUrl } from '@/lib/taskDetails.js'
import { ParentOkChoice, ParentPinEntry } from '@/components/ParentOkDialogs.jsx'
import { tr } from '@/lib/i18n.js'
import { askParentComing } from '@/lib/parentComing.js'
import { useAuth } from '@/hooks/useAuth.jsx'
import { MAX_SEARCH_LENGTH, cleanSearch, taskMatchesSearch, taskShareUrl } from '@/lib/taskSearch.js'
import { organizerPath } from '@/lib/organizerProfile.js'

import FreeTimesFilter from '@/components/FreeTimesFilter.jsx'
import { useFreeTimes } from '@/hooks/useFreeTimes.js'
import { taskFitsFreeTimes } from '@/lib/freeTimes.js'
import { usePullRefresh } from '@/lib/pullRefresh.js'
import { VerifiedBadge } from '@/components/OrganizerHeader.jsx'
const apiUrl = import.meta.env.VITE_API_URL || '/api'

// The map (#496) pulls in Leaflet, so it loads only when someone opens it.
const OpportunitiesMap = lazy(() => import('@/components/OpportunitiesMap.jsx'))
const VIEW_KEY = 'voluntrack:opportunities-view'
function readView() {
  try { return localStorage.getItem(VIEW_KEY) === 'map' ? 'map' : 'list' } catch { return 'list' }
}

// Shared links point at the website. In the apps the page's own origin is
// capacitor://localhost (or https://localhost), so use the site's address.
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin

const MILES = usesMiles()
const RADII = radiusOptions(MILES)
const fmtDist = (km) => formatDistance(km, MILES)

// The "When" filter: each choice is a range of calendar days, inclusive, in
// the viewer's own time zone (task dates are plain days).
const WHEN_OPTIONS = [
  { value: '', label: tr('Any date') },
  { value: 'today', label: tr('Today') },
  { value: 'week', label: tr('Next 7 days') },
  { value: 'weekend', label: tr('This weekend') },
  { value: 'month', label: tr('Next 30 days') },
]
function whenRange(when) {
  const now = new Date()
  const day = (d) => format(d, 'yyyy-MM-dd')
  if (when === 'today') return [day(now), day(now)]
  if (when === 'week') return [day(now), day(addDays(now, 6))]
  if (when === 'month') return [day(now), day(addDays(now, 29))]
  if (when === 'weekend') {
    if (isSunday(now)) return [day(now), day(now)]
    const sat = isSaturday(now) ? now : nextSaturday(now)
    return [day(sat), day(addDays(sat, 1))]
  }
  return null
}

export default function Opportunities() {
  const [nearbyTasks, setNearbyTasks] = useState([])
  // Until the first answer, "no opportunities" would be a guess — and on a
  // server waking up it's a guess people believe.
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [userLoc, setUserLoc] = useState(null)
  const [nearbyRadius, setNearbyRadius] = useState(MILES ? 40 : 25)
  const [toast, setToast] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [reporting, setReporting] = useState(null)
  // Following an organizer (students only): an email when they post a new task.
  const { user } = useAuth()
  const canFollow = user?.role === 'student' && Boolean(localStorage.getItem('voluntrack:auth_token'))
  const [following, setFollowing] = useState(null)
  const [followOpen, setFollowOpen] = useState(false)
  const [followBusy, setFollowBusy] = useState(null)
  const loadFollowing = useCallback(async () => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/organizers/following`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) setFollowing((await res.json()).following || [])
    } catch { /* the list just stays hidden */ }
  }, [])
  useEffect(() => { if (canFollow) loadFollowing() }, [canFollow, loadFollowing])
  const setFollow = async (organizerId, follow) => {
    setFollowBusy(organizerId)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/organizers/${encodeURIComponent(organizerId)}/follow`, {
        method: follow ? 'POST' : 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      setNearbyTasks((list) => list.map((t) => (t.organizer_id === organizerId ? { ...t, i_follow_organizer: follow } : t)))
      loadFollowing()
      setToastMsg(follow ? tr("Following — we'll email you when they post a new task.") : tr('Unfollowed.'))
      setToast(true)
    } catch (e) { setToastMsg(e.message); setToast(true) } finally { setFollowBusy(null) }
  }
  // Saving a task for later (students only). The saved list is its own fetch,
  // not a filter on the loaded one: a saved task may be outside the radius.
  const [savedTasks, setSavedTasks] = useState(null)
  const [showSaved, setShowSaved] = useState(false)
  const [saveBusy, setSaveBusy] = useState(null)
  const loadSaved = useCallback(async () => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/saved`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) setSavedTasks((await res.json()).tasks || [])
    } catch { /* the toggle just stays hidden */ }
  }, [])
  useEffect(() => { if (canFollow) loadSaved() }, [canFollow, loadSaved])
  // Optimistic (#1821): the bookmark changes at once and goes back if the
  // server says no.
  const markSaved = (taskId, save) => setNearbyTasks((list) => list.map((t) => (t.id === taskId ? { ...t, i_saved: save } : t)))
  const setSaved = async (taskId, save) => {
    setSaveBusy(taskId)
    markSaved(taskId, save)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/save`, {
        method: save ? 'PUT' : 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      loadSaved()
      setToastMsg(save ? tr("Saved. Find it under Saved at the top — we'll remind you if it's coming up or filling up.") : tr('Removed from Saved.'))
      setToast(true)
    } catch (e) { markSaved(taskId, !save); setToastMsg(e.message); setToast(true) } finally { setSaveBusy(null) }
  }
  // A friend's invite link: /opportunities?task=<id>&from=<inviterId>. The
  // task is scrolled to and highlighted, and signing up from that card passes
  // invitedBy so the organizer sees who they came with (the server checks it).
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedTask = searchParams.get('task')
  // List or map, remembered on this device. A link to one task opens the list,
  // where that task is highlighted.
  const [view, setViewState] = useState(() => (linkedTask ? 'list' : readView()))
  const setView = (v) => {
    setViewState(v)
    try { localStorage.setItem(VIEW_KEY, v) } catch { /* storage blocked */ }
  }
  // From a map pin: back to the list, scrolled to that task and highlighted.
  const openTaskFromMap = (id) => {
    setView('list')
    scrolledTo.current = false
    setSearchParams((p) => { const n = new URLSearchParams(p); n.set('task', id); n.delete('from'); n.delete('with'); return n }, { replace: true })
  }
  const invitedFrom = searchParams.get('from')
  // A friend's "Volunteer with me" link (#1445): ?with=<their invite code>.
  const withCode = searchParams.get('with')
  // Search: what's typed shows at once; the list (and ?q= in the address, so
  // it survives a reload) follows 250 ms after the last keystroke.
  const [searchInput, setSearchInput] = useState(() => cleanSearch(searchParams.get('q')))
  const search = cleanSearch(searchParams.get('q'))
  // A link opened while already here (the bell, Back) can change ?q= itself;
  // the box follows it rather than writing the old text back.
  const wroteQ = useRef(search)
  useEffect(() => {
    if (search === wroteQ.current) return
    wroteQ.current = search
    setSearchInput(search)
  }, [search])
  useEffect(() => {
    const next = cleanSearch(searchInput)
    if (next === search) return
    const timer = setTimeout(() => {
      wroteQ.current = next
      setSearchParams((prev) => {
        const p = new URLSearchParams(prev)
        if (next) p.set('q', next)
        else p.delete('q')
        return p
      }, { replace: true })
    }, 250)
    return () => clearTimeout(timer)
  }, [searchInput, search, setSearchParams])
  const clearSearch = () => {
    setSearchInput('')
    wroteQ.current = ''
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev)
      p.delete('q')
      return p
    }, { replace: true })
  }
  // Share: the phone's share sheet where there is one, else copy the link.
  const shareTask = async (t) => {
    const url = taskShareUrl(t.id, SITE)
    if (navigator.share) {
      try {
        await navigator.share({ title: t.title, text: tr('Volunteer with me: {title}', { title: t.title }), url })
        return
      } catch (e) {
        if (e?.name === 'AbortError') return
        // Share sheet unavailable here after all: fall through to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setToastMsg(tr('Link copied'))
    } catch {
      setToastMsg(tr('Could not copy. Here is the link: {url}', { url }))
    }
    setToast(true)
  }
  const scrolledTo = useRef(false)
  const [badgeFor, setBadgeFor] = useState(null)
  const [waiverFor, setWaiverFor] = useState(null)
  // Under 13 (#849): how a parent says yes, then the PIN box if they chose one.
  const [parentChoice, setParentChoice] = useState(null)
  const [pinFor, setPinFor] = useState(null)
  const canInvite = user?.role === 'student' && Boolean(localStorage.getItem('voluntrack:auth_token'))
  // Optimistic updates (#861): change one task's fields on screen before the
  // server answers; the caller puts them back if the request fails, and the
  // reload after every call makes the server's answer win.
  const patchTask = (id, fields) => setNearbyTasks((list) => list.map((x) => (x.id === id ? { ...x, ...fields } : x)))
  const reload = () => { loadNearbyTasks(userLoc?.lat ?? null, userLoc?.lng ?? null, nearbyRadius); if (canFollow) loadSaved() }
  // A full task offers the waitlist instead: no slot is held, and the first
  // person waiting moves up (and is emailed) when someone cancels.
  // `extra` carries a group's guests (GuestSignup, #439).
  const signUp = async (t, full, extra = {}) => {
    // A waiver (#595) is agreed to first, in WaiverDialog, which calls back here.
    if (t.waiver_text && !extra.waiver) { setWaiverFor({ t, full, extra }); return }
    try {
      await doSignUp(t, full, extra)
    } catch (e) { setToastMsg(e.message); setToast(true) }
  }
  // Throws on failure, so WaiverDialog can show the error and stay open.
  const doSignUp = async (t, full, extra = {}) => {
    if (user?.under13 && !extra.parentOkMethod) { setParentChoice({ t, full, extra }); return }
    // Minimum age (#426): no birth date is kept, so the student confirms it.
    if (t.min_age != null && !window.confirm(tr("This task is for volunteers {n} or older. Are you {n} or older?", { n: t.min_age }))) return
    // A parent must come with K–5 volunteers (#649).
    const parentPart = askParentComing(t, user)
    if (parentPart === null) return
    const token = localStorage.getItem('voluntrack:auth_token')
    // Show the likely result now; the server's real status arrives with reload().
    const before = { my_signup_status: t.my_signup_status ?? null }
    patchTask(t.id, { my_signup_status: user?.under13 ? 'parent_pending' : full ? 'waitlisted' : 'pending' })
    let res, d
    try {
      res = await fetch(`${apiUrl}/school/public-tasks/${t.id}/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...(full ? { waitlist: true } : {}),
          ...(t.min_age != null ? { ageConfirmed: true } : {}),
          ...parentPart,
          ...(invitedFrom && t.id === linkedTask ? { invitedBy: invitedFrom } : {}),
          ...(withCode && t.id === linkedTask ? { withCode } : {}),
          ...extra,
        }),
      })
      d = await res.json().catch(() => ({}))
    } catch (e) { patchTask(t.id, before); throw e }
    if (!res.ok) { patchTask(t.id, before); throw new Error(d.error || 'Failed') }
    clearVolunteerWith(t.id)
    if (d.parentPin) { setPinFor(t.id); reload(); return }
    // Under 13: a parent says yes first (server/routes/school.js,
    // requestParentOk). parentAsked says who was asked.
    setToastMsg(d.parentPending
      ? (d.parentAsked === 'none'
        ? tr('Signed up. A parent needs to OK this first: ask them to make a VolunTrack parent account and link to you with the code from Settings → Family.')
        : tr("Signed up. We asked your parent to OK it — the organizer sees it once they do."))
      : d.waitlisted
        ? `You're #${d.position} on the waitlist. We'll email you if a spot opens up.`
        : tr('Signed up — awaiting Task Maker approval'))
    setToast(true)
    reload()
  }
  // A weekly series (#692): the other upcoming dates this volunteer could
  // still join. Each one goes through the normal sign-up, so approval,
  // waitlists, age, parent OK and waivers all apply per date.
  const seriesOpen = (t) => (t.series_id && !(t.shifts?.length)
    ? nearbyTasks.filter((x) => x.series_id === t.series_id && !x.my_signup_status && x.status !== 'cancelled' && String(x.date).slice(0, 10) >= format(new Date(), 'yyyy-MM-dd') && !x.my_too_young)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    : [])
  const [seriesBusy, setSeriesBusy] = useState(null)
  const signUpSeries = async (t, extra = {}) => {
    const dates = seriesOpen(t)
    if (dates.length === 0) return
    if (t.waiver_text && !extra.waiver) { setWaiverFor({ t, full: false, extra: { ...extra, series: true } }); return }
    if (t.min_age != null && !window.confirm(tr("This task is for volunteers {n} or older. Are you {n} or older?", { n: t.min_age }))) return
    const parentPart = askParentComing(t, user)
    if (parentPart === null) return
    setSeriesBusy(t.series_id)
    const token = localStorage.getItem('voluntrack:auth_token')
    let ok = 0
    let waitlisted = 0
    const failed = []
    for (const x of dates) {
      const full = x.slots_total && Number(x.slots_filled) >= Number(x.slots_total)
      try {
        const res = await fetch(`${apiUrl}/school/public-tasks/${x.id}/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ ...(full ? { waitlist: true } : {}), ...(x.min_age != null ? { ageConfirmed: true } : {}), ...parentPart, ...(extra.waiver ? { waiver: extra.waiver } : {}) }),
        })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(d.error || 'Failed')
        if (d.waitlisted) waitlisted += 1; else ok += 1
      } catch (e) { failed.push(`${fmtDate(String(x.date).slice(0, 10))}: ${e.message}`) }
    }
    setSeriesBusy(null)
    setToastMsg([
      tr('Signed up for {n} dates.', { n: ok }),
      waitlisted ? tr('On the waitlist for {n}.', { n: waitlisted }) : '',
      failed.length ? tr("Couldn't sign up for: {list}", { list: failed.join('; ') }) : '',
    ].filter(Boolean).join(' '))
    setToast(true)
    reload()
  }
  // Filters run on the list already loaded; distance is the server's radius.
  // Category, date, online and step-free live in the address too
  // (?category=Environmental&date=weekend&online=1&accessible=1), so a link
  // can open the list already filtered.
  const [category, setCategory] = useState(() => (ACTIVITY_CATEGORIES.includes(searchParams.get('category')) ? searchParams.get('category') : ''))
  const [when, setWhen] = useState(() => (WHEN_OPTIONS.some((o) => o.value === searchParams.get('date')) ? searchParams.get('date') : ''))
  const [onlineOnly, setOnlineOnly] = useState(() => searchParams.get('online') === '1')
  const [wheelchairOnly, setWheelchairOnly] = useState(() => searchParams.get('accessible') === '1')
  useEffect(() => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev)
      const put = (k, v) => { if (v) p.set(k, v); else p.delete(k) }
      put('category', category)
      put('date', when)
      put('online', onlineOnly ? '1' : '')
      put('accessible', wheelchairOnly ? '1' : '')
      return p.toString() === prev.toString() ? prev : p
    }, { replace: true })
  }, [category, when, onlineOnly, wheelchairOnly, setSearchParams])
  const [freeOnly, setFreeOnly] = useState(false)
  const { freeTimes, save: saveFreeTimes } = useFreeTimes()
  const range = whenRange(when)
  const baseTasks = showSaved ? (savedTasks || []) : nearbyTasks
  const shownTasks = baseTasks.filter((t) =>
    (!category || t.category === category)
    && (!onlineOnly || t.is_online)
    && (!wheelchairOnly || t.wheelchair_accessible === 'yes')
    && (!freeOnly || taskFitsFreeTimes(t, freeTimes))
    && (!range || (String(t.date).slice(0, 10) >= range[0] && String(t.date).slice(0, 10) <= range[1]))
    && taskMatchesSearch(t, search, t.category ? [tr(t.category)] : []))
  const filtering = Boolean(category || when || onlineOnly || wheelchairOnly || freeOnly)
  // Postponed / moved events (#1839).
  const taskStatuses = useTaskStatuses(shownTasks.map((t) => t.id))
  const clearFilters = () => { setCategory(''); setWhen(''); setOnlineOnly(false); setWheelchairOnly(false); setFreeOnly(false) }

  const loadNearbyTasks = useCallback(async (lat, lng, radius) => {
    try {
      let url = `${apiUrl}/school/public-tasks?maxDistance=${radius}`
      if (lat != null && lng != null) url += `&lat=${lat}&lng=${lng}`
      // Signed in, so the server knows whose list this is: your sign-up status,
      // the organizer's phone once you're approved, and organizers you blocked
      // left out. It used to load anonymously, so none of those worked here.
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined)
      if (!res.ok) throw new Error(tr('unavailable'))
      const d = await res.json()
      setNearbyTasks(d.tasks || [])
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    } finally { setLoaded(true) }
  }, [])

  useEffect(() => {
    // In the apps, location is asked for only from the Enable button below —
    // never as the page opens.
    if (navigator.geolocation && !isNativeApp) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
          setUserLoc(loc)
          loadNearbyTasks(loc.lat, loc.lng, nearbyRadius)
        },
        () => { loadNearbyTasks(null, null, nearbyRadius) },
        { enableHighAccuracy: true, timeout: 10000 },
      )
    } else {
      loadNearbyTasks(null, null, nearbyRadius)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A saved-task reminder links here; if that task is outside the radius,
  // it's only on the Saved list, so open that instead.
  useEffect(() => {
    if (!linkedTask || !loaded || !savedTasks || scrolledTo.current) return
    if (!nearbyTasks.some((t) => t.id === linkedTask) && savedTasks.some((t) => t.id === linkedTask)) setShowSaved(true)
  }, [linkedTask, loaded, savedTasks, nearbyTasks])

  useEffect(() => {
    if (!linkedTask || !loaded || scrolledTo.current) return
    const el = document.getElementById(`task-${linkedTask}`)
    if (!el) return
    scrolledTo.current = true
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [linkedTask, loaded, shownTasks.length, view])

  useEffect(() => {
    if (userLoc) loadNearbyTasks(userLoc.lat, userLoc.lng, nearbyRadius)
  }, [nearbyRadius, userLoc, loadNearbyTasks])
  // Pull to refresh in the apps (#1822): the list, saved tasks and follows.
  usePullRefresh(() => Promise.all([
    loadNearbyTasks(userLoc?.lat ?? null, userLoc?.lng ?? null, nearbyRadius),
    canFollow ? loadSaved() : null,
    canFollow ? loadFollowing() : null,
  ]))

  // The apps' tab bar calls this page Events; its title should match.
  return (
    <AppLayout title={isNativeApp ? tr('Events') : tr('Opportunities')} subtitle={tr('Volunteer tasks near you')}>
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-xl font-bold">{tr('Opportunities near you')}</h2>
            <p className="text-sm text-earth-400 mt-1">
              {userLoc
                ? tr('Showing tasks within {distance} of you, and online ones', { distance: radiusLabel(nearbyRadius, MILES) })
                : tr('Showing every task, online ones too. Turn on location to see what’s near you.')}
            </p>
            <p className="text-xs text-earth-500 mt-1">{tr('There’s no fixed area: events come from Task Makers, schools and organizations on VolunTrack wherever they run them, so what you see depends on who hosts near you.')}</p>
          </div>
          {userLoc && <div className="flex items-center gap-2">
            <label htmlFor="nearby-radius" className="text-xs text-earth-400">{tr('Radius:')}</label>
            <select
              id="nearby-radius"
              value={nearbyRadius}
              onChange={(e) => setNearbyRadius(Number(e.target.value))}
              className="input py-1 px-2 text-sm w-24"
            >
              {RADII.map((o) => <option key={o.km} value={o.km}>{o.label}</option>)}
            </select>
          </div>}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-earth-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && searchInput) clearSearch() }}
            maxLength={MAX_SEARCH_LENGTH}
            placeholder={tr('Search tasks, places or Task Makers')}
            aria-label={tr('Search tasks')}
            className="input w-full pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchInput && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label={tr('Clear search')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-earth-500 hover:text-earth-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-earth-200 dark:border-white/10 p-0.5" role="group" aria-label={tr('View')}>
            {[['list', List, tr('List')], ['map', MapIcon, tr('Map')]].map(([v, Icon, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={`btn-sm inline-flex items-center gap-1 ${view === v ? 'btn-primary' : 'btn-ghost'}`}
              >
                <Icon className="w-3.5 h-3.5" />{' '}{label}
              </button>
            ))}
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input py-1 px-2 text-sm w-auto" aria-label={tr('Category')}>
            <option value="">{tr('All categories')}</option>
            {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
          </select>
          <select value={when} onChange={(e) => setWhen(e.target.value)} className="input py-1 px-2 text-sm w-auto" aria-label={tr('When')}>
            {WHEN_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {[[onlineOnly, setOnlineOnly, tr('Online only')], [wheelchairOnly, setWheelchairOnly, tr('Wheelchair accessible')]].map(([on, set, label]) => (
            <button key={label} type="button" onClick={() => set((v) => !v)} aria-pressed={on} className={`btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`}>{label}</button>
          ))}
          <FreeTimesFilter on={freeOnly} onToggle={setFreeOnly} freeTimes={freeTimes} save={saveFreeTimes} />
          {canFollow && (savedTasks?.length > 0 || showSaved) && (
            <button
              type="button"
              onClick={() => setShowSaved((v) => !v)}
              aria-pressed={showSaved}
              className={`btn-sm inline-flex items-center gap-1 ${showSaved ? 'btn-primary' : 'btn-ghost'}`}
            >
              {showSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              {tr('Saved ({n})', { n: savedTasks?.length || 0 })}
            </button>
          )}
          {filtering && (
            <button type="button" onClick={clearFilters} className="btn-ghost btn-sm">
              <X className="w-3.5 h-3.5 mr-1" />{' '}{tr('Clear')}
            </button>
          )}
          {(filtering || search) && loaded && (
            <span className="text-xs text-earth-500" aria-live="polite">{shownTasks.length}{' '}{tr('of')}{' '}{baseTasks.length}{' '}{tr('tasks')}</span>
          )}
        </div>

        <ForYouTasks />

        {user?.schoolId && <PartnersCard />}

        {canFollow && following?.length > 0 && (
          <Card padded={false} className="p-3">
            <button
              type="button"
              onClick={() => setFollowOpen((o) => !o)}
              aria-expanded={followOpen}
              className="w-full flex items-center justify-between gap-2 text-sm font-medium"
            >
              <span className="flex items-center gap-2"><Bell className="w-4 h-4 text-brand-400" />{tr('Following ({n})', { n: following.length })}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${followOpen ? 'rotate-180' : ''}`} />
            </button>
            {followOpen && (
              <>
                <p className="text-xs text-earth-500 mt-2">{tr('We email you when these Task Makers post a new task.')}</p>
                <ul className="mt-2 space-y-2">
                  {following.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2">
                      <span className="text-sm truncate">{o.name}</span>
                      <button type="button" onClick={() => setFollow(o.id, false)} disabled={followBusy === o.id} className="btn-ghost btn-sm shrink-0">
                        {tr('Unfollow')}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        )}

        {!userLoc && (
          <Card className="border border-dashed border-brand-700/40 bg-brand-900/10">
            <div className="flex items-center gap-3">
              <MapPin className="w-5 h-5 text-brand-400 shrink-0" />
              <div className="flex-1">
                <p className="font-medium text-sm text-white">{tr('Location access needed')}</p>
                <p className="text-xs text-earth-400 mt-0.5">{tr('Allow location access to see volunteer opportunities near you.')}</p>
              </div>
              <button onClick={() => {
                navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
                    setUserLoc(loc)
                    loadNearbyTasks(loc.lat, loc.lng, nearbyRadius)
                  },
                  () => {},
                  { enableHighAccuracy: true, timeout: 10000 },
                )
              }} className="btn-primary text-xs">{tr('Enable')}</button>
            </div>
          </Card>
        )}

        {!loaded ? (
          <Card>
            <p className="text-center py-8 text-earth-400">{tr('Loading opportunities…')}</p>
          </Card>
        ) : loadFailed && nearbyTasks.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <p className="text-earth-400">{tr("Couldn't reach VolunTrack to load opportunities.")}</p>
              <button onClick={() => { setLoaded(false); loadNearbyTasks(userLoc?.lat ?? null, userLoc?.lng ?? null, nearbyRadius) }} className="btn-secondary mt-3">{tr('Try again')}</button>
            </div>
          </Card>
        ) : showSaved && baseTasks.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <Bookmark className="w-10 h-10 text-earth-600 mx-auto mb-3" />
              <p className="text-earth-400">{tr('No saved tasks.')}</p>
              <p className="text-xs text-earth-500 mt-1">{tr('Tap Save on a task to keep it here. Tasks drop off once they’re over or cancelled.')}</p>
              <button type="button" onClick={() => setShowSaved(false)} className="btn-secondary mt-3">{tr('Show all tasks')}</button>
            </div>
          </Card>
        ) : !showSaved && nearbyTasks.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <MapPin className="w-10 h-10 text-earth-600 mx-auto mb-3" />
              {userLoc ? (
                <>
                  <p className="text-earth-400">{tr('No volunteer opportunities within {distance}.', { distance: radiusLabel(nearbyRadius, MILES) })}</p>
                  <p className="text-xs text-earth-500 mt-1">{tr('Try increasing the radius or check back later.')}</p>
                </>
              ) : (
                <>
                  <p className="text-earth-400">{tr('No volunteer opportunities are posted right now.')}</p>
                  <p className="text-xs text-earth-500 mt-1">{tr('New events are added all the time, so check back soon.')}</p>
                </>
              )}
            </div>
          </Card>
        ) : shownTasks.length === 0 && search ? (
          <Card>
            <div className="text-center py-8">
              <Search className="w-10 h-10 text-earth-600 mx-auto mb-3" />
              <p className="text-earth-400 break-words">{tr('No tasks match “{q}”', { q: search })}</p>
              {filtering && <p className="text-xs text-earth-500 mt-1">{tr('The category and date filters apply too.')}</p>}
              <div className="flex flex-wrap justify-center gap-2 mt-3">
                <button type="button" onClick={clearSearch} className="btn-secondary">{tr('Clear search')}</button>
                {filtering && <button type="button" onClick={clearFilters} className="btn-ghost">{tr('Clear filters')}</button>}
              </div>
            </div>
          </Card>
        ) : shownTasks.length === 0 ? (
          <Card>
            <div className="text-center py-8">
              <p className="text-earth-400">{tr('No tasks match these filters.')}</p>
              <button type="button" onClick={clearFilters} className="btn-secondary mt-3">{tr('Clear filters')}</button>
            </div>
          </Card>
        ) : view === 'map' ? (
          <Suspense fallback={<Card><p className="text-center py-8 text-earth-400 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{' '}{tr('Loading map…')}</p></Card>}>
            <OpportunitiesMap
              tasks={shownTasks}
              userLoc={userLoc}
              onOpenTask={openTaskFromMap}
              onShowOnline={(onlyOnline) => { setView('list'); if (onlyOnline) setOnlineOnly(true) }}
            />
          </Suspense>
        ) : shownTasks.map((t) => {
          const filled = Number(t.slots_filled)
          const total = Number(t.slots_total)
          const full = filled >= total
          const approved = t.my_signup_status === 'approved'
          // Shifts (#589): signing up happens on a shift, in ShiftPicker.
          const hasShifts = Array.isArray(t.shifts) && t.shifts.length > 0
          return (
            <Card key={t.id} id={`task-${t.id}`} padded={false} className={`p-4 ${t.id === linkedTask ? 'ring-2 ring-brand-400' : ''}`}>
              <TaskCoverPhoto photoId={t.cover_photo_id} title={t.title} className="-mx-4 -mt-4 mb-3 rounded-t-2xl" />
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium">{t.title}</p>
                    {t.school_service_day && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 font-medium shrink-0">
                        {tr('School service day')}
                      </span>
                    )}
                    {t.for_my_schools && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-500 dark:text-sky-300 font-medium shrink-0">
                        {tr('For your school')}
                      </span>
                    )}
                    {t.by_partner && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-500 dark:text-violet-300 font-medium shrink-0">
                        {tr('District partner')}
                      </span>
                    )}
                    {t.distance != null && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-brand-500/10 text-brand-400 font-medium shrink-0">
                        {fmtDist(t.distance)}{' '}{tr('away')}
                      </span>
                    )}
                  </div>
                  {t.id === linkedTask && (invitedFrom || withCode) && !t.my_signup_status && (
                    <p className="text-xs text-brand-400 mt-1">{tr('A friend invited you to this one.')}</p>
                  )}
                  {t.category && <span className={`chip mt-1 ${categoryColor(t.category)}`}>{tr(t.category)}</span>}
                  <p className="text-sm text-earth-400 mt-1">{t.description}</p>
                  <TaskDetailBadges task={t} className="mt-2" />
                  {t.waiver_text && (
                    <details className="mt-2 text-xs" onClick={(e) => e.stopPropagation()}>
                      <summary className="cursor-pointer text-earth-500 dark:text-earth-400 inline-flex items-center gap-1">
                        <FileSignature className="w-3.5 h-3.5" />{' '}{t.my_waiver_at ? tr('You agreed to the waiver') : tr('Waiver to agree to when you sign up')}
                      </summary>
                      <p className="mt-1 whitespace-pre-line rounded-lg border border-earth-200 dark:border-white/10 p-2 max-h-48 overflow-auto">{t.waiver_text}</p>
                    </details>
                  )}
                  <RescheduleBadge status={taskStatuses[t.id]} className="mt-2" />
                  <WeatherChip task={t} className="mt-2" />
                  <EventMapToggle task={t} className="mt-2" />
                  <div className="flex flex-wrap gap-3 mt-2 text-xs text-earth-500">
                    {t.is_online ? (t.location && t.location !== 'Online' && <span>{t.location}</span>) : (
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
                    <span className="flex items-center gap-1"><CalIcon className="w-3 h-3" /> {fmtDate(t.date)}{t.time ? ` · ${fmtClock(t.time)}` : ''}</span>
                    <span className="flex items-center gap-1" title={tr('Spots are places for volunteers. When every spot is taken, you can join the waitlist.')}><Users className="w-3 h-3" /> {full ? tr('All {total} spots taken', { total }) : tr('{filled} of {total} spots taken', { filled, total })}</span>
                  </div>
                  <TravelTimeLink task={t} />
                  {t.micro_minutes > 0 && <p className="text-xs text-brand-500 mt-1">{tr('Short online task · about {n} minutes', { n: t.micro_minutes })}</p>}
                  <p className="text-xs text-earth-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>{tr('Posted by')}{' '}{t.organizer_id ? <Link to={organizerPath(t.organizer_id)} onClick={(e) => e.stopPropagation()} className="hover:text-brand-400 hover:underline">{t.creator_name}</Link> : t.creator_name}</span>
                    {t.organizer_verified && <VerifiedBadge kind="partner" />}
                    {t.organizer_rating_count > 0 && (
                      <span
                        className="inline-flex items-center gap-0.5 text-amber-400"
                        title={tr('Average of {n} ratings from volunteers across this Task Maker\'s tasks', { n: t.organizer_rating_count })}
                      >
                        ★ {Number(t.organizer_rating_avg).toFixed(1)} <span className="text-earth-500">({t.organizer_rating_count})</span>
                      </span>
                    )}
                    {canFollow && t.organizer_id && t.organizer_id !== user?.id && (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setFollow(t.organizer_id, !t.i_follow_organizer) }}
                        disabled={followBusy === t.organizer_id}
                        aria-pressed={Boolean(t.i_follow_organizer)}
                        className={`inline-flex items-center gap-1 ${t.i_follow_organizer ? 'text-brand-400' : 'text-earth-500 hover:text-brand-400'}`}
                      >
                        {t.i_follow_organizer ? <BellRing className="w-3 h-3" /> : <Bell className="w-3 h-3" />}{' '}{t.i_follow_organizer ? tr('Following') : tr('Follow')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); shareTask(t) }}
                      className="inline-flex items-center gap-1 text-earth-500 hover:text-brand-400"
                    >
                      <Share2 className="w-3 h-3" />{' '}{tr('Share')}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setReporting(t) }}
                      className="inline-flex items-center gap-1 text-earth-500 hover:text-red-400"
                    >
                      <Flag className="w-3 h-3" />{' '}{tr('Report')}
                    </button>
                  </p>
                  {approved && t.is_online && t.has_meeting_link && (
                    <Link to={`/online/${encodeURIComponent(t.id)}`} className="btn-primary btn-sm inline-flex items-center gap-1 mt-2">
                      <Video className="w-4 h-4" aria-hidden="true" /> {tr('Open my join page')}
                    </Link>
                  )}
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
                  {t.my_signup_status === 'parent_pending' && (
                    <p className="text-xs text-amber-400 mt-1">{tr("Waiting for a parent's OK. The organizer sees your sign-up once a parent approves it.")}</p>
                  )}
                  {t.my_signup_status === 'parent_declined' && (
                    <p className="text-xs text-red-400 mt-1">{tr('Your parent said no to this one. Talk with them, then you can ask again.')}</p>
                  )}
                  <ShiftPicker task={t} onSignUp={signUp} onDone={(msg) => { setToastMsg(msg); setToast(true); reload() }} onError={(msg) => { setToastMsg(msg); setToast(true) }} className="mt-3" />
                  <GuestSignup task={t} user={user} onSignUp={signUp} onDone={(msg) => { setToastMsg(msg); setToast(true); reload() }} onError={(msg) => { setToastMsg(msg); setToast(true) }} />
                  {(approved || t.my_signup_status === 'pending') && <AddToCalendar task={t} className="mt-2" />}
                  {canInvite && !user?.under13 && (approved || t.my_signup_status === 'pending') && <VolunteerWithMe task={t} className="mt-2" />}
                  {canInvite && (approved || t.my_signup_status === 'pending') && <InviteFriends task={t} className="mt-2" />}
                  {approved && String(t.date).slice(0, 10) === format(new Date(), 'yyyy-MM-dd') && (
                    <div className="mt-2"><ScanCheckinButton className="btn-secondary text-sm" /></div>
                  )}
                  {approved && (
                    <button type="button" className="btn-secondary btn-sm mt-2" onClick={(e) => { e.stopPropagation(); setBadgeFor(t.id) }}>
                      <IdCard className="w-4 h-4" />{' '}{tr('Show my volunteer badge')}
                    </button>
                  )}
                  <TaskQuestions task={t} className="mt-2" />
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1.5">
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
                  ) : t.my_signup_status === 'parent_declined' ? (
                    hasShifts ? null : <button onClick={() => signUp(t, full)} className="btn-secondary text-sm">{tr('Ask again')}</button>
                  ) : t.my_too_young ? (
                    <>
                      <button disabled className="btn-secondary text-sm opacity-50 cursor-not-allowed">{tr('Sign up')}</button>
                      <span className="text-xs text-earth-500 text-right max-w-[10rem]">{tr('This task is for volunteers {n} or older.', { n: t.min_age })}</span>
                    </>
                  ) : hasShifts ? (
                    <span className="text-xs text-earth-500 text-right max-w-[8rem]">{tr('{n} shifts', { n: t.shifts.length })}</span>
                  ) : (
                    <button onClick={() => signUp(t, full)} className={full ? 'btn-secondary text-sm' : 'btn-primary text-sm'}>
                      {full ? tr('Join waitlist') : tr('Sign up')}
                    </button>
                  )}
                  {seriesOpen(t).length > 1 && seriesOpen(t)[0].id === t.id && (
                    <button type="button" onClick={() => signUpSeries(t)} disabled={seriesBusy === t.series_id} className="btn-ghost btn-sm text-xs">
                      {seriesBusy === t.series_id ? tr('Signing up…') : tr('Sign up for all {n} dates', { n: seriesOpen(t).length })}
                    </button>
                  )}
                  {/* Said at every sign-up (#1629): location is optional and only while checked in. */}
                  {!t.my_signup_status && !t.is_online && !t.my_too_young && (
                    <span className="text-[0.6875rem] text-earth-500 text-right max-w-[11rem]">{tr('If you choose, the Task Maker can see where you are only while you’re checked in.')}</span>
                  )}
                  {full && !t.my_signup_status && (
                    <>
                      <span className="text-xs text-earth-500">{tr('Full')}{Number(t.waitlist_count) > 0 ? ` · ${tr('{n} waiting', { n: t.waitlist_count })}` : ''}</span>
                      {!hasShifts && <span className="text-[0.6875rem] text-earth-500 text-right max-w-[11rem]">{tr('Join the waitlist and we’ll email you if a spot opens.')}</span>}
                    </>
                  )}
                  {['pending', 'approved', 'waitlisted', 'parent_pending'].includes(t.my_signup_status) && (
                    <CancelSignup
                      task={t}
                      onOptimistic={() => { const prev = t.my_signup_status; patchTask(t.id, { my_signup_status: null }); return () => patchTask(t.id, { my_signup_status: prev }) }}
                      onDone={(msg) => { setToastMsg(msg); setToast(true); reload() }}
                      onError={(msg) => { setToastMsg(msg); setToast(true) }}
                    />
                  )}
                  {canFollow && t.organizer_id !== user?.id && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setSaved(t.id, !t.i_saved) }}
                      disabled={saveBusy === t.id}
                      aria-pressed={Boolean(t.i_saved)}
                      title={t.i_saved ? tr('Remove from Saved') : tr('Save for later')}
                      className={`inline-flex items-center gap-1 text-xs ${t.i_saved ? 'text-brand-400' : 'text-earth-500 hover:text-brand-400'}`}
                    >
                      {t.i_saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}{' '}{t.i_saved ? tr('Saved') : tr('Save')}
                    </button>
                  )}
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      <Toast open={toast} onClose={() => setToast(false)}>{toastMsg}</Toast>
      {badgeFor && <VolunteerBadge taskId={badgeFor} onClose={() => setBadgeFor(null)} />}
      {parentChoice && (
        <ParentOkChoice
          onClose={() => setParentChoice(null)}
          onPick={async (method) => {
            const { t, full, extra } = parentChoice
            setParentChoice(null)
            try { await doSignUp(t, full, { ...extra, parentOkMethod: method }) } catch (e) { setToastMsg(e.message); setToast(true) }
          }}
        />
      )}
      {pinFor && (
        <ParentPinEntry
          taskId={pinFor}
          onClose={() => { setPinFor(null); setToastMsg(tr("Signed up. Type your parent's PIN any time from Attendance.")); setToast(true) }}
          onDone={() => { setPinFor(null); setToastMsg(tr('Your parent said yes. Now the Task Maker will confirm your sign-up.')); setToast(true); reload() }}
        />
      )}
      {waiverFor && (
        <WaiverDialog
          task={waiverFor.t}
          user={user}
          onClose={() => setWaiverFor(null)}
          onAgree={async (waiver) => {
            if (waiverFor.extra?.series) { setWaiverFor(null); await signUpSeries(waiverFor.t, { waiver }); return }
            await doSignUp(waiverFor.t, waiverFor.full, { ...waiverFor.extra, waiver })
            setWaiverFor(null)
          }}
        />
      )}
      {reporting && (
        <ReportTaskDialog
          task={reporting}
          onClose={() => setReporting(null)}
          onDone={({ blocked }) => {
            setReporting(null)
            setToastMsg(blocked ? tr("Thanks — reported, and you won't see this organizer's tasks.") : tr('Thanks — we review reports within 24 hours.'))
            setToast(true)
            // A blocked organizer's tasks drop out of the list.
            if (blocked) loadNearbyTasks(userLoc?.lat ?? null, userLoc?.lng ?? null, nearbyRadius)
          }}
        />
      )}
    </AppLayout>
  )
}
