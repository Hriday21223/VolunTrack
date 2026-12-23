import { useState, useEffect, useCallback } from 'react'
import { MapPin, Calendar as CalIcon, CheckCircle, XCircle, MinusCircle, Clock3, ClipboardList, Heart, IdCard, LogOut, Video } from 'lucide-react'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import { format } from 'date-fns'
import { Link } from 'react-router-dom'
import { fmtClock, fmtDate } from '@/utils/date.js'
import CancelSignup from '@/components/CancelSignup.jsx'
import EventChatButton from '@/components/EventChatButton.jsx'
import ShareLocationCard from '@/components/ShareLocationCard.jsx'
import InviteFriends from '@/components/InviteFriends.jsx'
import VolunteerWithMe from '@/components/VolunteerWithMe.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import Toast from '@/components/Toast.jsx'
import AddToCalendar from '@/components/AddToCalendar.jsx'
import ScanCheckinButton from '@/components/ScanCheckinButton.jsx'
import RateTask from '@/components/RateTask.jsx'
import DayOfPanel from '@/components/DayOfPanel.jsx'
import WeatherChip from '@/components/WeatherChip.jsx'
import VolunteerBadge from '@/components/VolunteerBadge.jsx'
import { tr } from '@/lib/i18n.js'
import { ParentPinEntry } from '@/components/ParentOkDialogs.jsx'
import { shiftText } from '@/lib/taskShifts.js'
import { useQueryParam, scrollToWhenReady } from '@/lib/useQueryParam.js'
import { endShiftTimer, startShiftTimer } from '@/lib/shiftTimer.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Task dates are calendar days (YYYY-MM-DD); compare them as days in the
// viewer's own timezone, never as UTC instants.
const todayDay = () => format(new Date(), 'yyyy-MM-dd')
const dayOf = (date) => String(date || '').slice(0, 10)

const SIGNUP_LABELS = {
  approved: { label: tr('Approved'), className: 'bg-emerald-500/10 text-emerald-400' },
  pending: { label: tr('Pending approval'), className: 'bg-amber-500/10 text-amber-400' },
  rejected: { label: tr('Rejected'), className: 'bg-red-500/10 text-red-400' },
  waitlisted: { label: tr('Waitlist'), className: 'bg-sky-500/10 text-sky-300' },
  parent_pending: { label: tr("Waiting for a parent's OK"), className: 'bg-amber-500/10 text-amber-400' },
  parent_declined: { label: tr('Parent said no'), className: 'bg-red-500/10 text-red-400' },
}
const CANCELLED_LABEL = { label: tr('Cancelled'), className: 'bg-earth-500/10 text-earth-400' }

const ATTENDANCE_META = {
  present: { label: tr('Present'), icon: CheckCircle, className: 'text-emerald-400' },
  absent: { label: tr('Absent'), icon: XCircle, className: 'text-red-400' },
  excused: { label: tr('Excused'), icon: MinusCircle, className: 'text-amber-400' },
}

// Check in on the phone with the code the organizer made (#1597), for an
// approved volunteer whose camera can't scan the QR code. Today's code shows
// here by itself while the organizer has one on (#1607); after it, a 4-digit
// code appears under their name on the organizer's kiosk or Check-in QR
// screen, which they type to prove they're there.
function PhoneCheckin({ s, onChanged }) {
  const [pin, setPin] = useState('')
  const [shown, setShown] = useState(null) // { pin, until } from the organizer
  const [step, setStep] = useState('pin') // pin | screen
  const [screen, setScreen] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const auth = { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` }

  useEffect(() => {
    let live = true
    const load = () => {
      if (document.hidden) return
      fetch(`${apiUrl}/school/public-tasks/${s.id}/checkin-pin/mine`, { headers: auth })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!live || !d) return
          setShown(d.pin ? d : null)
          if (d.pin) setPin((p) => (p ? p : d.pin))
        })
        .catch(() => {})
    }
    load()
    const id = setInterval(load, 20000)
    return () => { live = false; clearInterval(id) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the token doesn't change here
  }, [s.id])

  const send = async (screenCode) => {
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${s.id}/checkin-pin/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify(screenCode ? { pin, screenCode } : { pin }),
      })
      const body = await res.json().catch(() => ({}))
      if (body.screenCodeExpired) { setStep('pin'); setScreen('') }
      if (!res.ok) throw new Error(body.error || tr('Could not check you in.'))
      if (body.screenCodeRequired) { setStep('screen'); setScreen(''); return }
      setPin('')
      startShiftTimer({ taskId: s.id, title: body.title || s.title, checkedInAt: body.checkedInAt })
      onChanged?.(tr('You’re checked in. Have a great time!'))
    } catch (err) {
      setMsg(err.message)
    } finally {
      setBusy(false)
    }
  }
  const submit = (e) => { e.preventDefault(); send(step === 'screen' ? screen : '') }

  return (
    <form onSubmit={submit} className="mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
      <p className="text-sm font-medium flex items-center gap-1"><CheckCircle className="w-4 h-4" aria-hidden="true" />{' '}{tr('Here? Check in with a code')}</p>
      {step === 'pin' ? (
        <>
          {shown ? (
            <p className="text-xs text-earth-400 mt-0.5">{tr('Today’s check-in code from the Task Maker is filled in. Tap Check in when you’re there.')}</p>
          ) : (
            <p className="text-xs text-earth-400 mt-0.5">{tr('Can’t scan the QR code? Type the check-in code the Task Maker gives you.')}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <input
              inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}"
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              aria-label={tr('Check-in code')} placeholder="••••••"
              className="input w-32 text-center tracking-[0.3em] text-lg"
            />
            <button type="submit" className="btn-primary btn-sm" disabled={busy || pin.length !== 6}>{busy ? tr('Checking in…') : tr('Check in')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-earth-400 mt-0.5">{tr('Now look at the Task Maker’s screen: type the 4-digit code under your name. It changes in 2 minutes.')}</p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <input
              inputMode="numeric" autoComplete="one-time-code" maxLength={4} pattern="\d{4}" autoFocus
              value={screen} onChange={(e) => setScreen(e.target.value.replace(/\D/g, '').slice(0, 4))}
              aria-label={tr('Code under your name')} placeholder="••••"
              className="input w-28 text-center tracking-[0.3em] text-lg"
            />
            <button type="submit" className="btn-primary btn-sm" disabled={busy || screen.length !== 4}>{busy ? tr('Checking in…') : tr('Check in')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setStep('pin'); setMsg('') }} disabled={busy}>{tr('Back')}</button>
          </div>
        </>
      )}
      {msg && <p role="alert" className="text-sm mt-2 text-red-400">{msg}</p>}
    </form>
  )
}

// Check out on the phone with the PIN the organizer made (#681), for a
// volunteer who checked in today and hasn't checked out yet.
function PhoneCheckout({ s, onChanged }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { text, ok }
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${s.id}/checkout-pin/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ pin }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || tr('Could not check you out.'))
      const text = body.leftEarly
        ? tr('You stayed {stayed} of the {minimum} minutes this event asks for, so the Task Maker will review your hours.', { stayed: body.leftEarly.stayed, minimum: body.leftEarly.minimum })
        : tr(body.hours === 1 ? '1 hour sent to the organizer to sign.' : '{n} hours sent to the organizer to sign.', { n: body.hours })
      setPin('')
      endShiftTimer({ title: s.title, hours: body.hours, leftEarly: body.leftEarly })
      onChanged?.(`${tr('Checked out.')} ${text}`)
    } catch (err) {
      setMsg({ text: err.message, ok: false })
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="mt-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
      <p className="text-sm font-medium flex items-center gap-1"><LogOut className="w-4 h-4" aria-hidden="true" />{' '}{tr('Leaving? Check out')}</p>
      <p className="text-xs text-earth-400 mt-0.5">{tr('Checked in at {time}. Type the check-out code the Task Maker gives you.', { time: format(new Date(s.checked_in_at), 'h:mm a') })}</p>
      <div className="flex flex-wrap items-center gap-2 mt-2">
        <input
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}"
          value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
          aria-label={tr('Check-out code')} placeholder="••••••"
          className="input w-32 text-center tracking-[0.3em] text-lg"
        />
        <button type="submit" className="btn-primary btn-sm" disabled={busy || pin.length !== 6}>{busy ? tr('Checking out…') : tr('Check out')}</button>
      </div>
      {msg && <p role="alert" className={`text-sm mt-2 ${msg.ok ? 'text-emerald-300' : 'text-red-400'}`}>{msg.text}</p>}
    </form>
  )
}

function SignupRow({ s, onChanged, canRate }) {
  const cancelled = s.task_status === 'cancelled'
  const signup = cancelled ? CANCELLED_LABEL : (SIGNUP_LABELS[s.signup_status] || SIGNUP_LABELS.pending)
  // Shifts (#589): the volunteer's own time slot, not the whole event's.
  const myShift = Array.isArray(s.shifts) ? s.shifts.find((sh) => sh.id === s.shift_id) : null
  const attendance = !cancelled && s.attendance_status ? ATTENDANCE_META[s.attendance_status] : null
  const isPast = dayOf(s.date) < todayDay()
  // /attendance?task=<id> highlights this sign-up; &badge=<id> opens its badge (#1298).
  const [linkedTask] = useQueryParam('task')
  const [badgeFor, setBadgeFor] = useQueryParam('badge')
  const showBadge = badgeFor === s.id
  const setShowBadge = (on) => setBadgeFor(on ? s.id : '')
  const [pinOpen, setPinOpen] = useState(false)
  const { user } = useAuth()
  const canInvite = user?.role === 'student' && Boolean(localStorage.getItem('voluntrack:auth_token'))
  // Cancelling hides the row at once (#861); it comes back if the server says no.
  const [gone, setGone] = useState(false)
  if (gone) return null

  return (
    <Card padded={false} id={`signup-${s.id}`} className={`p-4 ${linkedTask === s.id ? 'ring-2 ring-brand-500' : ''}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{s.title}</p>
          {s.creator_name && <p className="text-xs text-earth-500 mt-0.5">{tr('Posted by')}{' '}{s.creator_name}</p>}
          <div className="flex flex-wrap gap-3 mt-2 text-xs text-earth-500">
            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" /> {s.location}</span>
            <span className="flex items-center gap-1"><CalIcon className="w-3 h-3" /> {fmtDate(dayOf(s.date))}{myShift ? ` · ${shiftText(myShift)}` : s.time ? ` · ${fmtClock(s.time)}` : ''}</span>
          </div>
          {!['rejected', 'parent_declined'].includes(s.signup_status) && <WeatherChip task={s} className="mt-2" />}
          {!cancelled && !isPast && ['pending', 'approved'].includes(s.signup_status) && <AddToCalendar task={s} className="mt-2" />}
          {/* Online with a meeting link (#1075): their join page, with the countdown. */}
          {!cancelled && s.signup_status === 'approved' && s.is_online && s.has_meeting_link && (
            <Link to={`/online/${encodeURIComponent(s.id)}`} className="btn-primary btn-sm mt-2 inline-flex items-center gap-1">
              <Video className="w-4 h-4" aria-hidden="true" /> {tr('Open my join page')}
            </Link>
          )}
          {/* Digital volunteer badge (#597), once approved. */}
          {!cancelled && !isPast && s.signup_status === 'approved' && !s.is_online && (
            <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => setShowBadge(true)}>
              <IdCard className="w-4 h-4" />{' '}{tr('Show my volunteer badge')}
            </button>
          )}
          {/* Jobs (#759): theirs, or a nudge to pick one on the badge. */}
          {!cancelled && !isPast && s.signup_status === 'approved' && (s.my_job || s.has_jobs) && (
            <p className="text-xs mt-2 text-earth-600 dark:text-earth-300">
              {s.my_job ? <><span className="font-semibold">{tr('Your job:')}</span>{' '}{s.my_job}</> : tr('This event has jobs. Open your badge to pick one.')}
            </p>
          )}
          {!cancelled && s.signup_status === 'approved' && <div><EventChatButton taskId={s.id} className="mt-2" /></div>}
          {showBadge && <VolunteerBadge taskId={s.id} onClose={() => setShowBadge(false)} />}
          {!cancelled && !isPast && s.signup_status === 'parent_pending' && (
            <>
              <p className="text-xs text-amber-400 mt-2">{tr('The Task Maker sees your sign-up once a parent approves it. No parent linked yet? Ask them to make a VolunTrack parent account and enter the link code from Settings → Family.')}</p>
              <button type="button" className="btn-ghost text-xs mt-1" onClick={() => setPinOpen(true)}>{tr('Use a PIN from my parent')}</button>
            </>
          )}
          {pinOpen && <ParentPinEntry taskId={s.id} sent={false} onClose={() => setPinOpen(false)} onDone={() => { setPinOpen(false); onChanged?.(tr('Your parent said yes. Now the Task Maker will confirm your sign-up.')) }} />}
          {!cancelled && !isPast && s.signup_status === 'parent_declined' && (
            <p className="text-xs text-red-400 mt-2">{tr('Your parent said no to this one. Talk with them, then you can ask again from Opportunities.')}</p>
          )}
          {canInvite && s.task_status === 'open' && !isPast && ['pending', 'approved'].includes(s.signup_status) && (
            <InviteFriends task={s} className="mt-2" />
          )}
          {canInvite && !user?.under13 && s.task_status === 'open' && !isPast && ['pending', 'approved'].includes(s.signup_status) && (
            <VolunteerWithMe task={s} className="mt-2" />
          )}
        </div>
        <div className="shrink-0 flex flex-col items-end gap-1.5">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${signup.className}`}>{signup.label}{!cancelled && s.signup_status === 'waitlisted' && s.waitlist_position ? ` #${s.waitlist_position}` : ''}</span>
          {attendance ? (
            <span className={`text-xs flex items-center gap-1 font-medium ${attendance.className}`}>
              <attendance.icon className="w-3.5 h-3.5" /> {attendance.label}
            </span>
          ) : !cancelled && s.signup_status === 'approved' && isPast ? (
            <span className="text-xs flex items-center gap-1 text-earth-500">
              <Clock3 className="w-3.5 h-3.5" />{' '}{tr('Not marked yet')}
            </span>
          ) : null}
          {!cancelled && !isPast && !s.attendance_status && ['pending', 'approved', 'waitlisted', 'parent_pending', 'parent_declined'].includes(s.signup_status) && (
            <CancelSignup task={s} onOptimistic={() => { setGone(true); return () => setGone(false) }} onDone={(msg) => onChanged?.(msg)} onError={(msg) => onChanged?.(msg, true)} />
          )}
        </div>
      </div>
      {/* Meeting point, day-of contact, and on the day "Running late" / "Can't make it" (#438). */}
      {!isPast && <DayOfPanel task={s} onDone={(msg) => onChanged?.(msg)} onError={(msg) => onChanged?.(msg, true)} />}
      {!cancelled && s.signup_status === 'approved' && dayOf(s.date) === todayDay() && !s.checked_in_at && !s.is_online && (
        <PhoneCheckin s={s} onChanged={onChanged} />
      )}
      {!cancelled && s.signup_status === 'approved' && dayOf(s.date) === todayDay() && s.checked_in_at && !s.checked_out_at && (
        <PhoneCheckout s={s} onChanged={onChanged} />
      )}
      {/* Live location while checked in (#1629): off until they turn it on. */}
      {!cancelled && s.signup_status === 'approved' && s.checked_in_at && !s.checked_out_at && !s.is_online && (
        <ShareLocationCard taskId={s.id} />
      )}
      {/* The organizer's thank-you note — the server sends it only to those it went to. */}
      {s.thanks?.message && (
        <div className="mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
          <p className="text-xs font-medium text-rose-300 flex items-center gap-1">
            <Heart className="w-3.5 h-3.5" aria-hidden="true" />{' '}
            {tr('A thank-you from {name}', { name: s.creator_name || tr('the Task Maker') })}
            {s.thanks.sent_at && <span className="text-earth-500 font-normal"> · {fmtDate(s.thanks.sent_at)}</span>}
          </p>
          <p className="mt-1 text-sm text-earth-700 dark:text-earth-200 whitespace-pre-wrap break-words">{s.thanks.message}</p>
        </div>
      )}
      {/* The server decides who may rate (can_rate): approved, attended, day over. */}
      {canRate && s.can_rate && (
        <RateTask task={s} onSaved={(msg) => onChanged?.(msg)} onError={(msg) => onChanged?.(msg, true)} />
      )}
    </Card>
  )
}

export default function Attendance() {
  const { user } = useAuth()
  // Rating a task is for students (Task Makers can sign up too, but don't rate).
  const canRate = user?.role === 'student'
  const [signups, setSignups] = useState([])
  const [loading, setLoading] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const changed = (msg, failed) => { setToastMsg(msg); if (!failed) load() }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/public-tasks/signups/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) { const d = await res.json(); setSignups(d.signups || []) }
    } catch {} finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])
  const [linkedTask] = useQueryParam('task')
  // The "Scan check-in code" app shortcut (#1567) opens /attendance?scan=1.
  const [scan, setScan] = useQueryParam('scan')
  const clearScan = useCallback(() => setScan(null), [setScan])
  useEffect(() => (loading ? undefined : scrollToWhenReady(linkedTask && `signup-${linkedTask}`)), [loading, linkedTask])

  const today = todayDay()
  // A cancelled task is never upcoming, even when its date is still ahead.
  const isUpcoming = (s) => s.task_status !== 'cancelled' && dayOf(s.date) >= today
  const upcoming = signups.filter(isUpcoming)
  const past = signups.filter((s) => !isUpcoming(s))

  return (
    <AppLayout title={tr('Attendance')} subtitle={tr('Your signup and attendance status across tasks')} action={canRate ? <ScanCheckinButton autoOpen={scan === '1'} onAutoOpened={clearScan} leaving={signups.some((s) => s.signup_status === 'approved' && s.checked_in_at && !s.checked_out_at && dayOf(s.date) === todayDay())} /> : undefined}>
      <div className="max-w-3xl mx-auto space-y-6">
        {loading ? (
          <Card><p className="text-center text-earth-500 py-8">{tr('Loading…')}</p></Card>
        ) : signups.length === 0 ? (
          <Card>
            <div className="text-center py-12 text-earth-500">
              <ClipboardList className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium text-earth-900 dark:text-earth-100">{tr('No signups yet')}</p>
              {/* Only students can open Opportunities and the check-in page. */}
              {canRate ? (
                <p className="text-sm mt-1">{tr('Sign up for a volunteer opportunity from the dashboard to see your attendance here.')}</p>
              ) : (
                <>
                  <p className="text-sm mt-1">{tr('Attendance for the events you run is on My Tasks.')}</p>
                  <Link to="/my-tasks" className="btn-primary btn-sm mt-4 inline-flex">{tr('My Tasks')}</Link>
                </>
              )}
            </div>
          </Card>
        ) : (
          <>
            {upcoming.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-earth-400 uppercase tracking-wider">{tr('Upcoming')}</p>
                {upcoming.map((s) => <SignupRow key={s.id} s={s} onChanged={changed} canRate={canRate} />)}
              </div>
            )}
            {past.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-medium text-earth-400 uppercase tracking-wider">{tr('Past')}</p>
                {past.map((s) => <SignupRow key={s.id} s={s} onChanged={changed} canRate={canRate} />)}
              </div>
            )}
          </>
        )}
      </div>
      <Toast open={Boolean(toastMsg)} onClose={() => setToastMsg('')}>{toastMsg}</Toast>
    </AppLayout>
  )
}
