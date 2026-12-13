import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format, subDays } from 'date-fns'
import { AlertTriangle, ArrowRight, Check, FileSpreadsheet, QrCode, Undo2, X } from 'lucide-react'
import Card from '@/components/Card.jsx'

// The club adviser view of /demo (#1463): a sample NHS chapter with members'
// totals against the requirement and a few entries to check. Approving or
// sending back changes only this page's state.

const GOAL = 40
const DAY = (n) => format(subDays(new Date(), n), 'MMM d')

const MEMBERS = [
  { id: 'm1', name: 'Alex Rivera', grade: '11th', hours: 32 },
  { id: 'm2', name: 'Jordan Lee', grade: '12th', hours: 41.5 },
  { id: 'm3', name: 'Priya Shah', grade: '11th', hours: 18 },
  { id: 'm4', name: 'Marcus Brown', grade: '10th', hours: 7 },
  { id: 'm5', name: 'Sofia Garcia', grade: '12th', hours: 26 },
  { id: 'm6', name: 'Ethan Kim', grade: '10th', hours: 12.5 },
]

const TO_CHECK = [
  { id: 'c1', member: 'm3', what: 'Food drive sorting', place: 'Northside Food Bank', hours: 3, date: DAY(2), note: 'No supervisor email added' },
  { id: 'c2', member: 'm4', what: 'Tutoring after school', place: 'Lincoln Middle School', hours: 2, date: DAY(4), note: 'Supervisor didn’t answer in 7 days' },
  { id: 'c3', member: 'm6', what: 'Beach clean-up', place: 'Not on your approved places', hours: 4, date: DAY(6), note: 'Place isn’t on your list' },
]

const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export default function AdviserDemo() {
  const [hours, setHours] = useState(() => Object.fromEntries(MEMBERS.map((m) => [m.id, m.hours])))
  const [queue, setQueue] = useState(TO_CHECK)
  const [done, setDone] = useState([])
  const [behindOnly, setBehindOnly] = useState(false)

  const rows = useMemo(() => MEMBERS
    .map((m) => ({ ...m, hours: hours[m.id] }))
    .filter((m) => !behindOnly || m.hours < GOAL)
    .sort((a, b) => a.hours - b.hours), [hours, behindOnly])
  const met = MEMBERS.filter((m) => hours[m.id] >= GOAL).length

  const decide = (item, approved) => {
    setQueue((q) => q.filter((x) => x.id !== item.id))
    if (approved) setHours((h) => ({ ...h, [item.member]: h[item.member] + item.hours }))
    setDone((d) => [{ ...item, approved }, ...d])
  }
  const undo = (item) => {
    setDone((d) => d.filter((x) => x.id !== item.id))
    if (item.approved) setHours((h) => ({ ...h, [item.member]: h[item.member] - item.hours }))
    setQueue((q) => [...q, item])
  }
  const nameOf = (id) => MEMBERS.find((m) => m.id === id)?.name

  return (
    <>
      <h2 className="mt-6 text-2xl md:text-3xl font-bold">Lincoln High NHS <span className="text-base font-normal text-earth-500 dark:text-earth-400">(a sample chapter)</span></h2>
      <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">You’re the adviser. Members log their own hours; you see where everyone stands.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card><p className="text-sm text-earth-500 dark:text-earth-400">Members</p><p className="text-3xl font-bold">{MEMBERS.length}</p></Card>
        <Card><p className="text-sm text-earth-500 dark:text-earth-400">Met the {GOAL}-hour requirement</p><p className="text-3xl font-bold">{met}</p></Card>
        <Card><p className="text-sm text-earth-500 dark:text-earth-400">Hours to check</p><p className="text-3xl font-bold">{queue.length}</p></Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 className="font-display font-semibold">Hours progress</h3>
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={behindOnly} onChange={(e) => setBehindOnly(e.target.checked)} /> Only members who are behind</label>
          </div>
          <ul className="mt-3 space-y-3">
            {rows.map((m) => {
              const pct = Math.min(100, (m.hours / GOAL) * 100)
              const behind = m.hours < GOAL / 2
              return (
                <li key={m.id}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{m.name} <span className="text-xs text-earth-500 dark:text-earth-400">{m.grade}</span></span>
                    <span className={m.hours >= GOAL ? 'text-brand-600 dark:text-brand-400 font-semibold' : behind ? 'text-amber-600 dark:text-amber-400' : ''}>
                      {fmt(m.hours)} / {GOAL}h{behind ? ' · behind' : ''}
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-earth-200 dark:bg-white/10 overflow-hidden" aria-hidden="true">
                    <div className={`h-full ${m.hours >= GOAL ? 'bg-brand-500' : behind ? 'bg-amber-500' : 'bg-brand-400'}`} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="font-display font-semibold">Try it: hours to check</h3>
          <p className="mt-1 text-xs text-earth-500 dark:text-earth-400">Hours a supervisor confirmed by email skip this list. These are the ones nobody confirmed yet.</p>
          {queue.length === 0 && <p className="mt-3 text-sm text-brand-600 dark:text-brand-400">All caught up. 🎉</p>}
          <ul className="mt-3 space-y-3">
            {queue.map((c) => (
              <li key={c.id} className="rounded-lg border border-earth-200 dark:border-white/10 p-3 text-sm">
                <p className="font-medium">{nameOf(c.member)} · {fmt(c.hours)}h</p>
                <p className="text-xs text-earth-500 dark:text-earth-400">{c.what} · {c.place} · {c.date}</p>
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1"><AlertTriangle className="w-3 h-3" aria-hidden="true" /> {c.note}</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn-primary btn-sm" onClick={() => decide(c, true)}><Check className="w-4 h-4" aria-hidden="true" /> Approve</button>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => decide(c, false)}><X className="w-4 h-4" aria-hidden="true" /> Send back</button>
                </div>
              </li>
            ))}
          </ul>
          {done.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs" aria-live="polite">
              {done.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2">
                  <span>{d.approved ? 'Approved' : 'Sent back'}: {nameOf(d.member)}, {fmt(d.hours)}h</span>
                  <button type="button" className="text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1" onClick={() => undo(d)}><Undo2 className="w-3 h-3" aria-hidden="true" /> Undo</button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-earth-500 dark:text-earth-400">In the real app, sending hours back asks for a reason, and the member sees it.</p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="font-display font-semibold flex items-center gap-2"><QrCode className="w-4 h-4 text-brand-500" aria-hidden="true" /> QR check-in at your projects</h3>
          <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">Put a QR code on screen at your own service project. Members scan in and out, and their hours are filled in for them.</p>
        </Card>
        <Card>
          <h3 className="font-display font-semibold flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-brand-500" aria-hidden="true" /> Reports when they’re due</h3>
          <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">Print who met the requirement and who is short, or download everyone’s hours as a CSV.</p>
        </Card>
      </div>

      <Card className="mt-8 text-center">
        <h2 className="text-xl font-bold">Free for one club of up to 50 students</h2>
        <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Start your club, enter your hour requirement and send members the join link. Every school feature is included.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link to="/school/register" className="btn-primary">Start a free club <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
          <Link to="/for-schools" className="btn-secondary">More for advisers</Link>
        </div>
      </Card>
    </>
  )
}
