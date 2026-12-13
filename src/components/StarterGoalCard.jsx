import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Target, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import StarterGoalChips from '@/components/StarterGoalChips.jsx'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'
import { STARTER_GOALS, starterGoal } from '@/lib/starterGoals.js'

const DISMISS_KEY = 'voluntrack:starter-goals-dismissed'

// Starter goals on the dashboard (#1447): a student with no goal of their own
// (and none from their school) picks a common one with one tap, so the
// progress ring means something right away. Closing it hides it on this
// device; Settings still has goals.
export default function StarterGoalCard({ onSave }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
  })
  if (hidden) return null
  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* storage blocked */ }
    setHidden(true)
  }
  const pick = (id) => {
    const s = STARTER_GOALS.find((g) => g.id === id)
    const g = starterGoal(id, { today: todayLocal(), title: s ? tr(s.title) : '' })
    if (g) onSave({ ...g, primary: true })
  }
  return (
    <Card className="border-brand-500/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2"><Target className="w-4 h-4 text-brand-500" aria-hidden="true" /> {tr('What are you working toward?')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
            {tr('Pick a goal with one tap and your dashboard will show how close you are. These are common targets: check the number your school or program asks for.')}
          </p>
        </div>
        <button type="button" onClick={dismiss} className="text-earth-500 hover:text-earth-300 shrink-0" aria-label={tr('Not now')}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-4">
        <StarterGoalChips onPick={pick} />
      </div>
      <Link to="/settings?section=profile" className="mt-3 inline-block text-xs text-brand-400 hover:underline">{tr('Set my own number in Settings →')}</Link>
    </Card>
  )
}
