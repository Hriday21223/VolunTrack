import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const REPORTS = [
  { key: 'pending', label: () => tr('Hours waiting for your approval') },
  { key: 'below', label: () => tr('Students below the hours requirement') },
  { key: 'seniors', label: () => tr('Seniors at risk of missing the graduation requirement') },
]
const DAYS = () => [tr('Sunday'), tr('Monday'), tr('Tuesday'), tr('Wednesday'), tr('Thursday'), tr('Friday'), tr('Saturday')]

// Scheduled report emails (#1870), switch `scheduled_reports`. The school's
// main account picks the reports, weekly or monthly, and the day (Setup →
// Requirements); a co-admin turns them on or off for themself (Settings) and
// gets only their own students. "Send me a sample now" emails only the
// signed-in adviser.
export default function ScheduledReportsCard() {
  const on = useFeature('scheduled_reports')
  const [data, setData] = useState(null)
  const [schedule, setSchedule] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    if (!on) return
    fetch(`${apiUrl}/scheduled-reports/settings`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setData(d); setSchedule(d.schedule) } })
      .catch(() => {})
  }, [on])

  const call = async (path, method, body) => {
    const res = await fetch(`${apiUrl}/scheduled-reports/${path}`, { method, headers: { 'Content-Type': 'application/json', ...auth() }, body: body ? JSON.stringify(body) : undefined })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || tr('Something went wrong.'))
    return d
  }
  const run = async (fn, done) => {
    setBusy(true); setMsg(''); setErr('')
    try { await fn(); setMsg(done) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  if (!on || !data || !schedule) return null
  const toggle = (key) => setSchedule((s) => ({ ...s, reports: s.reports.includes(key) ? s.reports.filter((r) => r !== key) : [...s.reports, key] }))
  const days = DAYS()
  const when = schedule.frequency === 'monthly'
    ? tr('On the first {day} of each month', { day: days[schedule.weekday] })
    : tr('Every {day}', { day: days[schedule.weekday] })

  return (
    <Card className="mt-4" data-testid="scheduled-reports">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Mail className="w-4 h-4 text-brand-600" aria-hidden="true" /> {tr('Scheduled report emails')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('An email to your school’s advisers on the day you pick, with the names of the students in each report. Co-advisers can turn it on for themselves and see only their own students.')}</p>
      {data.canEdit ? (
        <div className="space-y-3">
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium mb-1">{tr('Reports')}</legend>
            {REPORTS.map((r) => (
              <label key={r.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={schedule.reports.includes(r.key)} onChange={() => toggle(r.key)} disabled={busy} />
                {r.label()}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-2">
            <select className="input w-auto" value={schedule.frequency} onChange={(e) => setSchedule((s) => ({ ...s, frequency: e.target.value }))} disabled={busy} aria-label={tr('How often')}>
              <option value="weekly">{tr('Weekly')}</option>
              <option value="monthly">{tr('Monthly')}</option>
            </select>
            <select className="input w-auto" value={schedule.weekday} onChange={(e) => setSchedule((s) => ({ ...s, weekday: Number(e.target.value) }))} disabled={busy} aria-label={tr('Day')}>
              {days.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
            <button type="button" className="btn-primary btn-sm" disabled={busy} onClick={() => run(() => call('settings', 'PUT', schedule), schedule.reports.length ? tr('Saved. {when}.', { when }) : tr('Saved. No reports will be sent.'))}>
              {busy ? tr('Saving…') : tr('Save')}
            </button>
          </div>
          {schedule.reports.length > 0 && <p className="text-sm text-slate-500">{when}</p>}
        </div>
      ) : (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(data.optedIn)}
              disabled={busy}
              onChange={(e) => { const optIn = e.target.checked; run(async () => { await call('me', 'PUT', { optIn }); setData((d) => ({ ...d, optedIn: optIn })) }, tr('Saved.')) }}
            />
            {tr('Email me these reports')}
          </label>
          <p className="text-sm text-slate-500">
            {schedule.reports.length
              ? `${schedule.reports.map((k) => REPORTS.find((r) => r.key === k)?.label()).join(' · ')} — ${when}`
              : tr('Your school hasn’t picked any reports yet.')}
          </p>
          {data.scoped && <p className="text-sm text-slate-500">{tr('Only your own students are in your reports.')}</p>}
        </div>
      )}
      <div className="mt-3">
        <button type="button" className="btn-ghost btn-sm" disabled={busy} data-no-success onClick={() => run(() => call('sample', 'POST'), tr('Sent. Check your inbox.'))}>
          {tr('Send me a sample now')}
        </button>
      </div>
      {msg && <p className="text-sm text-brand-700 mt-2" role="status">{msg}</p>}
      {err && <p className="text-sm text-red-600 mt-2" role="alert">{err}</p>}
    </Card>
  )
}
