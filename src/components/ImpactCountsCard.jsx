import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { HeartHandshake } from 'lucide-react'
import Card from '@/components/Card.jsx'
import CountUp from '@/components/CountUp.jsx'
import { sumImpact, unitLabel } from '@/lib/impactCounts.js'
import { countedLogs } from '@/lib/achievements.js'
import { VALUE_PER_HOUR, VALUE_SOURCE } from '@/lib/impactReport.js'
import { tr } from '@/lib/i18n.js'

// What your hours did (#1528): the counts the student added on their entries
// ("What came of it?"), added up, plus what their time is worth at the
// national value of a volunteer hour.
export default function ImpactCountsCard({ logs }) {
  const counted = useMemo(() => countedLogs(logs), [logs])
  const totals = useMemo(() => sumImpact(counted), [counted])
  const hours = counted.reduce((s, l) => s + (Number(l.hours) || 0), 0)
  if (hours <= 0) return null
  const worth = Math.round(hours * VALUE_PER_HOUR)
  const num = (n) => n.toLocaleString()

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2">
        <HeartHandshake className="w-4 h-4 text-brand-600" />{' '}{tr('What your hours did')}
      </h3>
      {totals.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {totals.slice(0, 6).map((t, i) => (
            <li key={t.unit} className="fade-in-up rounded-xl bg-brand-50 dark:bg-brand-900/20 px-3 py-2" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="font-display text-2xl font-bold text-brand-700 dark:text-brand-300 tabular-nums"><CountUp value={t.count} format={num} /></div>
              <div className="text-sm text-earth-600 dark:text-earth-300">{unitLabel(t.unit)}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
          {tr('Add “What came of it?” when you log hours, like meals packed or kids tutored, and it adds up here.')}{' '}
          <Link to="/log" className="text-brand-600 dark:text-brand-400 font-medium">{tr('Log hours')}</Link>
        </p>
      )}
      <p className="text-sm mt-3">
        {tr('Your time is worth about {amount} to the groups you helped.', { amount: `$${num(worth)}` })}
      </p>
      <p className="text-xs text-earth-400 mt-1">{tr('At {value} an hour ({source}). Counts are what you reported.', { value: `$${VALUE_PER_HOUR}`, source: VALUE_SOURCE })}</p>
    </Card>
  )
}
