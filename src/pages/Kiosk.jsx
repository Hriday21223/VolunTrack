import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { isNativeApp } from '@/lib/platform.js'
import { useNavigate, useParams } from 'react-router-dom'
import { Lock, LogIn, LogOut, CheckCircle, Delete } from 'lucide-react'
import ResendCodeButton from '@/components/ResendCodeButton.jsx'
import { tr } from '@/lib/i18n.js'
import CheckinJob from '@/components/CheckinJob.jsx'
import KioskLockBar from '@/components/KioskLockBar.jsx'
import OfflineBadgeScanner from '@/components/OfflineBadgeScanner.jsx'
import { hasJobs } from '@/lib/checkinJobs.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const CODE_KEY = 'voluntrack:kiosk-exit-code'
// Kiosk on another device (#1197): the token from the organizer's QR code.
const DEVICE_KEY = 'voluntrack:kiosk-device'
let deviceToken = null
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${deviceToken || localStorage.getItem('voluntrack:auth_token')}` })

// Reads #k=<token> once (then drops it from the address bar, so it isn't
// left in history or shown on the screen), else the one saved for this tab.
// How long a walk-in's welcome screen (PIN and badge QR) stays on the kiosk.
const WELCOME_SHOWN_MS = 60 * 1000
// When the server sent their code (never later than now, whatever the clocks say).
const sentTime = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.min(t, Date.now()) : Date.now() }

function readDeviceToken(taskId) {
  const key = `${DEVICE_KEY}:${taskId}`
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('k')
  try {
    if (fromHash) {
      sessionStorage.setItem(key, fromHash)
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      return fromHash
    }
    return sessionStorage.getItem(key)
  } catch { return fromHash }
}
const SITE = (isNativeApp && import.meta.env.VITE_SITE_URL) || window.location.origin

// The same changing code as Check-in QR: a volunteer signed in on their phone
// scans it, then still types their PIN there (#668).
// "9:05 AM" in the kiosk's own clock.
function clock(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function roundHours(n) {
  return Math.round((Number(n) || 0) * 100) / 100
}

function KioskQr({ taskId }) {
  const canvas = useRef(null)
  const [code, setCode] = useState(null)
  useEffect(() => {
    let live = true
    let timer
    const load = async () => {
      try {
        const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/checkin`, { headers: headers() })
        const d = await res.json()
        if (!live || !res.ok) return
        setCode(d.code)
        timer = setTimeout(load, Math.max(5, d.refreshIn || 60) * 1000)
      } catch { timer = setTimeout(load, 15000) }
    }
    load()
    return () => { live = false; clearTimeout(timer) }
  }, [taskId])
  useEffect(() => {
    if (code && canvas.current) QRCode.toCanvas(canvas.current, `${SITE}/checkin/${taskId}?c=${encodeURIComponent(code)}`, { width: 220, margin: 2 }, () => {})
  }, [code, taskId])
  return (
    <div className="rounded-2xl bg-white/5 p-4 text-center">
      <p className="font-semibold mb-2">{tr('Or scan with your phone')}</p>
      <canvas ref={canvas} className="mx-auto rounded-lg bg-white" aria-label={tr('Check-in QR code')} />
      <p className="text-sm text-white/80 mt-2">{tr('Scan with your phone’s camera to check in or out, with or without an account.')}</p>
      <p className="text-xs text-white/60 mt-1">{tr('Signed in? A code then appears under your name here: type it on your phone.')}</p>
    </div>
  )
}

// After a walk-in without an account checks in here (#1199): their phone
// scans this to get their volunteer badge and check out from the phone.
// The PIN rides along in the hash (never sent to a server) so the phone's
// badge can show it (#1214); it's already on this screen beside the code.
function HandoffQr({ taskId, token, pin }) {
  const canvas = useRef(null)
  useEffect(() => {
    const hash = new URLSearchParams({ t: token, ...(pin ? { p: pin } : {}) }).toString()
    if (canvas.current) QRCode.toCanvas(canvas.current, `${SITE}/checkin/${taskId}#${hash}`, { width: 180, margin: 2 }, () => {})
  }, [taskId, token, pin])
  return (
    <div className="mt-4 rounded-xl bg-white/10 p-3">
      <canvas ref={canvas} className="mx-auto rounded-lg bg-white" aria-label={tr('Volunteer badge QR code')} />
      <p className="mt-2 text-sm text-white/80">{tr('Got a phone? Scan this to get your volunteer badge and check out from your phone.')}</p>
    </div>
  )
}

function Keypad({ length, value, onChange, onDone }) {
  const press = (d) => { if (value.length < length) { const v = value + d; onChange(v); if (v.length === length) onDone?.(v) } }
  return (
    <div>
      <div className="flex justify-center gap-2 mb-5" aria-live="polite">
        {Array.from({ length }, (_, i) => <span key={i} className={`w-10 h-12 rounded-lg border-2 flex items-center justify-center text-2xl ${i < value.length ? 'border-emerald-400' : 'border-white/20'}`}>{i < value.length ? '•' : ''}</span>)}
      </div>
      <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => press(d)} className="h-16 rounded-xl bg-white/10 text-2xl font-semibold active:bg-white/20">{d}</button>)}
        <span />
        <button type="button" onClick={() => press('0')} className="h-16 rounded-xl bg-white/10 text-2xl font-semibold active:bg-white/20">0</button>
        <button type="button" onClick={() => onChange(value.slice(0, -1))} className="h-16 rounded-xl bg-white/5 flex items-center justify-center" aria-label={tr('Delete')}><Delete className="w-6 h-6" /></button>
      </div>
    </div>
  )
}

// Event check-in kiosk (#668): runs on the organizer's own signed-in tablet on
// the event day. A volunteer taps their name and types the 6-digit PIN they
// were emailed when approved: once on arrival, once when leaving.
// `device` (#1197): another device that scanned the organizer's QR code, not
// signed in. Several can run at once. No exit code there (there is no account
// to protect); unlocking a name, checking out without a PIN and adding a
// walk-in by email stay on the organizer's own device.
export default function Kiosk({ device = false }) {
  const { taskId } = useParams()
  const nav = useNavigate()
  const [token] = useState(() => (device ? readDeviceToken(taskId) : null))
  deviceToken = device ? token : null
  const [stopped, setStopped] = useState(false)
  const [notice, setNotice] = useState('')
  const [exitCode, setExitCode] = useState(() => { if (device) return 'device'; try { return sessionStorage.getItem(`${CODE_KEY}:${taskId}`) || '' } catch { return '' } })
  const [newCode, setNewCode] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [who, setWho] = useState(null)
  const [pin, setPin] = useState('')
  const [result, setResult] = useState(null)
  const [organizer, setOrganizer] = useState(null) // { action: 'exit' | 'unlock', person }
  const [orgCode, setOrgCode] = useState('')
  // Walk-ins (#767): 'choose' (phone or organizer), then 'email' once the
  // organizer typed their code; `walkInResult` is the welcome message.
  const [walkIn, setWalkIn] = useState(null)
  const [walkInEmail, setWalkInEmail] = useState('')
  // No account (#1199): name, email and "13 or older", checked in here.
  const [quickName, setQuickName] = useState('')
  const [quickAdult, setQuickAdult] = useState(false)
  // Their email is checked with an emailed code first (#1210).
  const [quickSent, setQuickSent] = useState(0) // when the last code was emailed
  const [quickCode, setQuickCode] = useState('')
  const [quickError, setQuickError] = useState('')
  const [walkInBusy, setWalkInBusy] = useState(false)
  const [walkInResult, setWalkInResult] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/kiosk`, { headers: headers() })
      const body = await res.json().catch(() => ({}))
      if (device && res.status === 401) { setStopped(true); return }
      if (!res.ok) throw new Error(body.error || tr('Could not open the kiosk.'))
      setData(body); setError('')
    } catch (e) { setError(e.message) }
  }, [taskId, device])
  const live = exitCode && !stopped && (!device || token)
  useEffect(() => { if (live) { load(); const t = setInterval(load, 3000); return () => clearInterval(t) } return undefined }, [live, load])
  useEffect(() => { if (!notice) return undefined; const t = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(t) }, [notice])

  const submit = async (value, extra = {}, person = who) => {
    // A job to read (#759) keeps the message up longer.
    let showJob = false
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/kiosk/${person.signupId}`, { method: 'POST', headers: headers(), body: JSON.stringify({ pin: value, ...extra }) })
      const body = await res.json().catch(() => ({}))
      showJob = res.ok && body.state === 'checked_in' && hasJobs(body.jobs)
      // "You can check out from …" needs time to read.
      if (res.ok && body.tooSoon) showJob = true
      setResult(res.ok ? { ok: true, ...body } : { ok: false, message: body.error || tr('Something went wrong.') })
    } catch { setResult({ ok: false, message: tr('Couldn’t reach VolunTrack. Check the internet connection.') }) }
    setPin('')
    load()
    setTimeout(() => { setResult(null); setWho(null) }, showJob ? 8000 : 3500)
  }

  const organizerDone = async (code) => {
    if (code !== exitCode) { setOrgCode(''); return }
    if (organizer.action === 'checkout') {
      // No PIN (a walk-in added here): the organizer checks them out (#767).
      const person = organizer.person
      setOrganizer(null); setOrgCode('')
      setWho(person)
      await submit(null, { organizerCheckout: true }, person)
      return
    }
    if (organizer.action === 'walkin') {
      setOrganizer(null); setOrgCode(''); setWalkIn('email'); return
    }
    if (organizer.action === 'exit') {
      try { sessionStorage.removeItem(`${CODE_KEY}:${taskId}`) } catch { /* ignore */ }
      nav('/my-tasks'); return
    }
    await fetch(`${apiUrl}/school/public-tasks/${taskId}/kiosk/${organizer.person.signupId}`, { method: 'POST', headers: headers(), body: JSON.stringify({ unlock: true }) })
    setOrganizer(null); setOrgCode(''); load()
  }

  const closeWalkIn = useCallback(() => { setWalkIn(null); setWalkInEmail(''); setWalkInResult(null); setQuickName(''); setQuickAdult(false); setQuickSent(0); setQuickCode(''); setQuickError('') }, [])
  // The welcome screen shows their PIN and a QR that carries their check-in
  // to a phone; on a shared kiosk it mustn't wait for the next person (#1221).
  useEffect(() => {
    if (!walkInResult?.ok || !walkInResult.pin) return undefined
    const t = setTimeout(closeWalkIn, WELCOME_SHOWN_MS)
    return () => clearTimeout(t)
  }, [walkInResult, closeWalkIn])
  // Two steps: send a code to their email, then check in with it.
  const quickCheckIn = async (e, { resend = false } = {}) => {
    e?.preventDefault()
    setWalkInBusy(true); setQuickError('')
    const withCode = quickSent && !resend
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/kiosk-quick`, { method: 'POST', headers: headers(), body: JSON.stringify({ name: quickName, email: walkInEmail, over13: quickAdult, ...(withCode ? { code: quickCode } : {}) }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setQuickError(body.error || tr('Something went wrong.')); if (body.newCode) setQuickCode('') }
      else if (body.codeSent) { setQuickSent(sentTime(body.sentAt)); setQuickCode('') }
      else { setWalkInResult({ ok: true, ...body }); load() }
    } catch { setQuickError(tr('Couldn’t reach VolunTrack. Check the internet connection.')) }
    setWalkInBusy(false)
  }
  const addWalkIn = async (e) => {
    e.preventDefault()
    setWalkInBusy(true)
    let keepJob = false
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${taskId}/kiosk-walkin`, { method: 'POST', headers: headers(), body: JSON.stringify({ email: walkInEmail }) })
      const body = await res.json().catch(() => ({}))
      keepJob = res.ok && hasJobs(body.jobs)
      setWalkInResult(res.ok ? { ok: true, ...body } : { ok: false, message: body.error || tr('Something went wrong.') })
      if (res.ok) load()
    } catch { setWalkInResult({ ok: false, message: tr('Couldn’t reach VolunTrack. Check the internet connection.') }) }
    setWalkInBusy(false)
    setTimeout(() => setWalkInResult((r) => (r?.ok && !r.pin ? (closeWalkIn(), null) : r)), keepJob ? 8000 : 4000)
  }

  const shell = (children) => <div className="min-h-screen bg-[#0d1712] text-white p-4 sm:p-8">{children}</div>

  if (device && (!token || stopped)) {
    return shell(
      <div className="max-w-sm mx-auto text-center pt-16">
        <Lock className="w-10 h-10 mx-auto text-white/60 mb-4" aria-hidden="true" />
        <h1 className="text-2xl font-bold mb-2">{tr('Check-in kiosk')}</h1>
        <p className="text-white/70">{stopped ? tr('This kiosk was closed by the Task Maker. Scan a new code to open it again.') : tr('Open the kiosk by scanning the Task Maker’s QR code.')}</p>
      </div>,
    )
  }

  // On another device, the things only the organizer may do show a message.
  const tapPerson = (p) => {
    if (p.locked) return device ? setNotice(tr('Ask the Task Maker to unlock your name.')) : setOrganizer({ action: 'unlock', person: p })
    if (!p.hasPin) return device ? setNotice(tr('Ask the Task Maker to check you out.')) : setOrganizer({ action: 'checkout', person: p })
    return setWho(p)
  }

  if (!exitCode) {
    return shell(
      <div className="max-w-sm mx-auto text-center pt-10">
        <h1 className="text-2xl font-bold mb-2">{tr('Set a kiosk exit code')}</h1>
        <p className="text-white/70 mb-6">{tr('Pick 4 digits only you know. You’ll need them to leave the kiosk or unlock a name, so volunteers can’t get into your account.')}</p>
        <Keypad length={4} value={newCode} onChange={setNewCode} onDone={(v) => { try { sessionStorage.setItem(`${CODE_KEY}:${taskId}`, v) } catch { /* ignore */ } setExitCode(v) }} />
      </div>,
    )
  }

  return shell(
    <>
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <p className="text-sm text-white/60">{tr('Check in and out')}</p>
          <h1 className="text-2xl sm:text-3xl font-bold">{data?.title || tr('Loading…')}</h1>
          {data?.totalHours > 0 && <p className="text-emerald-300 mt-1">{tr('Total so far: {n} hours', { n: roundHours(data.totalHours) })}</p>}
        </div>
        {!device && <button type="button" className="text-sm text-white/60 underline" onClick={() => setOrganizer({ action: 'exit' })}>{tr('Task Maker: exit kiosk')}</button>}
      </div>
      <KioskLockBar />
      {error && <p role="alert" className="text-red-300 mb-4">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-yellow-400/15 text-yellow-100 p-3 mb-4">{notice}</p>}
      {/* Badge scans that work without signal (#1842): the organizer's own device only. */}
      {!device && <OfflineBadgeScanner taskId={taskId} onSynced={load} />}
      <p className="text-white/70 mb-4">{tr('Tap your name, then enter the 6-digit PIN from your approval email.')}</p>
      <div className="grid lg:grid-cols-[1fr_260px] gap-6 items-start">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {(data?.people || []).map((p) => (
          <button key={p.signupId} type="button" disabled={!p.hasPin && !(p.checkedInAt && !p.checkedOutAt)}
            onClick={() => tapPerson(p)}
            className={`rounded-2xl p-4 text-left min-h-[84px] ${p.checkedOutAt ? 'bg-emerald-900/40' : p.checkedInAt ? 'bg-amber-900/30' : 'bg-white/10'} ${p.locked ? 'opacity-60' : ''}`}>
            <span className="block text-lg font-semibold">{p.name}</span>
            {p.screenCode && <span className="block text-3xl font-bold tracking-[0.3em] text-yellow-300 my-1" aria-label={tr('Code for {name}', { name: p.name })}>{p.screenCode}</span>}
            <span className="text-sm text-white/70 flex items-center gap-1">
              {p.locked ? <><Lock className="w-4 h-4" />{tr('Locked')}</> : p.checkedOutAt ? <><CheckCircle className="w-4 h-4" />{tr('Done')}</> : p.checkedInAt ? <><LogIn className="w-4 h-4" />{tr('Here')}</> : !p.hasPin ? tr('No PIN') : tr('Not yet')}
            </span>
            {p.checkedOutAt
              ? <span className="block text-xs text-white/60 mt-1">{clock(p.checkedInAt)}–{clock(p.checkedOutAt)} · {tr(p.hours === 1 ? '1 hour' : '{n} hours', { n: roundHours(p.hours) })}</span>
              : p.checkedInAt && !p.locked && <span className="block text-xs text-white/60 mt-1">{tr('since {time}', { time: clock(p.checkedInAt) })}</span>}
          </button>
        ))}
      </div>
      <KioskQr taskId={taskId} />
      </div>
      {data?.allowWalkins !== false && (
        <button type="button" className="mt-6 rounded-2xl bg-white/10 px-5 py-3 text-lg font-semibold hover:bg-white/15" onClick={() => setWalkIn('choose')}>
          {tr('I didn’t sign up')}
        </button>
      )}

      {walkIn && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={tr('Join as a walk-in')}>
          <div className="bg-[#14241b] rounded-2xl p-6 w-full max-w-sm text-center">
            {walkInResult ? (
              walkInResult.ok ? (
                <div className="py-4">
                  <CheckCircle className="w-12 h-12 mx-auto text-emerald-400" />
                  <p className="text-xl font-semibold mt-3">{tr('Welcome, {name}! You’re checked in.', { name: walkInResult.name })}</p>
                  {walkInResult.pin && (
                    <div className="mt-4 rounded-xl bg-yellow-400/15 p-4 ring-1 ring-yellow-300/40">
                      <p className="text-sm font-semibold uppercase tracking-wide text-yellow-200">{tr('Your check-out PIN')}</p>
                      <p className="mt-1 font-mono text-4xl font-bold tracking-[0.3em] text-yellow-300" aria-live="polite">{walkInResult.pin}</p>
                      <p className="mt-2 text-sm text-white/80">{tr('Remember it. When you leave, tap your name here and type this PIN to check out.')}</p>
                    </div>
                  )}
                  {walkInResult.guest && walkInResult.token && <HandoffQr taskId={taskId} token={walkInResult.token} pin={walkInResult.pin} />}
                  <CheckinJob jobs={walkInResult.jobs} />
                  {walkInResult.pin && (
                    <button type="button" className="mt-5 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold" onClick={closeWalkIn}>{tr('I’ll remember it')}</button>
                  )}
                </div>
              ) : (
                <>
                  <p className="text-lg text-red-300">{walkInResult.message}</p>
                  <button type="button" className="mt-5 text-white/60 underline" onClick={() => setWalkInResult(null)}>{tr('Try again')}</button>
                </>
              )
            ) : walkIn === 'choose' ? (
              <>
                <p className="text-xl font-semibold mb-1">{tr('Join as a walk-in')}</p>
                <p className="text-sm text-white/70 mb-5">{tr('Pick one.')}</p>
                <div className="space-y-3 text-left">
                  <div className="rounded-xl bg-white/10 p-4">
                    <p className="font-semibold">{tr('On my phone')}</p>
                    <p className="text-sm text-white/70">{tr('Scan the code on this screen with your phone’s camera and tap Join and check in.')}</p>
                  </div>
                  <button type="button" className="w-full rounded-xl bg-emerald-700/60 p-4 text-left hover:bg-emerald-700/80" onClick={() => setWalkIn('quick')}>
                    <p className="font-semibold">{tr('No account? Check in with your name')}</p>
                    <p className="text-sm text-white/80">{tr('Type your name and email. It takes 30 seconds, and your certificate is emailed to you after the event.')}</p>
                  </button>
                  {device ? (
                    <div className="rounded-xl bg-white/10 p-4">
                      <p className="font-semibold">{tr('Here, with the Task Maker')}</p>
                      <p className="text-sm text-white/70">{tr('No phone? Ask the Task Maker: they can check you in on their device.')}</p>
                    </div>
                  ) : (
                    <button type="button" className="w-full rounded-xl bg-white/10 p-4 text-left hover:bg-white/15" onClick={() => setOrganizer({ action: 'walkin' })}>
                      <p className="font-semibold">{tr('Here, with the Task Maker')}</p>
                      <p className="text-sm text-white/70">{tr('No phone? The Task Maker types your VolunTrack email and checks you in.')}</p>
                    </button>
                  )}
                </div>
                <button type="button" className="mt-5 text-white/60 underline" onClick={closeWalkIn}>{tr('Cancel')}</button>
              </>
            ) : walkIn === 'quick' && quickSent ? (
              <form onSubmit={quickCheckIn} className="text-left">
                <p className="text-xl font-semibold mb-1 text-center">{tr('Check your email')}</p>
                <p className="text-sm text-white/70 mb-4 text-center">{tr('We sent a 6-digit code to {email}. Type it here to check in.', { email: walkInEmail })}</p>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" required autoFocus maxLength={6} className="w-full rounded-xl bg-white/10 px-4 py-3 text-center font-mono text-3xl tracking-[0.4em] text-white"
                  aria-label={tr('Code from the email')} value={quickCode} onChange={(e) => setQuickCode(e.target.value.replace(/\D/g, ''))} />
                {quickError && <p role="alert" className="mt-3 text-red-300 text-center">{quickError}</p>}
                <button type="submit" className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={walkInBusy || quickCode.length !== 6}>
                  {walkInBusy ? tr('Checking in…') : tr('Check me in')}
                </button>
                <div className="mt-4 flex justify-center gap-5 text-white/60">
                  <ResendCodeButton sentAt={quickSent} hint={false} busy={walkInBusy} className="underline disabled:no-underline disabled:opacity-70" onClick={() => quickCheckIn(null, { resend: true })} />
                  <button type="button" className="underline" onClick={() => { setQuickSent(0); setQuickError('') }}>{tr('Wrong email? Change it')}</button>
                </div>
                <p className="text-xs text-white/50 mt-3 text-center">{tr('Not there? Check your spam folder. No email on you? Ask the Task Maker.')}</p>
              </form>
            ) : walkIn === 'quick' ? (
              <form onSubmit={quickCheckIn} className="text-left">
                <p className="text-xl font-semibold mb-1 text-center">{tr('Check in without an account')}</p>
                <p className="text-sm text-white/70 mb-4 text-center">{tr('After the event, the Task Maker approves your hours and we email you a signed certificate.')}</p>
                <input type="text" required autoFocus maxLength={80} className="w-full rounded-xl bg-white/10 px-4 py-3 text-lg text-white placeholder:text-white/40" placeholder={tr('Your full name')}
                  aria-label={tr('Your full name')} value={quickName} onChange={(e) => setQuickName(e.target.value)} autoComplete="off" />
                <input type="email" required className="mt-3 w-full rounded-xl bg-white/10 px-4 py-3 text-lg text-white placeholder:text-white/40" placeholder="name@example.com"
                  aria-label={tr('Email')} value={walkInEmail} onChange={(e) => setWalkInEmail(e.target.value)} autoComplete="off" />
                <label className="mt-3 flex items-center gap-3 text-base">
                  <input type="checkbox" className="w-5 h-5" checked={quickAdult} onChange={(e) => setQuickAdult(e.target.checked)} />
                  {tr('I’m 13 or older')}
                </label>
                <p className="text-xs text-white/50 mt-1">{tr('Under 13? Ask the Task Maker: they’ll put you on the paper sign-in sheet.')}</p>
                {quickError && <p role="alert" className="mt-3 text-red-300">{quickError}</p>}
                <button type="submit" className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={walkInBusy || quickName.trim().length < 2 || !walkInEmail.includes('@') || !quickAdult}>
                  {walkInBusy ? tr('Sending…') : tr('Email me a code')}
                </button>
                <p className="text-xs text-white/50 mt-2 text-center">{tr('We email you a code to make sure the address is right, so your certificate reaches you.')}</p>
                <button type="button" className="mt-4 block mx-auto text-white/60 underline" onClick={closeWalkIn}>{tr('Cancel')}</button>
              </form>
            ) : (
              <form onSubmit={addWalkIn}>
                <p className="text-xl font-semibold mb-1">{tr('Add a walk-in')}</p>
                <p className="text-sm text-white/70 mb-4">{tr('Type the email they use for VolunTrack.')}</p>
                <input type="email" required autoFocus className="w-full rounded-xl bg-white/10 px-4 py-3 text-lg text-white placeholder:text-white/40" placeholder="name@example.com"
                  aria-label={tr('Email')} value={walkInEmail} onChange={(e) => setWalkInEmail(e.target.value)} autoComplete="off" />
                <button type="submit" className="mt-4 w-full rounded-xl bg-emerald-600 py-3 text-lg font-semibold disabled:opacity-60" disabled={walkInBusy || !walkInEmail.includes('@')}>
                  {walkInBusy ? tr('Checking in…') : tr('Check them in')}
                </button>
                <button type="button" className="mt-4 text-white/60 underline" onClick={closeWalkIn}>{tr('Cancel')}</button>
              </form>
            )}
          </div>
        </div>
      )}

      {who && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-[#14241b] rounded-2xl p-6 w-full max-w-sm text-center">
            {result ? (
              <div className="py-6">
                {result.ok ? (
                  <>
                    {result.state === 'checked_out' ? <LogOut className="w-12 h-12 mx-auto text-emerald-400" /> : <CheckCircle className="w-12 h-12 mx-auto text-emerald-400" />}
                    <p className="text-xl font-semibold mt-3">
                      {result.state === 'checked_in' ? (result.tooSoon ? tr('You checked in at {time}. You can check out 10 minutes after checking in, from {later}.', { time: clock(result.checkedInAt), later: clock(new Date(new Date(result.checkedInAt).getTime() + 10 * 60000).toISOString()) }) : tr('Welcome, {name}! You’re checked in.', { name: who.name }))
                        : result.state === 'checked_out' ? (result.leftEarly
                          ? tr('Thanks, {name}! You stayed {stayed} of {minimum} minutes, so the Task Maker will review your hours.', { name: who.name, stayed: result.leftEarly.stayed, minimum: result.leftEarly.minimum })
                          : tr('Thanks, {name}! {n} hours sent to the Task Maker to sign.', { name: who.name, n: result.hours }))
                          : tr('You’re all done for today.')}
                    </p>
                    {result.state === 'checked_in' && <CheckinJob jobs={result.jobs} />}
                  </>
                ) : <p className="text-lg text-red-300">{result.message}</p>}
              </div>
            ) : (
              <>
                <p className="text-lg font-semibold mb-4">{who.name}</p>
                <Keypad length={6} value={pin} onChange={setPin} onDone={submit} />
                <button type="button" className="mt-5 text-white/60 underline" onClick={() => { setWho(null); setPin('') }}>{tr('Cancel')}</button>
              </>
            )}
          </div>
        </div>
      )}

      {organizer && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-[#14241b] rounded-2xl p-6 w-full max-w-sm text-center">
            <p className="text-lg font-semibold mb-1">{organizer.action === 'exit' ? tr('Exit kiosk') : organizer.action === 'walkin' ? tr('Add a walk-in') : organizer.action === 'checkout' ? tr('Check out {name}', { name: organizer.person.name }) : tr('Unlock {name}', { name: organizer.person.name })}</p>
            <p className="text-sm text-white/60 mb-4">{tr('Task Maker: enter your 4-digit kiosk code.')}</p>
            <Keypad length={4} value={orgCode} onChange={setOrgCode} onDone={organizerDone} />
            <button type="button" className="mt-5 text-white/60 underline" onClick={() => { setOrganizer(null); setOrgCode('') }}>{tr('Cancel')}</button>
          </div>
        </div>
      )}
    </>,
  )
}
