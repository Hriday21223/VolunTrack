import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CalendarCheck, CalendarX, Clock, Video } from 'lucide-react'
import Card from '@/components/Card.jsx'
import BrandMark from '@/components/BrandMark.jsx'
import Turnstile from '@/components/Turnstile.jsx'
import SlotPicker from '@/components/SlotPicker.jsx'
import { turnstileEnabled } from '@/lib/turnstile.js'
import { bookingApi, deviceTimeZone } from '@/lib/booking.js'
import { useSeo } from '@/hooks/useSeo.js'
import { tr, language } from '@/lib/i18n.js'

// /book/<slug>: an admin's booking page, where a school or an organization
// picks an open time for a call. /book/manage?b=&t=: the signed link in the
// email, to move or cancel that call.
const whenText = (b) => {
  const s = new Date(b.startsAt)
  const time = (d) => new Date(d).toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' })
  return `${s.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })}, ${time(s)} – ${time(b.endsAt)}`
}
const sorry = (e) => e.message || tr('Something went wrong. Please try again.')

function Shell({ wide = false, children }) {
  return (
    <main id="main" className="min-h-screen grid place-items-center p-4 bg-earth-50 dark:bg-[#08110c]">
      <Card className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="flex justify-center mb-4"><BrandMark /></div>
        {children}
      </Card>
    </main>
  )
}

function Booked({ booking, managePath }) {
  return (
    <div className="text-center" data-testid="booked">
      <CalendarCheck className="w-10 h-10 mx-auto text-brand-600" aria-hidden="true" />
      <h1 className="mt-2 font-display font-semibold text-xl">{tr('Your call is booked')}</h1>
      <p className="mt-2 font-semibold">{whenText(booking)}</p>
      <p className="text-sm text-earth-600 dark:text-earth-300">{tr('With {name} from VolunTrack', { name: booking.admin })}</p>
      <p className="mt-3 text-sm text-earth-600 dark:text-earth-300">{tr('We’re emailing you the details and a calendar file.')}</p>
      {booking.link && <a href={booking.link} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4"><Video className="w-4 h-4 mr-1" /> {tr('Join the call')}</a>}
      <p className="mt-4 text-sm"><Link to={managePath} className="underline">{tr('Move or cancel this call')}</Link></p>
    </div>
  )
}

function Book({ slug }) {
  // A time already picked on /for-schools.
  const [params] = useSearchParams()
  const at = Date.parse(params.get('at') || '')
  const [d, setD] = useState(null)
  const [closed, setClosed] = useState('')
  const [slot, setSlot] = useState(null)
  const [form, setForm] = useState({ kind: 'school', withName: '', name: '', email: '', phone: '', guests: '', note: '' })
  const [token, setToken] = useState('')
  const [captchaKey, setCaptchaKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  const first = useRef(true)
  useSeo({ title: tr('Book a call'), description: tr('Pick a time for a call with the VolunTrack team.'), path: `/book/${slug}` })

  const load = useCallback(async () => {
    try {
      const x = await bookingApi(`/${encodeURIComponent(slug)}`)
      setD(x)
      if (first.current) { first.current = false; setSlot(x.slots.find((s) => Date.parse(s.startsAt) === at) || null) }
      if (x.me) setForm((f) => ({ ...f, kind: x.me.kind, withName: f.withName || x.me.withName, name: f.name || x.me.name || '', email: f.email || x.me.email }))
    } catch (e) { setClosed(sorry(e)) }
  }, [slug, at])
  useEffect(() => { load() }, [load])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      setDone(await bookingApi(`/${encodeURIComponent(slug)}`, { ...form, startsAt: slot.startsAt, timeZone: deviceTimeZone, turnstileToken: token }))
    } catch (err) {
      setError(sorry(err))
      setToken(''); setCaptchaKey((k) => k + 1) // a CAPTCHA answer works once
      if (err.status === 409) { setSlot(null); load() }
    } finally { setBusy(false) }
  }

  if (done) return <Shell><Booked {...done} /></Shell>
  if (closed) return <Shell><div className="text-center"><CalendarX className="w-8 h-8 mx-auto text-earth-400" aria-hidden="true" /><p role="alert" className="mt-2">{closed}</p><Link to="/contact" className="btn-secondary mt-4">{tr('Contact us instead')}</Link></div></Shell>
  if (!d) return <Shell><p className="text-center text-sm text-earth-500">{tr('Loading…')}</p></Shell>

  return (
    <Shell wide>
      <h1 className="font-display font-semibold text-xl text-center">{tr('Book a call with {name}', { name: d.page.name })}</h1>
      <p className="mt-1 text-sm text-center text-earth-600 dark:text-earth-300"><Clock className="w-4 h-4 inline mr-1" aria-hidden="true" />{tr('{n} min', { n: d.page.minutes })} · {tr('For schools and organizations')}</p>
      {d.page.intro && <p className="mt-3 text-sm text-center break-words">{d.page.intro}</p>}
      {error && !slot && <p role="alert" className="mt-3 text-sm text-center text-red-600">{error}</p>}
      {!slot ? <div className="mt-6"><SlotPicker slots={d.slots} onPick={(s) => { setSlot(s); setError('') }} /></div> : (
        <form onSubmit={submit} className="mt-6 space-y-3 max-w-md mx-auto" data-testid="booking-form">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-brand-500/10 px-3 py-2">
            <p className="text-sm font-semibold">{whenText(slot)}</p>
            <button type="button" className="text-sm underline shrink-0" onClick={() => setSlot(null)}>{tr('Change')}</button>
          </div>
          <div>
            <label htmlFor="bk-kind" className="label">{tr('I’m booking for')}</label>
            <select id="bk-kind" className="input w-full" value={form.kind} onChange={set('kind')}>
              <option value="school">{tr('A school or club')}</option>
              <option value="org">{tr('A district or organization')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="bk-with" className="label">{tr('School or organization name')}</label>
            <input id="bk-with" className="input w-full" required maxLength={100} autoComplete="organization" value={form.withName} onChange={set('withName')} />
          </div>
          <div>
            <label htmlFor="bk-name" className="label">{tr('Your name')}</label>
            <input id="bk-name" className="input w-full" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
          </div>
          <div>
            <label htmlFor="bk-email" className="label">{tr('Email')}</label>
            <input id="bk-email" type="email" className="input w-full" required maxLength={254} autoComplete="email" value={form.email} onChange={set('email')} />
          </div>
          <div>
            <label htmlFor="bk-phone" className="label">{tr('Phone number')}</label>
            <input id="bk-phone" type="tel" className="input w-full" required maxLength={30} autoComplete="tel" value={form.phone} onChange={set('phone')} />
          </div>
          <div>
            <label htmlFor="bk-guests" className="label">{tr('Invite guests (optional)')}</label>
            <textarea id="bk-guests" className="input w-full" rows={2} maxLength={1500} inputMode="email" autoCapitalize="none" spellCheck={false} aria-describedby="bk-guests-hint" value={form.guests} onChange={set('guests')} />
            <p id="bk-guests-hint" className="hint">{tr('Their email addresses, up to 5, with a comma between them. We email them the details and reminders too.')}</p>
          </div>
          <div>
            <label htmlFor="bk-note" className="label">{tr('What would you like to talk about? (optional)')}</label>
            <textarea id="bk-note" className="input w-full" rows={3} maxLength={500} value={form.note} onChange={set('note')} />
          </div>
          <Turnstile key={captchaKey} onVerify={setToken} action="booking" />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" className="btn-primary w-full" disabled={busy || (turnstileEnabled && !token)} data-no-success>{busy ? tr('Booking…') : tr('Book this call')}</button>
          <p className="hint">{tr('We use these details only for this call.')} <Link to="/privacy" className="underline">{tr('Privacy Policy')}</Link></p>
        </form>
      )}
    </Shell>
  )
}

function Manage() {
  const [params] = useSearchParams()
  const id = params.get('b') || ''
  const t = params.get('t') || ''
  const [d, setD] = useState(null)
  const [moving, setMoving] = useState(false)
  const [slot, setSlot] = useState(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  useSeo({ title: tr('Your call'), description: tr('Move or cancel your call with the VolunTrack team.'), path: '/book/manage' })

  const load = useCallback(() => bookingApi('/manage/view', { id, t }).then(setD).catch((e) => setError(sorry(e))), [id, t])
  useEffect(() => { load() }, [load])

  const act = async (path, body, said) => {
    setBusy(true); setError('')
    try {
      await bookingApi(path, { id, t, ...body })
      setMoving(false); setSlot(null); setAsking(false); setNote(said)
      await load()
    } catch (e) {
      setError(sorry(e)); setSlot(null)
      if (e.status === 409) await bookingApi('/manage/view', { id, t }).then(setD).catch(() => {})
    } finally { setBusy(false) }
  }

  if (!d) return <Shell><p role={error ? 'alert' : undefined} className="text-center text-sm">{error || tr('Loading…')}</p></Shell>
  const b = d.booking
  const live = b.status === 'booked' && !b.over
  return (
    <Shell wide={moving}>
      <div className="text-center" data-testid="manage-booking">
        {b.status === 'booked' ? <CalendarCheck className="w-8 h-8 mx-auto text-brand-600" aria-hidden="true" /> : <CalendarX className="w-8 h-8 mx-auto text-earth-400" aria-hidden="true" />}
        <h1 className="mt-2 font-display font-semibold text-xl">{b.status === 'cancelled' ? tr('This call is cancelled') : b.over ? tr('This call has already started') : tr('Your call with {name}', { name: b.admin })}</h1>
        <p className={`mt-2 font-semibold ${b.status === 'cancelled' ? 'line-through text-earth-500' : ''}`}>{whenText(b)}</p>
        {note && live && <p role="status" className="mt-2 text-sm text-brand-700 dark:text-brand-300">{note}</p>}
        {b.link && <a href={b.link} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4"><Video className="w-4 h-4 mr-1" /> {tr('Join the call')}</a>}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        {!live && b.slug && <p className="mt-4"><Link to={`/book/${b.slug}`} className="btn-primary">{tr('Book another time')}</Link></p>}
        {live && !moving && !asking && (
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => { setMoving(true); setNote('') }}>{tr('Pick another time')}</button>
            <button type="button" className="btn-ghost text-red-600" onClick={() => { setAsking(true); setNote('') }}>{tr('Cancel the call')}</button>
          </div>
        )}
        {live && asking && (
          <div className="mt-5">
            <p className="text-sm">{tr('Cancel this call? We’ll let {name} know.', { name: b.admin })}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button type="button" className="btn-danger" disabled={busy} data-no-success onClick={() => act('/manage/cancel', {}, '')}>{busy ? tr('Cancelling…') : tr('Yes, cancel it')}</button>
              <button type="button" className="btn-ghost" onClick={() => setAsking(false)}>{tr('Keep it')}</button>
            </div>
          </div>
        )}
      </div>
      {live && moving && (
        <div className="mt-6">
          <SlotPicker slots={d.slots} value={slot?.startsAt} onPick={setSlot} />
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary" disabled={!slot || busy} data-no-success onClick={() => act('/manage/move', { startsAt: slot.startsAt }, tr('Your call is moved. We’re emailing you the new details.'))}>{busy ? tr('Moving…') : tr('Move the call')}</button>
            <button type="button" className="btn-ghost" onClick={() => { setMoving(false); setSlot(null) }}>{tr('Keep the old time')}</button>
          </div>
        </div>
      )}
      {b.status === 'booked' && !moving && <Messages id={id} t={t} start={d.messages || []} admin={b.admin} />}
    </Shell>
  )
}

// The chat with the admin they booked (server/bookingMessages.js).
function Messages({ id, t, start, admin }) {
  const [list, setList] = useState(start)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') bookingApi('/manage/view', { id, t }).then((d) => setList(d.messages || [])).catch(() => {})
    }, 20000)
    return () => clearInterval(timer)
  }, [id, t])
  const send = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try { setList((await bookingApi('/manage/message', { id, t, body: text })).messages); setText('') } catch (err) { setError(sorry(err)) } finally { setBusy(false) }
  }
  return (
    <section className="mt-6 border-t border-earth-200 dark:border-white/10 pt-4 text-left" aria-labelledby="bk-chat" data-testid="guest-chat">
      <h2 id="bk-chat" className="font-semibold">{tr('Messages with {name}', { name: admin })}</h2>
      <ul className="mt-2 space-y-2 max-h-80 overflow-y-auto text-sm">
        {list.map((m) => (
          <li key={m.id} className={`rounded-lg px-3 py-2 max-w-[85%] w-fit ${m.fromTeam ? 'bg-earth-500/15' : 'ml-auto bg-brand-500/15'}`}>
            <p className="text-xs text-earth-500">{m.fromTeam ? m.name : tr('You')} · {new Date(m.at).toLocaleString(language, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={send} className="mt-3 space-y-2">
        <label htmlFor="bk-message" className="label">{tr('Write a message')}</label>
        <textarea id="bk-message" className="input w-full" rows={3} required maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" className="btn-secondary" disabled={busy || !text.trim()}>{busy ? tr('Sending…') : tr('Send')}</button>
      </form>
    </section>
  )
}

export default function BookCall() {
  const { slug } = useParams()
  return slug === 'manage' ? <Manage /> : <Book key={slug} slug={slug} />
}
