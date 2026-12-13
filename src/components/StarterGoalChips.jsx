import { Award, GraduationCap, Medal, Sparkles, Target, Users } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { STARTER_GOALS } from '@/lib/starterGoals.js'

const ICONS = { award: Award, users: Users, graduation: GraduationCap, medal: Medal, sparkles: Sparkles }

// The one-tap starter goals (#1447), shared by Welcome and the dashboard.
// Each button names its hours, so a tap is the whole choice. `onCustom`
// adds "My own goal" at the end.
export default function StarterGoalChips({ onPick, onCustom, customPressed = false, disabled = false }) {
  const btn = 'flex items-start gap-2.5 p-3 rounded-2xl border-2 text-left text-sm font-medium transition disabled:opacity-60 border-earth-200 dark:border-earth-800 hover:border-brand-500/60'
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {STARTER_GOALS.map((g) => {
        const Icon = ICONS[g.icon] || Target
        return (
          <button key={g.id} type="button" disabled={disabled} onClick={() => onPick(g.id)} className={btn}>
            <Icon className="w-4 h-4 mt-0.5 shrink-0 text-brand-500" aria-hidden="true" />
            <span>
              {tr(g.label)}
              <span className="block text-xs font-normal text-earth-500 dark:text-earth-400">{tr('{n} hours', { n: g.hours })}{g.months ? ` · ${tr('in 12 months')}` : ''}</span>
            </span>
          </button>
        )
      })}
      {onCustom && (
        <button
          type="button"
          disabled={disabled}
          onClick={onCustom}
          aria-pressed={customPressed}
          className={`${btn} ${customPressed ? '!border-brand-500 bg-brand-500/10' : ''}`}
        >
          <Target className="w-4 h-4 mt-0.5 shrink-0 text-brand-500" aria-hidden="true" />
          <span>
            {tr('My own goal')}
            <span className="block text-xs font-normal text-earth-500 dark:text-earth-400">{tr('Pick your own number')}</span>
          </span>
        </button>
      )}
    </div>
  )
}
