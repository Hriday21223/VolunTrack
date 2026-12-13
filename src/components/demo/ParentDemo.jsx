import { useState } from 'react'
import { Link } from 'react-router-dom'
import { format, subDays, addDays } from 'date-fns'
import { ArrowRight, Bell, CalendarDays, CheckCircle2, Clock, Eye, MapPin } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ProgressRing from '@/components/ProgressRing.jsx'

// The parent view of /demo (#1463): two sample children's hours, goals and
// upcoming sign-ups, read only, like the real parent dashboard.

const DAY = (n) => format(subDays(new Date(), n), 'MMM d')
const AHEAD = (n) => format(addDays(new Date(), n), 'EEE, MMM d')

const KIDS = [
  {
    id: 'k1', name: 'Alex', school: 'Lincoln High School', goal: 40, goalName: 'NHS service hours',
    entries: [
      { what: 'Sorted food donations', place: 'Northside Food Bank', hours: 3, date: DAY(3), verified: true },
      { what: 'Read to kids at story time', place: 'Central Library', hours: 2, date: DAY(10), verified: false },
      { what: 'Park clean-up', place: 'Riverside Park', hours: 4, date: DAY(17), verified: true },
      { what: 'Tutored 6th graders in math', place: 'Lincoln Middle School', hours: 1.5, date: DAY(24), verified: true },
    ],
    earlier: 12,
    upcoming: [{ what: 'Holiday toy drive', place: 'Community Center', when: AHEAD(5), status: 'Approved' }],
  },
  {
    id: 'k2', name: 'Maya', school: 'Lincoln Middle School', goal: 20, goalName: 'Service learning hours',
    entries: [
      { what: 'Walked dogs', place: 'Happy Tails Animal Shelter', hours: 2, date: DAY(6), verified: true },
      { what: 'Planted trees', place: 'Riverside Park', hours: 3, date: DAY(20), verified: true },
    ],
    earlier: 4,
    upcoming: [{ what: 'Food bank packing shift', place: 'Northside Food Bank', when: AHEAD(9), status: 'On the waitlist' }],
  },
]

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export default function ParentDemo() {
  const [kidId, setKidId] = useState(KIDS[0].id)
  const kid = KIDS.find((k) => k.id === kidId)
  const total = kid.earlier + kid.entries.reduce((s, e) => s + e.hours, 0)

  return (
    <>
      <h2 className="mt-6 text-2xl md:text-3xl font-bold">Family dashboard <span className="text-base font-normal text-earth-500 dark:text-earth-400">(a sample parent)</span></h2>
      <p className="mt-1 text-sm text-earth-500 dark:text-earth-400 flex items-center gap-1"><Eye className="w-4 h-4" aria-hidden="true" /> You see your children’s hours. You can’t change them.</p>

      <div className="mt-4 flex gap-2" role="group" aria-label="Pick a child">
        {KIDS.map((k) => (
          <button key={k.id} type="button" onClick={() => setKidId(k.id)} aria-pressed={k.id === kidId} className={k.id === kidId ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>{k.name}</button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col items-center text-center">
          <p className="text-sm text-earth-500 dark:text-earth-400">{kid.name}’s {kid.goalName.toLowerCase()}</p>
          <ProgressRing className="mt-3" percent={total / kid.goal} size={150} label={`${fmt(total)}h`} sublabel={`of ${kid.goal}h`} />
          <p className="mt-3 text-sm">{kid.school}</p>
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="font-display font-semibold">Recent hours</h3>
          <ul className="mt-3 divide-y divide-earth-200 dark:divide-white/10">
            {kid.entries.map((e) => (
              <li key={e.what} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{e.what}</p>
                  <p className="text-xs text-earth-500 dark:text-earth-400 flex items-center gap-1"><MapPin className="w-3 h-3" aria-hidden="true" /> {e.place} · {e.date}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-semibold">{fmt(e.hours)}h</p>
                  {e.verified
                    ? <p className="text-xs text-brand-600 dark:text-brand-400 flex items-center gap-1 justify-end"><CheckCircle2 className="w-3 h-3" aria-hidden="true" /> Verified</p>
                    : <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1 justify-end"><Clock className="w-3 h-3" aria-hidden="true" /> Waiting</p>}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="font-display font-semibold flex items-center gap-2"><CalendarDays className="w-4 h-4 text-brand-500" aria-hidden="true" /> Coming up</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {kid.upcoming.map((u) => (
              <li key={u.what}><span className="font-medium">{u.what}</span> · {u.place}<br /><span className="text-xs text-earth-500 dark:text-earth-400">{u.when} · {u.status}</span></li>
            ))}
          </ul>
        </Card>
        <Card>
          <h3 className="font-display font-semibold flex items-center gap-2"><Bell className="w-4 h-4 text-brand-500" aria-hidden="true" /> Stay in the loop</h3>
          <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">Get a note when your child checks in or out of an event, and a weekly email of their hours. Students under 13 need your approval before their account works.</p>
        </Card>
      </div>

      <Card className="mt-8 text-center">
        <h2 className="text-xl font-bold">Parent accounts are free</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Make an account, then link each child with the link code from their Settings → Family.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/register/parent" className="btn-primary">Create a parent account <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
        </div>
      </Card>
    </>
  )
}
