import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, subDays, parseISO } from 'date-fns'
import { ArrowRight, Award, CheckCircle2, Clock, Info, Lock, MapPin, Plus, Sparkles } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import ProgressRing from '@/components/ProgressRing.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { todayLocal } from '@/utils/date.js'
import { hoursPace } from '@/lib/freeTools.js'

// /demo (#1438): a sample student dashboard anyone can try before signing up.
// Everything lives in this page's state: nothing is saved, sent or stored on
// the device, and a reload starts over. English only, like the free tools.

const GOAL = 40
const DAY = (n) => format(subDays(new Date(), n), 'yyyy-MM-dd')

function nextMay31(today) {
  const [y, m] = today.split('-').map(Number)
  return `${m > 5 ? y + 1 : y}-05-31`
}

const SAMPLE = [
  { id: 's1', what: 'Sorted food donations', place: 'Northside Food Bank', hours: 3, date: DAY(3), status: 'verified', by: 'Ms. Ortiz' },
  { id: 's2', what: 'Read to kids at story time', place: 'Central Library', hours: 2, date: DAY(10), status: 'pending' },
  { id: 's3', what: 'Park clean-up', place: 'Riverside Park', hours: 4, date: DAY(17), status: 'verified', by: 'Mr. Chen' },
  { id: 's4', what: 'Tutored 6th graders in math', place: 'Lincoln Middle School', hours: 1.5, date: DAY(24), status: 'verified', by: 'Mrs. Patel' },
  { id: 's5', what: 'Walked dogs', place: 'Happy Tails Animal Shelter', hours: 2.5, date: DAY(31), status: 'verified', by: 'Sam (volunteer lead)' },
]

const BADGES = [
  { id: 'first', title: 'First hour', need: 1 },
  { id: 'ten', title: '10 hours', need: 10 },
  { id: 'twenty-five', title: '25 hours', need: 25 },
  { id: 'goal', title: 'Goal reached', need: GOAL },
]

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''))

export default function Demo() {
  useSeo({
    title: 'Try VolunTrack Free: Demo Student Dashboard',
    description: 'Try VolunTrack without an account. See a sample student dashboard with goal progress, weekly pace, supervisor-verified hours and badges, and log a practice entry.',
    path: '/demo',
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  const today = todayLocal()
  const deadline = nextMay31(today)
  const [entries, setEntries] = useState(SAMPLE)
  const [form, setForm] = useState({ what: '', place: '', hours: '2', date: today })
  const [error, setError] = useState('')
  const [justLogged, setJustLogged] = useState(null)

  const total = useMemo(() => entries.reduce((s, e) => s + e.hours, 0), [entries])
  const pace = hoursPace({ goal: GOAL, done: total, deadline, today })

  const submit = (e) => {
    e.preventDefault()
    const hours = Number(form.hours)
    if (!form.what.trim()) return setError('Say what you did, like “Sorted food donations”.')
    if (!(hours >= 0.25 && hours <= 24)) return setError('Hours must be between 0.25 and 24.')
    if (!form.date || form.date > today) return setError('Pick a date that isn’t in the future.')
    setError('')
    const before = BADGES.filter((b) => total >= b.need).length
    const entry = { id: `n${Date.now()}`, what: form.what.trim().slice(0, 80), place: form.place.trim().slice(0, 80) || 'Your place', hours, date: form.date, status: 'pending', mine: true }
    setEntries((list) => [entry, ...list].sort((a, b) => b.date.localeCompare(a.date)))
    const after = BADGES.filter((b) => total + hours >= b.need)
    setJustLogged({ hours, badge: after.length > before ? after[after.length - 1].title : null })
    setForm({ what: '', place: '', hours: '2', date: today })
  }

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to="/register/student" className="btn-primary hidden sm:inline-flex">Create free account</Link>
      </PublicHeader>

      <main className="max-w-5xl mx-auto px-4 md:px-8 pb-20">
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex items-start gap-2" role="note">
          <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>This is a demo with sample data. Try logging hours below: nothing you type is saved or sent, and reloading starts over.</span>
        </div>

        <h1 className="mt-6 text-2xl md:text-3xl font-bold">Hi, Alex 👋 <span className="text-base font-normal text-earth-500 dark:text-earth-400">(a sample student)</span></h1>

        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-1 flex flex-col items-center text-center">
            <p className="text-sm text-earth-500 dark:text-earth-400">NHS service hours goal</p>
            <ProgressRing className="mt-3" percent={total / GOAL} size={150} label={`${fmt(total)}h`} sublabel={`of ${GOAL}h`} />
            <p className="mt-3 text-2xl font-bold">{fmt(total)} of {GOAL} hours</p>
            {pace.status === 'ok' && (
              <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">{fmt(pace.left)} to go by {format(parseISO(deadline), 'MMM d')} · about <strong>{fmt(pace.perWeek)} hours a week</strong></p>
            )}
            {pace.status === 'done' && <p className="mt-1 text-sm font-semibold text-brand-600 dark:text-brand-400">Goal reached! 🎉</p>}
          </Card>

          <Card className="lg:col-span-2">
            <h2 className="font-display font-semibold flex items-center gap-2"><Plus className="w-4 h-4 text-brand-500" aria-hidden="true" /> Try it: log some hours</h2>
            <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={submit} noValidate>
              <label className="block text-sm sm:col-span-2">
                <span className="font-medium">What did you do?</span>
                <input className="input mt-1" maxLength={80} placeholder="Sorted food donations" value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value })} />
              </label>
              <label className="block text-sm">
                <span className="font-medium">Where?</span>
                <input className="input mt-1" maxLength={80} placeholder="Northside Food Bank" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="font-medium">Hours</span>
                  <input className="input mt-1" type="number" inputMode="decimal" min="0.25" max="24" step="0.25" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
                </label>
                <label className="block text-sm">
                  <span className="font-medium">Date</span>
                  <input className="input mt-1" type="date" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                </label>
              </div>
              {error && <p className="text-sm text-red-500 sm:col-span-2" role="alert">{error}</p>}
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <button type="submit" className="btn-primary">Log hours</button>
                <span className="text-xs text-earth-500 dark:text-earth-400">In the real app this takes about a minute, and you can add a supervisor and a photo of your proof.</span>
              </div>
            </form>
            {justLogged && (
              <div className="mt-3 rounded-lg bg-brand-500/10 border border-brand-500/30 p-3 text-sm" aria-live="polite">
                <p className="font-medium flex items-center gap-2"><Sparkles className="w-4 h-4 text-brand-500" aria-hidden="true" /> Logged {fmt(justLogged.hours)} hours.{justLogged.badge ? ` You earned the “${justLogged.badge}” badge!` : ''}</p>
                <p className="mt-1 text-earth-600 dark:text-earth-300">In the real app, your supervisor would get an email to confirm these hours, with no account needed. They show as waiting until then.</p>
              </div>
            )}
          </Card>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <h2 className="font-display font-semibold">Recent activity</h2>
            <ul className="mt-3 divide-y divide-earth-200 dark:divide-white/10">
              {entries.map((e) => (
                <li key={e.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{e.what}</p>
                    <p className="text-xs text-earth-500 dark:text-earth-400 flex items-center gap-1"><MapPin className="w-3 h-3" aria-hidden="true" /> {e.place} · {format(parseISO(e.date), 'MMM d')}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold">{fmt(e.hours)}h</p>
                    {e.status === 'verified'
                      ? <p className="text-xs text-brand-600 dark:text-brand-400 flex items-center gap-1 justify-end"><CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Verified by {e.by}</p>
                      : <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 justify-end"><Clock className="w-3 h-3" aria-hidden="true" /> Waiting for supervisor</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2 className="font-display font-semibold">Badges</h2>
            <ul className="mt-3 space-y-2">
              {BADGES.map((b) => {
                const earned = total >= b.need
                return (
                  <li key={b.id} className={`flex items-center gap-2 text-sm ${earned ? '' : 'text-earth-400 dark:text-earth-500'}`}>
                    {earned ? <Award className="w-5 h-5 text-yellow-500" aria-hidden="true" /> : <Lock className="w-5 h-5" aria-hidden="true" />}
                    <span className="font-medium">{b.title}</span>
                    {!earned && <span className="text-xs">({fmt(b.need - total)}h to go)</span>}
                  </li>
                )
              })}
            </ul>
            <p className="mt-3 text-xs text-earth-500 dark:text-earth-400">The real app has more: streaks, a weekly goal, certificates, a year in review and a report for your school.</p>
          </Card>
        </div>

        <Card className="mt-8 text-center">
          <h2 className="text-xl font-bold">Like it? Your own account is free</h2>
          <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Set your real goal, log your hours, get them confirmed and download a report when your school, NHS or a scholarship asks.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link to="/register/student" className="btn-primary">Create my free account <ArrowRight className="w-4 h-4" /></Link>
            <Link to="/for-schools" className="btn-secondary">I’m an adviser or teacher</Link>
          </div>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
