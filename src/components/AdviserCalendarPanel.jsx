import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { addMonths, format, parseISO } from 'date-fns'
import Card from '@/components/Card.jsx'
import Skeleton from '@/components/Skeleton.jsx'
import { useQueryParam } from '@/lib/useQueryParam.js'
import { fmtDate, todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// What each kind of item is called (server/adviserCalendar.js KINDS), and its dot colour.
const LABELS = {
  deadline: () => tr('Hours deadline'),
  locked: () => tr('Entries before this date are locked'),
  term_start: (i) => tr('{name} starts', { name: i.name }),
  term_end: (i) => tr('{name} ends', { name: i.name }),
  event: (i) => i.name,
  assignment: (i) => tr('Assignment due: {name}', { name: i.name }),
  renewal: () => tr('Plan renews'),
  trial_end: () => tr('Free trial ends'),
  invoice: (i) => tr('Invoice {number} due', { number: i.name }),
}
const DOT = {
  deadline: 'bg-red-500', locked: 'bg-red-500', term_end: 'bg-amber-500', term_start: 'bg-sky-500',
  assignment: 'bg-amber-500', event: 'bg-brand-500', renewal: 'bg-purple-500', trial_end: 'bg-purple-500', invoice: 'bg-purple-500',
}

function detail(i) {
  if (i.kind === 'event') return [i.time, tr('{n} of your students signed up', { n: i.signups })].filter(Boolean).join(' · ')
  if (i.kind === 'assignment') return i.club || ''
  if (i.hours) return tr('{n} hours', { n: i.hours })
  return ''
}

// The adviser calendar (#1797): one month of the school's events, club
// assignments due, requirement deadlines and billing dates, from
// GET /api/school/calendar. The month is in the address (?month=YYYY-MM).
export default function AdviserCalendarPanel() {
  const [monthParam, setMonthParam] = useQueryParam('month')
  const month = /^\d{4}-\d{2}$/.test(monthParam || '') ? monthParam : todayLocal().slice(0, 7)
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    setData(null); setErr('')
    fetch(`${apiUrl}/school/calendar?month=${month}`, { headers: auth() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || tr('Could not load the calendar.'))
        if (live) setData(d)
      })
      .catch((e) => { if (live) setErr(e.message) })
    return () => { live = false }
  }, [month])

  const go = (n) => setMonthParam(format(addMonths(parseISO(`${month}-01`), n), 'yyyy-MM'))
  const days = data ? [...new Set(data.items.map((i) => i.date))] : []
  const today = todayLocal()

  return (
    <Card>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className="font-semibold flex items-center gap-2"><CalendarDays className="w-4 h-4 text-brand-600" />{' '}{format(parseISO(`${month}-01`), 'MMMM yyyy')}</h3>
        <div className="flex gap-1">
          <button type="button" className="btn-ghost btn-sm" onClick={() => go(-1)} aria-label={tr('Previous month')}><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setMonthParam('')}>{tr('Today')}</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => go(1)} aria-label={tr('Next month')}><ChevronRight className="w-4 h-4" /></button>
        </div>
      </div>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-3">{tr('Your school’s events, club assignments due, hour deadlines and billing dates.')}</p>
      {err && <p role="alert" className="text-sm text-red-500">{err}</p>}
      {!data && !err && <Skeleton className="h-24" />}
      {data && days.length === 0 && <p className="text-sm text-earth-500 dark:text-earth-400 py-4 text-center">{tr('Nothing on the calendar this month.')}</p>}
      {data && days.length > 0 && (
        <ol className="space-y-3" data-testid="adviser-calendar">
          {days.map((d) => (
            <li key={d}>
              <p className={`text-xs font-semibold uppercase tracking-wide mb-1 ${d === today ? 'text-brand-600' : d < today ? 'text-earth-400' : 'text-earth-500 dark:text-earth-400'}`}>
                {fmtDate(d)}{d === today ? ` · ${tr('Today')}` : ''}
              </p>
              <ul className="space-y-1">
                {data.items.filter((i) => i.date === d).map((i, n) => (
                  <li key={`${i.kind}-${i.id || n}`} className="flex items-start gap-2 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[i.kind] || 'bg-earth-400'}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="font-medium break-words">{LABELS[i.kind]?.(i) || i.name}</span>
                      {detail(i) && <span className="block text-xs text-earth-500 dark:text-earth-400">{detail(i)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}
