import { useState } from 'react'
import { Link } from 'react-router-dom'
import { format, addDays } from 'date-fns'
import { ArrowRight, Check, CheckCircle2, Clock, MapPin, PenLine, QrCode, UserCheck, Users } from 'lucide-react'
import Card from '@/components/Card.jsx'

// The event host view of /demo (#1463): a sample event with sign-ups to
// approve, a waitlist and check-in. Changes stay in this page's state.

const SPOTS = 4
const WHEN = format(addDays(new Date(), 4), 'EEEE, MMM d')

const START = [
  { id: 'v1', name: 'Alex R.', status: 'approved', guests: 0 },
  { id: 'v2', name: 'Jordan L.', status: 'approved', guests: 1 },
  { id: 'v3', name: 'Priya S.', status: 'pending', guests: 0 },
  { id: 'v4', name: 'Marcus B.', status: 'waitlisted', guests: 0 },
  { id: 'v5', name: 'Sofia G.', status: 'waitlisted', guests: 0 },
]

const spotsUsed = (list) => list.filter((v) => v.status === 'approved' || v.status === 'pending').reduce((s, v) => s + 1 + v.guests, 0)

export default function HostDemo() {
  const [people, setPeople] = useState(START)
  const [checkedIn, setCheckedIn] = useState({})
  const [signed, setSigned] = useState(false)
  const used = spotsUsed(people)

  const set = (id, status) => setPeople((list) => {
    let next = list.map((v) => (v.id === id ? { ...v, status } : v))
    // A spot that opens goes to the earliest person waiting, like the real app.
    for (const w of next.filter((v) => v.status === 'waitlisted')) {
      if (spotsUsed(next) + 1 + w.guests <= SPOTS) next = next.map((v) => (v.id === w.id ? { ...v, status: 'pending' } : v))
    }
    return next
  })

  const active = people.filter((v) => v.status === 'approved' || v.status === 'pending')
  const waiting = people.filter((v) => v.status === 'waitlisted')
  const approved = people.filter((v) => v.status === 'approved')
  const inCount = approved.filter((v) => checkedIn[v.id]).length

  return (
    <>
      <h2 className="mt-6 text-2xl md:text-3xl font-bold">Your event <span className="text-base font-normal text-earth-500 dark:text-earth-400">(a sample host)</span></h2>
      <Card className="mt-4">
        <p className="text-lg font-semibold">Holiday toy drive sorting</p>
        <p className="text-sm text-earth-500 dark:text-earth-400 flex items-center gap-1"><MapPin className="w-4 h-4" aria-hidden="true" /> Community Center · {WHEN}, 10:00 AM – 1:00 PM</p>
        <p className="mt-2 text-sm flex items-center gap-1"><Users className="w-4 h-4" aria-hidden="true" /> {used} of {SPOTS} spots taken{waiting.length ? ` · ${waiting.length} on the waitlist` : ''}</p>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="font-display font-semibold">Try it: sign-ups</h3>
          <ul className="mt-3 space-y-2">
            {active.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{v.name}{v.guests ? ` + ${v.guests} guest` : ''} <span className={`text-xs ${v.status === 'approved' ? 'text-brand-600 dark:text-brand-400' : 'text-amber-600 dark:text-amber-400'}`}>{v.status === 'approved' ? 'Approved' : 'Waiting for you'}</span></span>
                <span className="flex gap-2">
                  {v.status === 'pending' && <button type="button" className="btn-primary btn-sm" onClick={() => set(v.id, 'approved')}><Check className="w-4 h-4" aria-hidden="true" /> Approve</button>}
                  <button type="button" className="btn-ghost btn-sm" onClick={() => set(v.id, 'removed')}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
          {waiting.length > 0 && (
            <>
              <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-earth-500 dark:text-earth-400">Waitlist</p>
              <ul className="mt-1 space-y-1 text-sm">{waiting.map((v, i) => <li key={v.id}>{i + 1}. {v.name}</li>)}</ul>
              <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">Remove someone and the first person waiting moves up, and gets an email.</p>
            </>
          )}
        </Card>

        <Card>
          <h3 className="font-display font-semibold flex items-center gap-2"><QrCode className="w-4 h-4 text-brand-500" aria-hidden="true" /> On the day: check-in</h3>
          <p className="mt-1 text-xs text-earth-500 dark:text-earth-400">In the real app volunteers scan your QR code, or you tap their names here.</p>
          <ul className="mt-3 space-y-2">
            {approved.map((v) => (
              <li key={v.id} className="flex items-center justify-between text-sm">
                <span>{v.name}</span>
                <button type="button" className={checkedIn[v.id] ? 'btn-secondary btn-sm' : 'btn-ghost btn-sm'} onClick={() => setCheckedIn((c) => ({ ...c, [v.id]: !c[v.id] }))} aria-pressed={!!checkedIn[v.id]}>
                  {checkedIn[v.id] ? <><UserCheck className="w-4 h-4" aria-hidden="true" /> Here</> : 'Check in'}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-4 border-t border-earth-200 dark:border-white/10 pt-3">
            {signed
              ? <p className="text-sm text-brand-600 dark:text-brand-400 flex items-center gap-1"><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Signed 3 hours for {inCount} volunteer{inCount === 1 ? '' : 's'}. Their schools see the hours as verified.</p>
              : (
                <button type="button" className="btn-primary btn-sm" disabled={inCount === 0} onClick={() => setSigned(true)}>
                  <PenLine className="w-4 h-4" aria-hidden="true" /> Sign hours for everyone who came
                </button>
              )}
            {!signed && inCount === 0 && <p className="mt-1 text-xs text-earth-500 dark:text-earth-400 flex items-center gap-1"><Clock className="w-3 h-3" aria-hidden="true" /> Check someone in first.</p>}
          </div>
        </Card>
      </div>

      <Card className="mt-8 text-center">
        <h2 className="text-xl font-bold">Hosting volunteers is free</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Post an event with spots and shifts, and students nearby find it, sign up and get their hours signed by you.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/register/organizer" className="btn-primary">Create a host account <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
        </div>
      </Card>
    </>
  )
}
