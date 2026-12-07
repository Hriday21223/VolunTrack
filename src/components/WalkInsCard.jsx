import { useCallback, useEffect, useRef, useState } from 'react'
import { DoorOpen, RefreshCw } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—')
const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '')

function Stat({ label, value, warn = false }) {
  return (
    <div className="rounded-xl border border-earth-200 dark:border-earth-800 p-3">
      <p className={`text-2xl font-semibold ${warn && value > 0 ? 'text-amber-500' : ''}`}>{value}</p>
      <p className="text-xs text-earth-500">{label}</p>
    </div>
  )
}

// Admin → Events → Walk-in check-ins (#1225): how check-ins without an
// account (#1210) are going, from /api/admin/walk-ins.
export default function WalkInsCard() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const seq = useRef(0)

  const load = useCallback(async () => {
    const n = ++seq.current
    setLoading(true); setErr('')
    try {
      const res = await fetch(`${apiUrl}/admin/walk-ins?days=${days}`, { headers: headers() })
      const d = await res.json().catch(() => ({}))
      if (n !== seq.current) return
      if (!res.ok) throw new Error(d.error || 'Couldn’t load walk-in check-ins.')
      setData(d)
    } catch (e) {
      if (n === seq.current) setErr(e.message)
    } finally {
      if (n === seq.current) setLoading(false)
    }
  }, [days])

  useEffect(() => { load() }, [load])

  return (
    <Card data-testid="walk-ins">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="font-display text-lg font-semibold flex items-center gap-2"><DoorOpen className="w-5 h-5" aria-hidden="true" /> Walk-in check-ins</h3>
        <div className="flex items-center gap-2">
          <select className="input py-1 text-sm w-auto" aria-label="How far back" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <button type="button" onClick={load} className="text-xs text-earth-400 hover:text-earth-600 dark:hover:text-earth-200 inline-flex items-center gap-1">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
        </div>
      </div>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        People who checked in at an event without an account, after typing the code we emailed them.
      </p>
      {err && <p role="alert" className="text-sm text-red-500 mb-2">{err}</p>}
      {!data ? (
        !err && <p className="text-sm text-earth-400">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
            <Stat label="Walk-ins checked in" value={data.totals.walkIns} />
            <Stat label="Checked out" value={data.totals.checkedOut} />
            <Stat label="Codes waiting to be typed" value={data.totals.waiting} />
            <Stat label="Stuck on a limit" value={data.totals.problems} warn />
          </div>
          {data.events.length === 0 ? (
            <p className="text-sm text-earth-400">No walk-ins in this time.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-earth-500">
                    <th className="py-1 pr-3 font-medium">Event</th>
                    <th className="py-1 pr-3 font-medium">Walk-ins</th>
                    <th className="py-1 pr-3 font-medium">Out</th>
                    <th className="py-1 pr-3 font-medium">Codes waiting</th>
                    <th className="py-1 pr-3 font-medium">Codes not used</th>
                    <th className="py-1 pr-3 font-medium">Stuck</th>
                    <th className="py-1 font-medium">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((e) => (
                    <tr key={e.id} className="border-t border-earth-200/40 dark:border-earth-800/60">
                      <td className="py-1.5 pr-3">
                        <span className="font-medium">{e.title}</span>
                        <span className="block text-xs text-earth-500">{[day(e.date), e.organizer].filter(Boolean).join(' · ')}</span>
                      </td>
                      <td className="py-1.5 pr-3">{e.walkIns}</td>
                      <td className="py-1.5 pr-3">{e.checkedOut}</td>
                      <td className="py-1.5 pr-3">{e.waiting}</td>
                      <td className="py-1.5 pr-3">{e.unused}</td>
                      <td className={`py-1.5 pr-3 ${e.problems ? 'text-amber-500 font-semibold' : ''}`}>{e.problems}</td>
                      <td className="py-1.5 text-earth-500 whitespace-nowrap">{when(e.lastAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.problems.length > 0 && (
            <div className="mt-4 border-t border-earth-200 dark:border-earth-800 pt-3">
              <h4 className="font-semibold text-sm mb-1">Stuck on a limit</h4>
              <p className="text-xs text-earth-500 mb-2">
                Asked for {data.limits.sends} codes (no more for this event for about a day), or typed a wrong code {data.limits.tries} times (they need a new code). The organizer can check them in by hand. Lots of these at one event can mean the emails aren’t arriving.
              </p>
              <ul className="text-sm space-y-1">
                {data.problems.map((p) => (
                  <li key={`${p.taskId}:${p.email}`} className="flex flex-wrap gap-x-3">
                    <span className="font-medium">{p.email}</span>
                    <span className="text-earth-500">{p.title}</span>
                    <span className="text-amber-500">{p.why === 'tries' ? `${p.attempts} wrong codes` : `${p.sends} codes sent`}</span>
                    <span className="text-earth-500">{when(p.sentAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-earth-500 mt-3">Codes are deleted once used, and a day after they expire, so the code numbers cover about the last day.</p>
        </>
      )}
    </Card>
  )
}
