import { ChevronLeft, ChevronRight } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { monthGrid, tasksByDay, cleanMonth, shiftMonth } from '@/lib/taskCalendar.js'
import { useQueryParam } from '@/lib/useQueryParam.js'
import { todayLocal, fmtClock } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// My Tasks → Calendar (#1796): the Task Maker's events on a month grid. The
// month is in the address (?month=YYYY-MM); tapping an event opens it in the
// task list.
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function TaskCalendar({ tasks, onOpen }) {
  const today = todayLocal()
  const [monthParam, setMonth] = useQueryParam('month', '')
  const month = cleanMonth(monthParam, today)
  const weeks = monthGrid(month)
  const byDay = tasksByDay(tasks, month)
  const [y, m] = month.split('-').map(Number)
  const title = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const count = Object.values(byDay).reduce((n, l) => n + l.length, 0)

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-3">
        <button type="button" className="btn-sm btn-ghost" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={tr('Previous month')}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-earth-500">{count === 1 ? tr('1 task this month') : tr('{n} tasks this month', { n: count })}</p>
        </div>
        <button type="button" className="btn-sm btn-ghost" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={tr('Next month')}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
      {month !== today.slice(0, 7) && (
        <div className="text-center mb-2">
          <button type="button" className="text-xs text-brand-500 hover:underline" onClick={() => setMonth('')}>{tr('Back to this month')}</button>
        </div>
      )}
      <div className="grid grid-cols-7 gap-1 text-[0.6875rem] text-earth-500 text-center mb-1">
        {WEEKDAYS.map((d) => <div key={d}>{tr(d)}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((day, i) => {
          if (!day) return <div key={`x${i}`} className="min-h-[4.5rem]" />
          const list = byDay[day] || []
          return (
            <div
              key={day}
              className={`min-h-[4.5rem] rounded-lg border p-1 ${day === today ? 'border-brand-500' : 'border-earth-200 dark:border-white/10'} ${day < today ? 'opacity-70' : ''}`}
            >
              <div className="text-[0.6875rem] text-earth-500">{Number(day.slice(8))}</div>
              <ul className="space-y-0.5">
                {list.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(t.id)}
                      title={`${t.title}${t.time ? ` · ${fmtClock(t.time)}` : ''}`}
                      className={`w-full text-left truncate text-[0.6875rem] px-1 rounded ${t.status === 'cancelled' ? 'line-through bg-earth-200/60 dark:bg-white/5' : 'bg-brand-600/15 text-brand-700 dark:text-brand-200 hover:bg-brand-600/25'}`}
                    >
                      {t.time ? `${fmtClock(t.time)} ` : ''}{t.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </Card>
  )
}
