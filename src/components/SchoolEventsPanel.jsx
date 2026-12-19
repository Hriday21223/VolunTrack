import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { CalendarDays, Plus, Pencil, Trash2, ExternalLink, Link2, Presentation, ScanLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import Card from '@/components/Card.jsx'
import { EVENT_TIME_ZONES, utcToZoned, isUpcoming } from '@schoolEvents'

// Loaded only when opened, with the PowerPoint maker behind it (#1069).
const EventSlidesPreview = lazy(() => import('@/components/EventSlidesPreview.jsx'))

// Admin → Events → Events for schools (#995). Sessions VolunTrack runs for
// school staff and organizations. The public /events page and the banner on
// the home and For schools pages show the next published one while it's
// coming up. Admin-only, so English.
//
// audience="orgs" (#1189): the same panel on Admin → Org events, for
// sessions for districts, school networks and nonprofits. Those show at
// /events?for=orgs, with their own page wording and slides.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/events/admin`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const ZONE_LABEL = {
  'America/New_York': 'Eastern', 'America/Chicago': 'Central', 'America/Denver': 'Mountain', 'America/Phoenix': 'Arizona',
  'America/Los_Angeles': 'Pacific', 'America/Anchorage': 'Alaska', 'Pacific/Honolulu': 'Hawaii',
}
const AGENDA_EXAMPLE = '0:00 Why paper hour logs break\n0:05 The student side: logging and signing\n0:12 The adviser dashboard\n0:20 Districts and organizations\n0:25 Questions, pricing and today’s offer'
const ORG_AGENDA_EXAMPLE = '0:00 Hours across many schools\n0:05 One account, many schools\n0:12 Requirement templates and comparing schools\n0:20 Approved partners and reports\n0:25 Questions, pricing and today’s offer'

const empty = (audience) => ({ id: null, audience, title: '', date: '', time: '16:00', timeZone: 'America/Chicago', durationMinutes: 30, mode: 'online', place: '', agenda: audience === 'orgs' ? ORG_AGENDA_EXAMPLE : AGENDA_EXAMPLE, offerCode: '', offerText: '', rsvpUrl: '', signupInApp: true, joinUrl: '', capacity: '', published: true })

function whenText(ev) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: ev.timeZone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(ev.startsAt))
  } catch { return ev.startsAt }
}

export default function SchoolEventsPanel({ audience = 'schools' }) {
  const orgs = audience === 'orgs'
  const [allEvents, setEvents] = useState([])
  const events = allEvents.filter((ev) => (ev.audience || 'schools') === audience)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [confirmId, setConfirmId] = useState(null)
  const [slidesFor, setSlidesFor] = useState(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch(base, { headers: headers() })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not load events.')
      setEvents(d.events || [])
    } catch (e) { setMsg({ ok: false, text: e.message }) }
  }, [])
  useEffect(() => { load() }, [load])

  const edit = (ev) => {
    const { date, time } = utcToZoned(ev.startsAt, ev.timeZone)
    setForm({ id: ev.id, audience: ev.audience || 'schools', title: ev.title, date, time, timeZone: ev.timeZone, durationMinutes: ev.durationMinutes, mode: ev.mode, place: ev.place || '', agenda: ev.agenda || '', offerCode: ev.offerCode || '', offerText: ev.offerText || '', rsvpUrl: ev.rsvpUrl || '', signupInApp: Boolean(ev.signupInApp), joinUrl: ev.joinUrl || '', capacity: ev.capacity ?? '', published: ev.published })
    setMsg(null)
  }

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const body = { ...form, durationMinutes: Number(form.durationMinutes), capacity: form.capacity === '' ? null : Number(form.capacity) }
      const r = await fetch(form.id ? `${base}/${encodeURIComponent(form.id)}` : base, { method: form.id ? 'PATCH' : 'POST', headers: headers(), body: JSON.stringify(body) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not save the event.')
      setForm(null)
      setMsg({ ok: true, text: form.id ? 'Event updated.' : 'Event added.' })
      load()
    } catch (e2) { setMsg({ ok: false, text: e2.message }) } finally { setBusy(false) }
  }

  // Removing an event with sign-ups (#1085): email them it's cancelled.
  const [notifyOnRemove, setNotifyOnRemove] = useState(true)
  const [removeNote, setRemoveNote] = useState('')
  const remove = async (id) => {
    setConfirmId(null); setBusy(true)
    try {
      const r = await fetch(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers(), body: JSON.stringify({ notify: notifyOnRemove, note: removeNote }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || 'Could not remove the event.')
      setRemoveNote('')
      setMsg({ ok: true, text: d.emailed ? `Event removed. Emailing the ${d.emailed} ${d.emailed === 1 ? 'person' : 'people'} who signed up that it’s cancelled.` : 'Event removed.' })
      load()
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }

  const [copied, setCopied] = useState(null)
  const copyLink = async (ev) => {
    const url = `${window.location.origin}/events?id=${encodeURIComponent(ev.id)}`
    try { await navigator.clipboard.writeText(url); setCopied(ev.id); setTimeout(() => setCopied(null), 2000) } catch { setMsg({ ok: true, text: `Link: ${url}` }) }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const live = events.find((ev) => isUpcoming(ev))

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><CalendarDays className="w-4 h-4 text-brand-600" aria-hidden="true" /> {orgs ? 'Events for organizations' : 'Events for schools'}</h3>
          {orgs ? (
            <p className="text-sm text-earth-400 mt-1 max-w-2xl">Sessions for districts, school networks and nonprofits to see an organization account. While a published one is coming up, it shows at <a href="/events?for=orgs" target="_blank" rel="noopener noreferrer" className="underline">/events?for=orgs</a>, worded for organizations, and its <b>Slides</b> are about organizations. <b>Copy link</b> gives each event its own address for your emails and Eventbrite. Students can’t sign up for these.</p>
          ) : (
          <p className="text-sm text-earth-400 mt-1 max-w-2xl">Sessions for school staff to see VolunTrack. While a published event is coming up, it shows at <a href="/events" target="_blank" rel="noopener noreferrer" className="underline">/events</a> and as a banner on the home and For schools pages. <b>Copy link</b> gives each event its own address (<code>/events?id=…</code>) for your emails and Eventbrite. Students can’t sign up for these.</p>
          )}
        </div>
        {!form && <button type="button" onClick={() => { setForm(empty(audience)); setMsg(null) }} className="btn-primary btn-sm inline-flex items-center gap-1"><Plus className="w-4 h-4" aria-hidden="true" /> Add event</button>}
      </div>

      {live && !form && (
        <p className="mt-3 text-sm text-emerald-500">Showing now: <b>{live.title}</b> · {whenText(live)}</p>
      )}

      {form && (
        <form onSubmit={save} className="mt-4 space-y-3">
          <div>
            <label className="label" htmlFor="sev-title">Event name</label>
            <input id="sev-title" className="input" value={form.title} onChange={set('title')} placeholder={orgs ? 'See VolunTrack for your organization' : 'See VolunTrack for your school'} maxLength={120} required />
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <div>
              <label className="label" htmlFor="sev-date">Date</label>
              <input id="sev-date" type="date" className="input" value={form.date} onChange={set('date')} required />
            </div>
            <div>
              <label className="label" htmlFor="sev-time">Start time</label>
              <input id="sev-time" type="time" className="input" value={form.time} onChange={set('time')} required />
            </div>
            <div>
              <label className="label" htmlFor="sev-tz">Time zone</label>
              <select id="sev-tz" className="input" value={form.timeZone} onChange={set('timeZone')}>
                {EVENT_TIME_ZONES.map((z) => <option key={z} value={z}>{ZONE_LABEL[z] || z}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="sev-len">Length (minutes)</label>
              <input id="sev-len" type="number" min="10" max="480" step="5" className="input" value={form.durationMinutes} onChange={set('durationMinutes')} required />
            </div>
          </div>
          <fieldset className="flex flex-wrap gap-4 text-sm">
            <legend className="label">Where</legend>
            <label className="inline-flex items-center gap-2"><input type="radio" name="sev-mode" checked={form.mode === 'online'} onChange={() => setForm({ ...form, mode: 'online' })} /> Online</label>
            <label className="inline-flex items-center gap-2"><input type="radio" name="sev-mode" checked={form.mode === 'in_person'} onChange={() => setForm({ ...form, mode: 'in_person' })} /> In person</label>
          </fieldset>
          {form.mode === 'in_person' && (
            <div>
              <label className="label" htmlFor="sev-place">Address</label>
              <input id="sev-place" className="input" value={form.place} onChange={set('place')} maxLength={300} required />
            </div>
          )}
          <div>
            <label className="label" htmlFor="sev-agenda">Agenda (one line each; start a line with a time like 0:05 to show it on the left)</label>
            <textarea id="sev-agenda" className="input font-mono text-sm" rows={6} value={form.agenda} onChange={set('agenda')} maxLength={1500} />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="sev-code">Event code (optional)</label>
              <input id="sev-code" className="input font-mono" value={form.offerCode} onChange={(e) => setForm({ ...form, offerCode: e.target.value.toUpperCase() })} maxLength={32} placeholder="GIVETUESDAY" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="sev-offer">What the code gives (optional)</label>
              <input id="sev-offer" className="input" value={form.offerText} onChange={set('offerText')} maxLength={300} placeholder="A one-month free trial and 20% off your first year." />
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="label">Sign-up</legend>
            <label className="flex items-start gap-2 text-sm"><input type="radio" name="sev-signup" className="mt-1" checked={form.signupInApp} onChange={() => setForm({ ...form, signupInApp: true })} /> <span><b>In VolunTrack</b>: people sign up on /events. In person, they get a ticket QR code and a check-in PIN; online, their own join page with a countdown. <b>Check-in</b> shows who came.</span></label>
            <label className="flex items-start gap-2 text-sm"><input type="radio" name="sev-signup" className="mt-1" checked={!form.signupInApp} onChange={() => setForm({ ...form, signupInApp: false })} /> <span><b>Outside link</b> (Eventbrite or similar)</span></label>
          </fieldset>
          {form.signupInApp ? (
            <>
            <div>
              <label className="label" htmlFor="sev-capacity">Spots (leave empty for no limit)</label>
              <input id="sev-capacity" className="input w-40" type="number" min={1} max={10000} value={form.capacity} onChange={set('capacity')} placeholder="No limit" />
              <p className="text-xs text-earth-400 mt-1">When it’s full, new sign-ups join a waitlist. If someone cancels, or you add spots, the next person gets the spot and their ticket by email.</p>
            </div>
            {form.mode === 'online' && (
              <div>
                <label className="label" htmlFor="sev-join">Meeting link (Zoom, Google Meet…). Never emailed: each person gets a join page that counts down and shows it 10 minutes before the start</label>
                <input id="sev-join" className="input" value={form.joinUrl} onChange={set('joinUrl')} maxLength={500} placeholder="https://zoom.us/j/…" required />
              </div>
            )}
            </>
          ) : (
            <div>
              <label className="label" htmlFor="sev-rsvp">RSVP link (Eventbrite or similar; leave empty until you have it)</label>
              <input id="sev-rsvp" className="input" value={form.rsvpUrl} onChange={set('rsvpUrl')} maxLength={500} placeholder="https://www.eventbrite.com/e/…" />
            </div>
          )}
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={form.published} onChange={set('published')} /> Show it on the site</label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary btn-sm">{busy ? 'Saving…' : form.id ? 'Save changes' : 'Add event'}</button>
            <button type="button" onClick={() => setForm(null)} className="btn-ghost btn-sm">Cancel</button>
          </div>
          <p className="text-xs text-earth-400">The event code itself is made under Event codes on the Events tab; type the same code here so the page shows it.</p>
        </form>
      )}

      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-3 text-sm ${msg.ok ? 'text-emerald-500' : 'text-amber-500'}`}>{msg.text}</p>}

      {!form && (
        events.length === 0 ? (
          <p className="mt-4 text-sm text-earth-400">No events yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-earth-200 dark:divide-white/10">
            {events.map((ev) => {
              const upcoming = isUpcoming(ev)
              return (
                <li key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{ev.title}</p>
                    <p className="text-xs text-earth-400">
                      {whenText(ev)} · {ev.durationMinutes} min · {ev.mode === 'online' ? 'Online' : ev.place}
                      {' · '}
                      <span className={!ev.published ? 'text-earth-500' : upcoming ? 'text-emerald-500' : 'text-earth-500'}>{!ev.published ? 'Hidden' : upcoming ? 'Coming up' : 'Over'}</span>
                      {!ev.signupInApp && !ev.rsvpUrl && upcoming && <span className="text-amber-500"> · No RSVP link yet</span>}
                      {ev.signupInApp && <> · {ev.signedUp || 0}{ev.capacity ? ` of ${ev.capacity}` : ''} signed up{ev.waitlisted ? <span className="text-amber-500"> · {ev.waitlisted} on the waitlist</span> : ''}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {ev.signupInApp && <Link to={`/events/checkin/${encodeURIComponent(ev.id)}`} className="btn-primary btn-sm inline-flex items-center gap-1" title="Opens the check-in page (best on a phone at the door)"><ScanLine className="w-3.5 h-3.5" aria-hidden="true" /> Check-in · {ev.checkedIn || 0}/{ev.signedUp || 0}</Link>}
                    <button type="button" onClick={() => setSlidesFor(ev)} className="btn-ghost btn-sm inline-flex items-center gap-1"><Presentation className="w-3.5 h-3.5" aria-hidden="true" /> Slides</button>
                    {ev.published && <a href={`/events?id=${encodeURIComponent(ev.id)}`} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm inline-flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> View</a>}
                    {ev.published && <button type="button" onClick={() => copyLink(ev)} className="btn-ghost btn-sm inline-flex items-center gap-1"><Link2 className="w-3.5 h-3.5" aria-hidden="true" /> {copied === ev.id ? 'Copied' : 'Copy link'}</button>}
                    <button type="button" onClick={() => edit(ev)} className="btn-ghost btn-sm inline-flex items-center gap-1"><Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit</button>
                    {confirmId === ev.id ? (
                      <div className="w-full sm:w-80 space-y-2 rounded-lg border border-red-400/40 p-3">
                        {ev.signupInApp && upcoming && (ev.signedUp || 0) + (ev.waitlisted || 0) > 0 && (
                          <>
                            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={notifyOnRemove} onChange={(e) => setNotifyOnRemove(e.target.checked)} /> <span>Email the {(ev.signedUp || 0) + (ev.waitlisted || 0)} {(ev.signedUp || 0) + (ev.waitlisted || 0) === 1 ? 'person' : 'people'} who signed up that it’s cancelled</span></label>
                            {notifyOnRemove && <textarea className="input text-sm" rows={2} maxLength={1000} placeholder="Add a note (optional), e.g. why, or a new date" value={removeNote} onChange={(e) => setRemoveNote(e.target.value)} />}
                          </>
                        )}
                        <div className="flex gap-2">
                          <button type="button" onClick={() => remove(ev.id)} disabled={busy} className="btn-sm bg-red-600 text-white hover:bg-red-700">Remove event</button>
                          <button type="button" onClick={() => setConfirmId(null)} className="btn-ghost btn-sm">Keep it</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => { setConfirmId(ev.id); setNotifyOnRemove(true); setRemoveNote('') }} className="btn-ghost btn-sm text-red-400 inline-flex items-center gap-1" aria-label={`Remove ${ev.title}`}><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )
      )}
      {slidesFor && (
        <Suspense fallback={null}>
          <EventSlidesPreview event={slidesFor} onClose={() => setSlidesFor(null)} />
        </Suspense>
      )}
    </Card>
  )
}
