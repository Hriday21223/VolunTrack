import { useMemo, useState } from 'react'
import { Medal } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { closeAwards, hoursLastYear, nextPvsa } from '@/lib/closeAwards.js'
import { PVSA_GROUPS } from '@/lib/freeTools.js'
import { hoursForGoal } from '@/lib/goalProgress.js'
import { fmtHours, todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// Awards you're close to (#1534). The PVSA age group is kept on this device
// only; 'none' hides PVSA.
const GROUP_KEY = 'voluntrack:pvsa-group'
const readGroup = () => { try { return localStorage.getItem(GROUP_KEY) || '' } catch { return '' } }

const GROUP_LABELS = {
  kids: () => tr('Ages 5–10'),
  teens: () => tr('Ages 11–15'),
  young: () => tr('Ages 16–25'),
  adults: () => tr('Ages 26 and up'),
}

const LEVEL_LABELS = { Bronze: () => tr('Bronze'), Silver: () => tr('Silver'), Gold: () => tr('Gold') }

function itemName(item) {
  if (item.kind === 'pvsa') return tr('PVSA {level}', { level: LEVEL_LABELS[item.name]?.() || item.name })
  if (item.kind === 'requirement') return tr('Your school requirement')
  if (item.kind === 'school-award') return tr('{award} (school award)', { award: item.name })
  if (item.kind === 'goal') return tr('{goal} (your goal)', { goal: item.name })
  return item.name
}

export default function CloseAwardsCard({ counted, goals, award, shortfall }) {
  const [group, setGroup] = useState(readGroup)
  const pick = (value) => {
    setGroup(value)
    try { localStorage.setItem(GROUP_KEY, value) } catch { /* private mode */ }
  }

  const items = useMemo(() => {
    const pvsa = group && group !== 'none' ? nextPvsa(group, hoursLastYear(counted, todayLocal())) : null
    const withHours = (goals || []).map((g) => ({ ...g, hours: hoursForGoal(g, counted) }))
    return closeAwards({ pvsa, schoolAward: award, requirement: shortfall, goals: withHours }).slice(0, 3)
  }, [group, counted, goals, award, shortfall])

  if (!items.length && group) return null
  const top = items[0]

  return (
    <Card className="mb-5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
          <Medal className="w-5 h-5 animate-bounce-in" aria-hidden />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-earth-500 dark:text-earth-400">{tr("Awards you're close to")}</p>
          {top ? (
            <p className="font-display font-semibold text-lg">
              {tr("You're {hours} from {award}", { hours: fmtHours(top.toGo), award: itemName(top) })}
            </p>
          ) : (
            <p className="font-display font-semibold">{tr("See how close you are to the President's Volunteer Service Award")}</p>
          )}
        </div>
      </div>

      {items.length > 0 && (
        <ul className="mt-4 space-y-3">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id || item.name}`}>
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium truncate">{itemName(item)}</span>
                <span className="text-earth-500 dark:text-earth-400 shrink-0">{tr('{hours} to go', { hours: fmtHours(item.toGo) })}</span>
              </div>
              <div className="h-2 mt-1 w-full rounded-full bg-earth-100 dark:bg-[#1b2a22] overflow-hidden">
                <div className="progress-fill h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-500" style={{ width: `${Math.min(100, (item.hours / item.target) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {!group ? (
        <div className="mt-4">
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-2">{tr('Pick your age to add the PVSA. It stays on this device.')}</p>
          <div className="flex flex-wrap gap-2">
            {PVSA_GROUPS.map((g) => (
              <button key={g.id} type="button" className="btn-sm btn-ghost" onClick={() => pick(g.id)}>{GROUP_LABELS[g.id]()}</button>
            ))}
            <button type="button" className="btn-sm btn-ghost" onClick={() => pick('none')}>{tr('Skip')}</button>
          </div>
        </div>
      ) : group !== 'none' && items.some((i) => i.kind === 'pvsa') ? (
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-3">
          {tr('PVSA counts your last 12 months, and a certifying organization has to verify the hours.')}{' '}
          <button type="button" className="underline" onClick={() => pick('')}>{tr('Change age')}</button>
        </p>
      ) : null}
    </Card>
  )
}
