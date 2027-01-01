import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarClock, ChevronDown, ChevronUp, Copy, ExternalLink } from 'lucide-react'
import Card from '@/components/Card.jsx'
import MakeVideoLink from '@/components/MakeVideoLink.jsx'
import { isNativeApp } from '@/lib/platform.js'

// My booking page, on Admin → Calendar: each admin's own link where a school
// or organization picks an open time for a call (/book/<name>, like Calendly).
// Busy times, days off and away mode are left out by the server.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const url = `${apiUrl}/admin/meetings/booking`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const NOTICE = [[1, '1 hour'], [4, '4 hours'], [12, '12 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, '7 days']]
const DEVICE_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone
const ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu']
// The phone apps run on their own address, so the link there is the website's.
const site = () => (isNativeApp ? (import.meta.env.VITE_SITE_URL || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '') : window.location.origin)
const linkFor = (slug) => `${site()}/book/${slug}`

function LinkRow({ slug, name }) {
  const [copied, setCopied] = useState(false)
  const link = linkFor(slug)
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { window.prompt('Copy this link:', link) }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {name && <span className="font-medium">{name}</span>}
      <span className="break-all text-earth-600 dark:text-earth-300" data-testid="booking-link">{link}</span>
      <button type="button" className="btn-ghost btn-sm" onClick={copy} aria-label={name ? `Copy ${name}’s link` : 'Copy my link'}><Copy className="w-3.5 h-3.5 mr-1" /> {copied ? 'Copied' : 'Copy'}</button>
      <a className="btn-ghost btn-sm" href={`/book/${slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="w-3.5 h-3.5 mr-1" /> Open</a>
    </div>
  )
}

const GOOGLE_SAID = {
  connected: 'Google Calendar is connected.', declined: 'Google Calendar wasn’t connected. Tick the box that lets VolunTrack see when you’re busy.',
  expired: 'That took too long. Connect Google Calendar again.', failed: 'Could not connect Google Calendar. Try again.',
}

// Connect my Google Calendar, so the times I'm busy there are hidden. Shown
// once it's set up on the server (server/googleCalendar.js).
function GoogleCalendarRow({ start }) {
  const [g, setG] = useState(start)
  const [busy, setBusy] = useState(false)
  const [params, setParams] = useSearchParams()
  const [said] = useState(() => GOOGLE_SAID[params.get('google')] ? params.get('google') : '')
  const [error, setError] = useState('')
  useEffect(() => {
    if (params.has('google')) setParams((p) => { p.delete('google'); return p }, { replace: true })
  }, [params, setParams])
  const call = async (path, method) => {
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/admin/meetings/google${path}`, { method, headers: headers() })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(x.error)
      if (x.url) window.location.assign(x.url)
      else setG(x.google)
    } catch (e) { setError(e.message || 'Something went wrong. Try again.') } finally { setBusy(false) }
  }
  if (!g?.available && !g?.connected) return null
  return (
    <div className="mt-3 rounded-lg border border-earth-200 dark:border-white/10 p-3 text-sm" data-testid="google-calendar">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">Google Calendar</span>
        <span className="text-earth-500 break-all">{g.broken ? 'Disconnected by Google' : g.connected ? `Connected${g.email ? `: ${g.email}` : ''}` : 'Not connected'}</span>
        <span className="ml-auto flex gap-2">
          {(!g.connected || g.broken) && g.available && (isNativeApp ? <span className="text-xs text-earth-500">Connect it on the website</span>
            : <button type="button" className="btn-secondary btn-sm" disabled={busy} data-no-success onClick={() => call('/connect-url', 'GET')}>{g.broken ? 'Connect again' : 'Connect'}</button>)}
          {g.connected && <button type="button" className="btn-ghost btn-sm" disabled={busy} data-no-success onClick={() => call('', 'DELETE')}>Disconnect</button>}
        </span>
      </div>
      <p className="text-xs text-earth-500 mt-1">{g.connected && !g.broken ? 'Times you’re busy in your main Google calendar are hidden from your booking page.' : 'Connect it to hide the times you’re busy there from your booking page.'} VolunTrack sees only when you’re busy, never what your events are.</p>
      {said && <p role={said === 'connected' ? 'status' : 'alert'} className={said === 'connected' ? 'mt-1 text-brand-700 dark:text-brand-300' : 'mt-1 text-red-600'}>{GOOGLE_SAID[said]}</p>}
      {error && <p role="alert" className="mt-1 text-red-600">{error}</p>}
    </div>
  )
}

export default function BookingPageSettings() {
  const [d, setD] = useState(null) // { page, saved, team } as on the server
  const [f, setF] = useState(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    fetch(url, { headers: headers() }).then((r) => (r.ok ? r.json() : null)).then((x) => {
      if (live && x) { setD(x); setF(x.saved ? x.page : { ...x.page, timeZone: DEVICE_TZ || x.page.timeZone }) }
    }).catch(() => {})
    return () => { live = false }
  }, [])
  if (!d || !f) return null

  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const setDay = (day, v) => setF((x) => { const hours = { ...x.hours }; if (v) hours[day] = v; else delete hours[day]; return { ...x, hours } })
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const r = await fetch(url, { method: 'PUT', headers: headers(), body: JSON.stringify(f) })
      const x = await r.json().catch(() => ({}))
      if (!r.ok) { setError(x.error || 'Could not save your booking page.'); return }
      setD((cur) => ({ ...cur, page: x.page, saved: true })); setF(x.page)
    } catch { setError('Could not save your booking page.') } finally { setBusy(false) }
  }
  const live = d.saved && d.page.on
  const zones = [...new Set([...ZONES, DEVICE_TZ, f.timeZone].filter(Boolean))]

  return (
    <Card className="p-4" data-testid="booking-settings">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarClock className="w-4 h-4 text-brand-600" aria-hidden="true" />
        <h3 className="font-semibold">My booking page</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${live ? 'bg-brand-500/15 text-brand-700 dark:text-brand-300' : 'bg-earth-500/15 text-earth-500'}`}>{live ? 'On' : 'Off'}</span>
        <button type="button" className="btn-ghost btn-sm ml-auto" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="booking-setup">
          {d.saved ? 'Change' : 'Set it up'} {open ? <ChevronUp className="w-4 h-4 ml-1" /> : <ChevronDown className="w-4 h-4 ml-1" />}
        </button>
      </div>
      <p className="text-xs text-earth-500 mt-1">Send your link to a school or an organization. They see only your open times and pick one, and the call goes on this calendar.</p>
      {live && <div className="mt-2"><LinkRow slug={d.page.slug} /></div>}

      {d.google && <GoogleCalendarRow start={d.google} />}

      {open && (
        <form onSubmit={save} className="mt-4 space-y-4 text-sm">
          <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={f.on} onChange={(e) => set('on', e.target.checked)} data-testid="booking-on" /> Let schools and organizations book calls with me</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(f.onSite)} onChange={(e) => set('onSite', e.target.checked)} data-testid="booking-on-site" /> Show my open times on the For schools page, for anyone visiting the website</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">Link name<input className="input w-full" required minLength={3} maxLength={40} placeholder="casey-co" value={f.slug} onChange={(e) => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} /></label>
            <div>
              <label className="block">Call link (optional)<input className="input w-full" type="url" maxLength={500} placeholder="https://meet.google.com/…" value={f.link} onChange={(e) => set('link', e.target.value)} /></label>
              {d.video && <p className="text-xs text-earth-500">{/\/call\/[\w-]+$/.test(f.link) ? 'Everyone who books gets this same video room. Clear the box to give each call its own room.' : 'Leave it empty and each call gets its own VolunTrack video link.'}</p>}
              <MakeVideoLink kind="guest" onError={setError} onLink={(link) => { setError(''); set('link', link) }} />
            </div>
            <label className="block sm:col-span-2">Message on the page (optional)<input className="input w-full" maxLength={300} placeholder="e.g. I can show you how VolunTrack works for your school." value={f.intro} onChange={(e) => set('intro', e.target.value)} /></label>
            <label className="block">How long is a call?
              <select className="input w-full" value={f.minutes} onChange={(e) => set('minutes', Number(e.target.value))}>{[15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select>
            </label>
            <label className="block">Break between calls
              <select className="input w-full" value={f.buffer} onChange={(e) => set('buffer', Number(e.target.value))}>{[0, 5, 10, 15, 30].map((n) => <option key={n} value={n}>{n ? `${n} minutes` : 'None'}</option>)}</select>
            </label>
            <label className="block">Book at least this long before
              <select className="input w-full" value={f.noticeHours} onChange={(e) => set('noticeHours', Number(e.target.value))}>{NOTICE.map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>
            </label>
            <label className="block">How far ahead can they book?
              <select className="input w-full" value={f.daysAhead} onChange={(e) => set('daysAhead', Number(e.target.value))}>{[7, 14, 30, 60].map((n) => <option key={n} value={n}>{n} days</option>)}</select>
            </label>
          </div>
          <fieldset>
            <legend className="font-medium mb-1">When can they book?</legend>
            <div className="space-y-1.5">
              {ORDER.map((n) => {
                const h = f.hours[n]
                return (
                  <div key={n} className="flex flex-wrap items-center gap-2 min-h-9">
                    <label className="w-32 inline-flex items-center gap-2"><input type="checkbox" checked={Boolean(h)} onChange={(e) => setDay(n, e.target.checked ? { from: '09:00', to: '17:00' } : null)} /> {DAYS[n]}</label>
                    {h ? (
                      <>
                        <input type="time" required step={900} className="input w-32" aria-label={`${DAYS[n]} from`} value={h.from} onChange={(e) => setDay(n, { ...h, from: e.target.value })} />
                        <span>to</span>
                        <input type="time" required step={900} className="input w-32" aria-label={`${DAYS[n]} to`} value={h.to} onChange={(e) => setDay(n, { ...h, to: e.target.value })} />
                      </>
                    ) : <span className="text-earth-500">Not open</span>}
                  </div>
                )
              })}
            </div>
            <label className="block mt-3 sm:w-1/2">These times are in
              <select className="input w-full" value={f.timeZone} onChange={(e) => set('timeZone', e.target.value)}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</select>
            </label>
          </fieldset>
          <p className="text-xs text-earth-500">Your other meetings, approved time off and away mode are hidden from the page by themselves. Your name is shown on it. People get a reminder the day before and an hour before, and a thank-you email after the call. If a call didn’t happen, cancel it on the calendar within 30 minutes of its end and no thank-you goes out.</p>
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </form>
      )}

      {d.team.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-earth-600 dark:text-earth-300">The team’s booking links ({d.team.length})</summary>
          <div className="mt-2 space-y-1">{d.team.map((p) => <LinkRow key={p.slug} slug={p.slug} name={p.away ? `${p.name} (away)` : p.name} />)}</div>
        </details>
      )}
    </Card>
  )
}
