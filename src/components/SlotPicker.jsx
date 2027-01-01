import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { slotsByDay, monthGrid, deviceTimeZone } from '@/lib/booking.js'
import { tr, language } from '@/lib/i18n.js'

// A month with its open days lit up, and the picked day's times beside it.
// Times are in this device's time zone.
const at = (ymd) => new Date(`${ymd}T12:00:00`)

export default function SlotPicker({ slots, value, onPick }) {
  const days = slotsByDay(slots)
  const open = [...days.keys()].sort()
  const months = [...new Set(open.map((d) => d.slice(0, 7)))]
  const [day, setDay] = useState(open[0])
  const [month, setMonth] = useState(months[0])
  if (!open.length) return <p className="text-sm" data-testid="no-slots">{tr('No open times right now. Please check again later.')}</p>
  const shown = months.includes(month) ? month : months[0]
  const i = months.indexOf(shown)
  const picked = days.has(day) ? day : open[0]
  const go = (n) => { const m = months[i + n]; setMonth(m); setDay(open.find((d) => d.startsWith(m))) }

  return (
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_11rem]">
      <div>
        <div className="flex items-center justify-between mb-2">
          <button type="button" className="btn-ghost btn-sm" aria-label={tr('Previous month')} disabled={i === 0} onClick={() => go(-1)}><ChevronLeft className="w-4 h-4" /></button>
          <p className="font-semibold" aria-live="polite">{at(`${shown}-01`).toLocaleDateString(language, { month: 'long', year: 'numeric' })}</p>
          <button type="button" className="btn-ghost btn-sm" aria-label={tr('Next month')} disabled={i === months.length - 1} onClick={() => go(1)}><ChevronRight className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-sm">
          {Array.from({ length: 7 }, (_, d) => <span key={d} className="text-xs text-earth-500 py-1">{new Date(2026, 1, 1 + d).toLocaleDateString(language, { weekday: 'short' })}</span>)}
          {monthGrid(shown).map((d, n) => {
            if (!d) return <span key={`x${n}`} />
            const free = days.has(d)
            return (
              <button key={d} type="button" disabled={!free} aria-pressed={d === picked} onClick={() => setDay(d)}
                aria-label={at(d).toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })}
                className={`aspect-square rounded-full ${d === picked ? 'bg-brand-600 text-white font-semibold' : free ? 'bg-brand-500/15 text-brand-800 dark:text-brand-200 font-semibold hover:bg-brand-500/30' : 'text-earth-400 dark:text-earth-600'}`}>
                {Number(d.slice(8))}
              </button>
            )
          })}
        </div>
        <p className="text-xs text-earth-500 mt-3">{tr('Times are in your time zone: {tz}', { tz: deviceTimeZone })}</p>
      </div>
      <div>
        <p className="font-semibold text-sm mb-2">{at(picked).toLocaleDateString(language, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-1 sm:max-h-80 sm:overflow-y-auto sm:pr-1">
          {days.get(picked).map((s) => (
            <button key={s.startsAt} type="button" data-testid="slot" aria-pressed={value === s.startsAt} onClick={() => onPick(s)}
              className={`rounded-lg border px-3 py-2 text-sm font-semibold ${value === s.startsAt ? 'bg-brand-600 border-brand-600 text-white' : 'border-brand-500/60 text-brand-700 dark:text-brand-300 hover:bg-brand-500/10'}`}>
              {new Date(s.startsAt).toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' })}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
