import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, CreditCard, Users, Building2, ShieldCheck, Check, MapPin, Video } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useQueryParam, useSetQuery } from '@/lib/useQueryParam.js'
import { fmtDate, fmtDateTime, fmtClock, todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// District tools for organization accounts (#1799): the plan on the Billing
// tab, the district calendar, the cross-school sign-up roster, the
// organization's profile and what each kind of account on the team can do.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
async function getJson(path) {
  const res = await fetch(`${apiUrl}${path}`, { headers: authHeaders() })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Something went wrong.'))
  return data
}
const money = (n) => `$${Number(n).toFixed(2)}`

// ---------------------------------------------------------------- Billing

export function OrgPlanCard({ className = '' }) {
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    getJson('/invoices/plan').then((d) => setPlan(d.plan)).catch((e) => setError(e.message))
  }, [])
  if (error) return <Card className={className}><p className="text-sm text-red-500" role="alert">{error}</p></Card>
  if (!plan) return null
  const per = plan.period === 'yearly' ? tr('per year') : plan.period === 'monthly' ? tr('per month') : ''
  const statusText = plan.status === 'trial' ? tr('Free trial') : plan.status === 'paid' ? tr('Paid') : tr('Not paid yet')
  const statusClass = plan.status === 'unpaid' ? 'bg-amber-500/20 text-amber-600' : 'bg-emerald-500/20 text-emerald-600'
  return (
    <Card className={className} data-testid="org-plan">
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="font-semibold text-sm flex items-center gap-2"><CreditCard className="w-4 h-4 text-brand-600" />{' '}{tr('Your plan')}</h3>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusClass}`}>{statusText}</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-earth-500">{tr('Schools')}</dt>
          <dd className="font-medium">{plan.schools}</dd>
        </div>
        <div>
          <dt className="text-xs text-earth-500">{plan.perSchool ? tr('Price per school') : tr('Price')}</dt>
          <dd className="font-medium">{plan.priced ? `${money(plan.price)} ${per}` : tr('Not set yet')}</dd>
        </div>
        {plan.priced && (
          <div>
            <dt className="text-xs text-earth-500">{tr('Total')}</dt>
            <dd className="font-medium">
              {money(plan.total)} {per}
              {plan.perSchool && <span className="block text-xs text-earth-500 font-normal">{tr('{n} schools × {price}', { n: plan.schools, price: money(plan.price) })}</span>}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-earth-500">{plan.status === 'trial' ? tr('Trial ends') : plan.renewalStopped ? tr('Paid through') : tr('Renews on')}</dt>
          <dd className="font-medium">
            {plan.status === 'trial' ? fmtDate(String(plan.trialEndsAt).slice(0, 10)) : plan.renewsOn ? fmtDate(plan.renewsOn) : '—'}
            {plan.renewalStopped && <span className="block text-xs text-amber-600 font-normal">{tr('Stopped renewing')}</span>}
          </dd>
        </div>
      </dl>
      {!plan.priced && <p className="text-xs text-earth-500 mt-3">{tr('We set your price when we send your first invoice. Questions about your plan? Contact us.')}</p>}
      {plan.perSchool && <p className="text-xs text-earth-500 mt-3">{tr('Your price is per school, so adding a school adds one more to your next invoice.')}</p>}
    </Card>
  )
}

// ---------------------------------------------------------------- Calendar

function monthShift(month, by) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
function monthTitle(month) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function OrgCalendar() {
  const [month, setMonth] = useQueryParam('month', '')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    getJson(`/organization/calendar${month ? `?month=${encodeURIComponent(month)}` : ''}`).then(setData).catch((e) => setError(e.message))
  }, [month])
  useEffect(() => { load() }, [load])
  const shown = data?.month || month || todayLocal().slice(0, 7)
  const byDay = {}
  for (const e of data?.events || []) (byDay[e.date] ||= []).push(e)
  const days = Object.keys(byDay).sort()
  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-1">
        <h2 className="text-lg font-semibold flex items-center gap-2"><CalendarDays className="w-5 h-5 text-brand-600" />{' '}{monthTitle(shown)}</h2>
        <div className="flex gap-1">
          <button type="button" className="btn-ghost btn-sm" aria-label={tr('Previous month')} onClick={() => setMonth(monthShift(shown, -1))}><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setMonth('')}>{tr('Today')}</button>
          <button type="button" className="btn-ghost btn-sm" aria-label={tr('Next month')} onClick={() => setMonth(monthShift(shown, 1))}><ChevronRight className="w-4 h-4" /></button>
        </div>
      </div>
      <p className="text-sm text-earth-500 mb-4">{tr('Events your organization, your schools’ advisers and your partners posted, with how many of your students signed up.')}</p>
      {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
      {!data && !error && <p className="text-center text-earth-400 py-6">{tr('Loading…')}</p>}
      {data && days.length === 0 && <p className="text-center text-earth-500 py-6">{tr('No events this month.')}</p>}
      <div className="space-y-4">
        {days.map((d) => (
          <div key={d}>
            <p className={`text-xs font-semibold uppercase tracking-wide mb-1 ${d === data.today ? 'text-brand-600' : 'text-earth-500'}`}>{fmtDate(d)}{d === data.today ? ` · ${tr('Today')}` : ''}</p>
            <div className="space-y-2">
              {byDay[d].map((e) => (
                <div key={e.id} className="p-3 rounded-xl bg-earth-500/5 text-sm" data-testid="org-calendar-event">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`font-medium ${e.cancelled ? 'line-through text-earth-400' : ''}`}>{e.title}</p>
                      <p className="text-xs text-earth-500 mt-0.5">
                        {e.time ? `${fmtClock(e.time)} · ` : ''}
                        {e.is_online ? <><Video className="w-3 h-3 inline mr-0.5" />{tr('Online')}</> : <><MapPin className="w-3 h-3 inline mr-0.5" />{e.location}</>}
                      </p>
                      <p className="text-xs text-earth-500 mt-0.5">
                        {e.from_org ? tr('Posted by your organization') : e.school_name ? tr('Posted by {school}', { school: e.school_name }) : tr('Posted by {name}', { name: e.creator_name || tr('a partner') })}
                      </p>
                    </div>
                    <div className="text-right shrink-0 text-xs">
                      {e.cancelled ? <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-500 font-medium">{tr('Cancelled')}</span> : (
                        <>
                          <p className="font-medium">{tr('{n} of {total} spots taken', { n: e.signed_up, total: e.slots_total })}</p>
                          <p className="text-earth-500">{tr('{n} of your students', { n: e.our_students })}</p>
                          {e.checked_in > 0 && <p className="text-emerald-600">{tr('{n} checked in', { n: e.checked_in })}</p>}
                          {e.our_students > 0 && <Link className="text-brand-600 hover:underline" to={`/organization/dashboard/roster?task=${encodeURIComponent(e.id)}&from=${e.date}&to=${e.date}`}>{tr('See who')}</Link>}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- Roster

const STATE_CLASS = {
  checked_out: 'bg-emerald-500/15 text-emerald-600',
  checked_in: 'bg-emerald-500/15 text-emerald-600',
  absent: 'bg-red-500/10 text-red-500',
  excused: 'bg-earth-500/15 text-earth-500',
  approved: 'bg-brand-500/15 text-brand-700 dark:text-brand-300',
  waitlisted: 'bg-blue-500/10 text-blue-500',
  declined: 'bg-red-500/10 text-red-500',
  pending: 'bg-amber-500/15 text-amber-600',
}
const stateText = (s) => ({
  checked_out: tr('Checked out'), checked_in: tr('Checked in'), absent: tr('Absent'), excused: tr('Excused'),
  approved: tr('Approved'), waitlisted: tr('Waitlisted'), declined: tr('Declined'), pending: tr('Pending'),
}[s] || s)

export function OrgRoster({ schools = [] }) {
  const [from] = useQueryParam('from', '')
  const [to] = useQueryParam('to', '')
  const [school] = useQueryParam('school', '')
  const [task] = useQueryParam('task', '')
  const setQuery = useSetQuery()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const q = new URLSearchParams()
    if (from) q.set('from', from)
    if (to) q.set('to', to)
    if (school) q.set('school', school)
    if (task) q.set('task', task)
    setError('')
    getJson(`/organization/roster?${q}`).then(setData).catch((e) => setError(e.message))
  }, [from, to, school, task])
  const rows = data?.signups || []
  const counts = rows.reduce((acc, r) => { acc[r.state] = (acc[r.state] || 0) + 1; return acc }, {})
  const inCount = (counts.checked_in || 0) + (counts.checked_out || 0)
  return (
    <Card>
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Users className="w-5 h-5 text-brand-600" />{' '}{tr('Sign-ups and check-ins')}</h2>
      <p className="text-sm text-earth-500 mb-4">{tr('Your students’ sign-ups for any event, across all your schools. Names and schools only; emails stay private.')}</p>
      <div className="flex flex-wrap gap-2 items-end mb-4">
        <label className="text-xs text-earth-500">{tr('From')}
          <input type="date" className="input mt-1" value={data?.from || from} onChange={(e) => setQuery({ from: e.target.value, task: '' })} />
        </label>
        <label className="text-xs text-earth-500">{tr('To')}
          <input type="date" className="input mt-1" value={data?.to || to} onChange={(e) => setQuery({ to: e.target.value, task: '' })} />
        </label>
        <label className="text-xs text-earth-500">{tr('School')}
          <select className="input mt-1" value={school} onChange={(e) => setQuery({ school: e.target.value })}>
            <option value="">{tr('All schools')}</option>
            {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {task && <button type="button" className="btn-ghost btn-sm" onClick={() => setQuery({ task: '' })}>{tr('Show every event')}</button>}
      </div>
      {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
      {!data && !error && <p className="text-center text-earth-400 py-6">{tr('Loading…')}</p>}
      {data && rows.length === 0 && <p className="text-center text-earth-500 py-6">{tr('None of your students signed up for an event in these dates.')}</p>}
      {rows.length > 0 && (
        <>
          <p className="text-xs text-earth-500 mb-2" data-testid="org-roster-summary">
            {tr('{n} sign-ups', { n: rows.length })} · {tr('{n} approved', { n: counts.approved || 0 })} · {tr('{n} pending', { n: counts.pending || 0 })} · {tr('{n} checked in', { n: inCount })}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-earth-500">
                  <th className="py-1 pr-3">{tr('Event')}</th>
                  <th className="py-1 pr-3">{tr('Student')}</th>
                  <th className="py-1 pr-3">{tr('School')}</th>
                  <th className="py-1">{tr('Status')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-earth-200 dark:border-white/10">
                    <td className="py-2 pr-3"><span className="font-medium">{r.title}</span><span className="block text-xs text-earth-500">{fmtDate(r.date)}{r.time ? ` · ${fmtClock(r.time)}` : ''}</span></td>
                    <td className="py-2 pr-3">{r.student}</td>
                    <td className="py-2 pr-3">{r.school}</td>
                    <td className="py-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATE_CLASS[r.state] || ''}`}>{stateText(r.state)}</span>
                      {r.checkedInAt && <span className="block text-xs text-earth-500 mt-0.5">{fmtDateTime(r.checkedInAt)}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.truncated && <p className="text-xs text-earth-500 mt-2">{tr('Showing the first 1,000. Pick fewer dates or one school to see the rest.')}</p>}
        </>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------- Profile

export function OrgProfileCard() {
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    getJson('/organization/profile').then((d) => { setSaved(d.profile); setForm(d.profile) }).catch((e) => setError(e.message))
  }, [])
  if (!form) return error ? <Card><p className="text-sm text-red-500" role="alert">{error}</p></Card> : null
  const set = (k) => (e) => { setMsg(''); setForm({ ...form, [k]: e.target.value }) }
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError(''); setMsg('')
    try {
      const res = await fetch(`${apiUrl}/organization/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ name: form.name, about: form.about, website: form.website, phone: form.phone, address: form.address }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not save.'))
      setSaved(data.profile); setForm(data.profile); setMsg(tr('Saved'))
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const changed = ['name', 'about', 'website', 'phone', 'address'].some((k) => (form[k] || '') !== (saved[k] || ''))
  return (
    <Card>
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Building2 className="w-5 h-5 text-brand-600" />{' '}{tr('District profile')}</h2>
      <p className="text-sm text-earth-500 mb-4">{tr('How your organization appears to your schools and on its invoices.')}</p>
      <form onSubmit={save} className="space-y-3">
        <label className="block text-sm">{tr('Organization name')}
          <input className="input mt-1" value={form.name} maxLength={120} onChange={set('name')} required />
        </label>
        <label className="block text-sm">{tr('About')}
          <textarea className="input mt-1" rows={3} value={form.about} maxLength={1000} onChange={set('about')} placeholder={tr('What your organization does, in a sentence or two.')} />
        </label>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block text-sm">{tr('Website')}
            <input className="input mt-1" type="url" value={form.website} placeholder="https://" onChange={set('website')} />
          </label>
          <label className="block text-sm">{tr('Phone')}
            <input className="input mt-1" type="tel" value={form.phone} maxLength={40} onChange={set('phone')} />
          </label>
        </div>
        <label className="block text-sm">{tr('Address')}
          <input className="input mt-1" value={form.address} maxLength={300} onChange={set('address')} />
        </label>
        <dl className="grid sm:grid-cols-2 gap-3 text-sm pt-1">
          <div><dt className="text-xs text-earth-500">{tr('Billing email')}</dt><dd>{form.contactEmail || '—'}</dd></div>
          <div><dt className="text-xs text-earth-500">{tr('Customer ID')}</dt><dd className="font-mono">{form.accountCode || '—'}</dd></div>
        </dl>
        <p className="text-xs text-earth-500">{tr('To change your billing email, contact us.')}</p>
        {error && <p className="text-sm text-red-500" role="alert">{error}</p>}
        <div className="flex items-center gap-3">
          <button className="btn-primary btn-sm" disabled={busy || !changed || !form.name.trim()}>{busy ? tr('Saving…') : tr('Save')}</button>
          {msg && <span className="text-sm text-emerald-600 flex items-center gap-1"><Check className="w-4 h-4" />{msg}</span>}
        </div>
      </form>
    </Card>
  )
}

// ---------------------------------------------------------------- Team

const TEAM_ROLES = () => [
  {
    who: tr('District account (you)'),
    can: [
      tr('Add schools, hand a school to a new principal, and hand over the district account'),
      tr('Set requirements, partners and announcements for every school'),
      tr('See hours, sign-ups and reports across all your schools (counts and names, never students’ emails)'),
      tr('Pay invoices and manage your plan'),
    ],
    cannot: tr('Approve a student’s hours or change a school’s students. Each school does that itself.'),
  },
  {
    who: tr('School main account (principal or adviser)'),
    can: [
      tr('Manage its own students, school helpers, hours and documents'),
      tr('Post events for its students and check them in'),
    ],
    cannot: tr('See other schools in your organization or pay for itself. Your organization’s plan covers it.'),
  },
  {
    who: tr('School helper'),
    can: [
      tr('Review hours and help run events for the students the main account gives them'),
    ],
    cannot: tr('Change billing, school helpers or the school’s settings.'),
  },
  {
    who: tr('Students'),
    can: [tr('Log hours, sign up for events and see their own record')],
    cannot: tr('See anyone else’s hours.'),
  },
]

export function OrgTeamPermissions() {
  return (
    <Card>
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-brand-600" />{' '}{tr('Who can do what')}</h2>
      <p className="text-sm text-earth-500 mb-4">{tr('Your organization has one main login. Each school keeps its own accounts, so day-to-day work stays with the people who know the students.')}</p>
      <div className="space-y-3">
        {TEAM_ROLES().map((r) => (
          <div key={r.who} className="p-3 rounded-xl bg-earth-500/5 text-sm">
            <p className="font-medium mb-1">{r.who}</p>
            <ul className="list-disc ml-5 space-y-0.5 text-earth-600 dark:text-earth-300">
              {r.can.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <p className="text-xs text-earth-500 mt-1">{tr('Can’t:')}{' '}{r.cannot}</p>
          </div>
        ))}
      </div>
    </Card>
  )
}
