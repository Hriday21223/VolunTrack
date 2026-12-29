import { useEffect, useMemo } from 'react'
import { ChevronLeft, ChevronRight, MapPin, Clock, X, CalendarClock, AlertTriangle, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { addMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, format, isSameMonth, isSameDay, parseISO } from 'date-fns'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import VerificationBadge from '@/components/VerificationBadge.jsx'
import { fmtClock, fmtHours } from '@/utils/date.js'
import { familyCalendar } from '@/lib/parentReports.js'
import { useFamilyData } from '@/lib/useFamilyData.js'
import { useQueryParam } from '@/lib/useQueryParam.js'
import { tr } from '@/lib/i18n.js'

// Each child gets a colour so a family with several can tell them apart.
const CHILD_TONES = [
  'bg-brand-100 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200',
]
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || name

// The family calendar (#1794): every linked child's logged hours and event
// sign-ups on one month grid. Read-only: parents never log, edit or approve.
// /parent/calendar?child=<id>&month=YYYY-MM&day=YYYY-MM-DD
export default function ParentCalendar() {
  const { children, loading, error, reload } = useFamilyData()
  const [childParam, setChildParam] = useQueryParam('child')
  const [monthParam, setMonthParam] = useQueryParam('month')
  const [dayParam, setDayParam] = useQueryParam('day')
  const cursor = /^\d{4}-\d{2}$/.test(monthParam) ? parseISO(`${monthParam}-01`) : new Date()
  const monthKey = format(cursor, 'yyyy-MM')
  const setCursor = (d) => setMonthParam(format(d, 'yyyy-MM'))
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? parseISO(dayParam) : null

  const tone = useMemo(() => new Map(children.map((c, i) => [c.id, CHILD_TONES[i % CHILD_TONES.length]])), [children])
  const shown = useMemo(() => (childParam ? children.filter((c) => c.id === childParam) : children), [children, childParam])
  // A link naming a child who isn't linked (any more) falls back to everyone.
  useEffect(() => {
    if (!loading && childParam && children.length && !children.some((c) => c.id === childParam)) setChildParam('')
  }, [loading, childParam, children, setChildParam])
  const days = useMemo(() => familyCalendar(shown, monthKey), [shown, monthKey])

  const gridDays = eachDayOfInterval({
    start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
  })
  const monthHours = useMemo(() => {
    let h = 0
    for (const d of days.values()) for (const l of d.logs) if (l.verification_status !== 'rejected') h += Number(l.hours) || 0
    return h
  }, [days])

  return (
    <AppLayout title={tr('Family calendar')} subtitle={tr('Your children’s hours and events, by day.')}>
      {loading ? (
        <Card><p className="text-center text-earth-400 py-8">{tr('Loading…')}</p></Card>
      ) : error ? (
        <Card>
          <div className="text-center py-10">
            <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-amber-500" />
            <p className="font-medium">{tr('Could not load your children\'s hours')}</p>
            <button onClick={() => reload()} className="btn-primary inline-flex items-center gap-2 mt-4"><RefreshCw className="w-4 h-4" />{' '}{tr('Try again')}</button>
          </div>
        </Card>
      ) : children.length === 0 ? (
        <Card>
          <p className="text-sm text-earth-500 dark:text-earth-400 text-center py-8">
            {tr('Link a child first to see their calendar.')}{' '}
            <Link to="/parent" className="text-brand-600 hover:underline">{tr('Family dashboard')}</Link>
          </p>
        </Card>
      ) : (
        <>
          {children.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label={tr('Child')}>
              <button type="button" onClick={() => setChildParam('')} aria-pressed={!childParam} className={`btn-sm ${!childParam ? 'btn-primary' : 'btn-ghost'}`}>{tr('Everyone')}</button>
              {children.map((c) => (
                <button key={c.id} type="button" onClick={() => setChildParam(c.id)} aria-pressed={childParam === c.id} className={`btn-sm ${childParam === c.id ? 'btn-primary' : 'btn-ghost'}`}>
                  {firstName(c.name)}
                </button>
              ))}
            </div>
          )}
          <Card padded={false} className="p-4">
            <div className="flex items-center justify-between mb-1 px-1">
              <button className="btn-ghost p-2" onClick={() => setCursor(addMonths(cursor, -1))} aria-label={tr('Previous month')}><ChevronLeft className="w-5 h-5" /></button>
              <div className="text-center">
                <div className="font-display text-lg font-semibold">{format(cursor, 'MMMM yyyy')}</div>
                <div className="text-xs text-earth-500 dark:text-earth-400">{tr('{hours} this month', { hours: fmtHours(monthHours) })}</div>
              </div>
              <button className="btn-ghost p-2" onClick={() => setCursor(addMonths(cursor, 1))} aria-label={tr('Next month')}><ChevronRight className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-7 text-center text-xs font-medium text-earth-500 dark:text-earth-400 my-1.5">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d}>{tr(d)}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {gridDays.map((day) => {
                const k = format(day, 'yyyy-MM-dd')
                const slot = days.get(k)
                const items = slot ? [...slot.logs.map((l) => ({ id: `l-${l.childId}-${l.id}`, childId: l.childId, text: `${fmtHours(Number(l.hours) || 0)} · ${l.activity || ''}` })),
                  ...slot.tasks.map((t) => ({ id: `t-${t.childId}-${t.signupId}`, childId: t.childId, text: `◆ ${t.title}` }))] : []
                const isToday = isSameDay(day, new Date())
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setDayParam(k)}
                    aria-label={`${format(day, 'MMMM d')}${items.length ? `, ${items.length}` : ''}`}
                    className={[
                      'aspect-square sm:aspect-auto sm:min-h-[88px] rounded-xl p-1.5 text-left transition border overflow-hidden',
                      isSameMonth(day, cursor) ? 'bg-white dark:bg-[#14201a]' : 'bg-earth-50/50 dark:bg-[#0f1a14] text-earth-400',
                      isToday ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-earth-100 dark:border-[#1f2e25]',
                      'hover:border-brand-400',
                    ].join(' ')}
                  >
                    <span className={`text-xs font-semibold ${isToday ? 'text-brand-700 dark:text-brand-300' : ''}`}>{format(day, 'd')}</span>
                    <div className="mt-1 space-y-0.5">
                      {items.slice(0, 2).map((it) => (
                        <div key={it.id} className={`text-[0.625rem] truncate rounded px-1 py-0.5 ${tone.get(it.childId) || CHILD_TONES[0]}`}>{it.text}</div>
                      ))}
                      {items.length > 2 && <div className="text-[0.625rem] text-earth-500">+{items.length - 2}{' '}{tr('more')}</div>}
                    </div>
                  </button>
                )
              })}
            </div>
          </Card>
          {shown.length > 1 && (
            <div className="flex flex-wrap gap-2 mt-3 text-xs">
              {shown.map((c) => <span key={c.id} className={`rounded-full px-2 py-0.5 ${tone.get(c.id)}`}>{c.name}</span>)}
            </div>
          )}
          <p className="text-xs text-earth-400 mt-2">{tr('◆ marks an event your child signed up for.')}</p>
        </>
      )}

      {selected && (
        <DayDetails
          day={selected}
          slot={days.get(format(selected, 'yyyy-MM-dd'))}
          tone={tone}
          showNames={shown.length > 1}
          onClose={() => setDayParam('')}
        />
      )}
    </AppLayout>
  )
}

function DayDetails({ day, slot, tone, showNames, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const logs = slot?.logs || []
  const tasks = slot?.tasks || []
  return (
    <div className="fixed inset-0 z-50 grid place-items-center px-4 bg-black/30 animate-fade-in" onClick={onClose}>
      <Card padded={false} role="dialog" aria-modal="true" aria-label={format(day, 'EEEE, MMMM d')} className="w-full max-w-lg p-5 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display text-lg font-semibold">{format(day, 'EEEE, MMMM d')}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-earth-100 dark:hover:bg-[#1b2a22]" aria-label={tr('Close')}><X className="w-4 h-4" /></button>
        </div>
        {logs.length === 0 && tasks.length === 0 ? (
          <p className="py-8 text-center text-earth-500 dark:text-earth-400">{tr('Nothing on this day.')}</p>
        ) : (
          <ul className="space-y-3">
            {logs.map((l) => (
              <li key={`l-${l.childId}-${l.id}`} className="p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25] flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl grid place-items-center font-bold text-sm shrink-0 ${tone.get(l.childId)}`}>{fmtHours(Number(l.hours) || 0)}</div>
                <div className="flex-1 min-w-0">
                  {showNames && <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{l.childName}</p>}
                  <p className="font-medium break-words">{l.activity || '—'}</p>
                  <div className="text-xs text-earth-500 dark:text-earth-400 flex items-center gap-2 flex-wrap mt-0.5">
                    {l.location && <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{l.location}</span>}
                    {l.category && <span>{tr(l.category)}</span>}
                    <VerificationBadge status={l.verification_status} bySchool={l.reviewedBySchool} />
                  </div>
                </div>
              </li>
            ))}
            {tasks.map((t) => (
              <li key={`t-${t.childId}-${t.signupId}`} className="p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25] flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 ${tone.get(t.childId)}`}><CalendarClock className="w-4 h-4" /></div>
                <div className="flex-1 min-w-0">
                  {showNames && <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400">{t.childName}</p>}
                  <p className="font-medium break-words">{t.title}</p>
                  <div className="text-xs text-earth-500 dark:text-earth-400 flex items-center gap-2 flex-wrap mt-0.5">
                    {t.time && <span className="flex items-center gap-0.5"><Clock className="w-3 h-3" />{fmtClock(t.time)}</span>}
                    {t.location && <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{t.location}</span>}
                    {t.organizerName && <span>{tr('· Organized by')}{' '}{t.organizerName}</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
