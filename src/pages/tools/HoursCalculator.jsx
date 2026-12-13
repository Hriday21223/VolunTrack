import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Calculator } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { todayLocal } from '@/utils/date.js'
import { COMMON_GOALS, hoursPace, paceAdvice } from '@/lib/freeTools.js'
import { toolJsonLd } from '@/lib/toolSeo.js'
import ToolShell from './ToolShell.jsx'

const PATH = '/tools/volunteer-hours-calculator'
const TITLE = 'Volunteer Hours Calculator: How Many Hours a Week Do You Need?'
const DESCRIPTION = 'Free volunteer hours calculator for students. Enter your goal, the hours you have and your deadline to see how many hours a week you need for NHS, graduation or a scholarship.'

// The next May 31 (a common end-of-year deadline), as the starting value.
function defaultDeadline(today) {
  const [y, m, d] = today.split('-').map(Number)
  const year = m > 5 || (m === 5 && d > 31) ? y + 1 : y
  return `${year}-05-31`
}

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export default function HoursCalculator() {
  useSeo({ title: TITLE, description: DESCRIPTION, path: PATH, jsonLd: toolJsonLd({ name: 'Volunteer Hours Calculator', description: DESCRIPTION, path: PATH }) })
  const today = todayLocal()
  const [goal, setGoal] = useState('40')
  const [done, setDone] = useState('0')
  const [deadline, setDeadline] = useState(() => defaultDeadline(today))
  const [preset, setPreset] = useState('')
  const r = useMemo(() => hoursPace({ goal, done, deadline, today }), [goal, done, deadline, today])

  return (
    <ToolShell>
      <section className="pt-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Free tool</p>
        <h1 className="mt-3 text-3xl md:text-4xl font-bold leading-tight">Volunteer hours calculator</h1>
        <p className="mt-3 text-earth-500 dark:text-earth-400">Find out how many hours a week you need to reach your goal by your deadline. No account needed.</p>
      </section>

      <Card className="mt-8">
        <label className="block text-sm mb-4">
          <span className="font-medium">Start from a common goal (optional)</span>
          <select
            className="input mt-1"
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value)
              const g = COMMON_GOALS.find((x) => x.id === e.target.value)
              if (g) setGoal(String(g.hours))
            }}
          >
            <option value="">My own number</option>
            {COMMON_GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
          <label className="block text-sm">
            <span className="font-medium">Hours you need</span>
            <input className="input mt-1" type="number" inputMode="decimal" min="1" step="0.5" value={goal} onChange={(e) => { setGoal(e.target.value); setPreset('') }} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Hours you have</span>
            <input className="input mt-1" type="number" inputMode="decimal" min="0" step="0.5" value={done} onChange={(e) => setDone(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Deadline</span>
            <input className="input mt-1" type="date" min={today} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>
        </form>

        <div className="mt-6 rounded-xl bg-brand-500/10 border border-brand-500/30 p-4" aria-live="polite">
          {r.status === 'invalid' && <p className="text-sm">Enter the hours you need, the hours you have and a deadline.</p>}
          {r.status === 'done' && <p className="font-semibold">You’ve already reached your goal. Nice work!</p>}
          {r.status === 'past' && <p className="text-sm">That deadline has passed. Pick a later date to see your pace.</p>}
          {r.status === 'ok' && (
            <>
              <p className="flex items-center gap-2 text-sm text-earth-500 dark:text-earth-400"><Calculator className="w-4 h-4" aria-hidden="true" /> {fmt(r.left)} hours to go in {r.days} days ({fmt(r.weeks)} weeks)</p>
              <p className="mt-2 text-3xl font-bold">{fmt(r.perWeek)} hours a week</p>
              <p className="mt-1 text-sm">That’s about {fmt(r.perMonth)} hours a month. {paceAdvice(r.perWeek)}</p>
            </>
          )}
        </div>
      </Card>

      <Card className="mt-6 text-center">
        <h2 className="text-xl font-bold">Keep your pace without the math</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">VolunTrack is a free volunteer hour tracker. Set your goal and deadline once, log each shift in about a minute, and your dashboard shows the pace you need as you go. Supervisors can confirm your hours by email.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/register/student" className="btn-primary inline-flex">Track my hours free <ArrowRight className="w-4 h-4" /></Link>
          <Link to="/demo" className="btn-ghost inline-flex">Try the demo first</Link>
        </div>
      </Card>

      <section className="mt-10 text-sm text-earth-500 dark:text-earth-400 space-y-3">
        <h2 className="text-lg font-semibold text-earth-900 dark:text-earth-100">How the calculator works</h2>
        <p>It takes the hours you still need and spreads them evenly over the days left, counting the deadline day. A month is counted as about 30 days. Round up a little: shifts get cancelled, and some hours may not be approved.</p>
        <p>
          Not sure what your goal is? Read <Link to="/guides/how-many-volunteer-hours" className="text-brand-600 dark:text-brand-400 hover:underline">how many volunteer hours you need</Link>, see <Link to="/guides/volunteer-hour-requirements-by-state" className="text-brand-600 dark:text-brand-400 hover:underline">requirements by state</Link>, or check your level with the <Link to="/tools/pvsa-checker" className="text-brand-600 dark:text-brand-400 hover:underline">President’s Volunteer Service Award checker</Link>.
        </p>
      </section>
    </ToolShell>
  )
}
