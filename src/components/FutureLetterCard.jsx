import { useMemo, useState } from 'react'
import { Mail, MailOpen } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { hoursForGoal } from '@/lib/goalProgress.js'
import { countedLogs } from '@/lib/achievements.js'
import { fmtDate } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// Letter to future you (#1532): when a goal with a sealed letter is reached,
// the letter waits here until the student opens it.
function readyLetters(goals, logs) {
  const counted = countedLogs(logs)
  return (goals || []).filter((g) => g.letter && !g.letterOpenedAt && Number(g.targetHours) > 0 && hoursForGoal(g, counted) >= Number(g.targetHours))
}

export default function FutureLetterCard({ goals, logs, saveGoal }) {
  const ready = useMemo(() => readyLetters(goals, logs), [goals, logs])
  const [open, setOpen] = useState(null)
  const goal = open || ready[0]
  if (!goal) return null

  const read = () => {
    setOpen(goal)
    saveGoal({ ...goal, letterOpenedAt: new Date().toISOString() })
  }

  return (
    <Card className="border-2 border-amber-300/60 dark:border-amber-500/30">
      {open ? (
        <div className="letter-unfold">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <MailOpen className="w-4 h-4" aria-hidden />{' '}
            {goal.letterAt ? tr('From you, written {date}', { date: fmtDate(goal.letterAt.slice(0, 10)) }) : tr('From you')}
          </p>
          <p className="mt-3 font-display text-lg leading-relaxed whitespace-pre-wrap break-words">{goal.letter}</p>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-3">{tr('You reached “{goal}”. Past you would be proud.', { goal: goal.title })}</p>
          <button type="button" className="btn-sm btn-ghost mt-3" onClick={() => setOpen(null)}>{tr('Close')}</button>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
            <Mail className="w-6 h-6 letter-wiggle" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-display font-semibold">{tr('A letter from you is ready')}</p>
            <p className="text-sm text-earth-500 dark:text-earth-400">{tr('You wrote it when you set “{goal}”. You just reached it.', { goal: goal.title })}</p>
          </div>
          <button type="button" className="btn-primary shrink-0" onClick={read}>{tr('Open it')}</button>
        </div>
      )}
    </Card>
  )
}
