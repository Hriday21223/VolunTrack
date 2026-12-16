import { useEffect, useMemo, useState } from 'react'
import { Trophy } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useData } from '@/hooks/useData.jsx'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'
import { makeChallenge, challengeStatus, readChallengeChoices, challengeBadgeId } from '@/lib/personalChallenge.js'
import { saveChallengeEverywhere, pullChallengeChoice } from '@/lib/challengeSync.js'
import { findBadge } from '@/lib/achievements.js'

export const CHALLENGE_BADGE = 'challenge-complete'

const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

// Personal challenge (#1490): log N hours by a random deadline. Only for a
// student who joins (#1496): the dashboard asks first, and they can leave any
// time; someone who said no or left can join again from Achievements
// (`place="achievements"`). Finishing one earns the Challenge Complete badge
// and offers the next; when time runs out a new one can start. Kept on this
// device. Challenges from before #1496 (no `joined`) count as not joined.
export default function PersonalChallengeCard({ userId, place = 'dashboard', className = '' }) {
  const { logs, earned, earnBadge } = useData()
  const today = todayLocal()
  const [state, setState] = useState(() => readChallengeChoices()[userId] || null)
  const joined = state?.joined === true
  const set = (value) => setState(saveChallengeEverywhere(userId, value))
  // The same challenge on every device (#1522): take the account's if newer.
  useEffect(() => {
    let gone = false
    pullChallengeChoice(userId).then((choice) => { if (choice && !gone) setState(choice) })
    return () => { gone = true }
  }, [userId])
  const join = () => set({ joined: true, n: (state?.n || 0) + 1, start: today })
  const leave = () => set({ off: true, n: state?.n || 0 })

  const challenge = useMemo(() => (joined ? makeChallenge(userId, state.n, state.start) : null), [userId, state, joined])
  const status = useMemo(() => (challenge ? challengeStatus(challenge, logs, today) : null), [challenge, logs, today])

  // Every finished challenge earns its own badge (#1518); the first one also
  // earns the fixed Challenge Complete badge.
  const ownId = challenge ? challengeBadgeId(challenge) : null
  const has = (id) => (earned || []).includes(id)
  const needsFixed = !has(CHALLENGE_BADGE)
  const needsOwn = !!ownId && !has(ownId)
  useEffect(() => {
    if (!joined || !status?.complete) return
    if (needsFixed) earnBadge(CHALLENGE_BADGE)
    if (needsOwn) earnBadge(ownId)
  }, [joined, status?.complete, needsFixed, needsOwn, ownId, earnBadge])

  if (!userId) return null
  if (!joined) {
    const said = state?.off === true
    if (said && place !== 'achievements') return null
    return (
      <Card className={`border-amber-400/30 ${className}`}>
        <div className="flex items-start gap-3">
          <div className="shrink-0 w-10 h-10 rounded-xl bg-amber-400/15 text-amber-400 flex items-center justify-center">
            <Trophy className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-display font-semibold">{tr('Want a challenge?')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Get a random hour goal with a deadline. Join if you like, and leave any time.')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={join} className="btn-primary text-sm">{tr('Join the challenge')}</button>
              {!said && <button type="button" onClick={leave} className="btn-ghost text-sm">{tr('No thanks')}</button>}
            </div>
          </div>
        </div>
      </Card>
    )
  }
  if (!challenge || !status) return null
  const next = () => set({ joined: true, n: state.n + 1, start: today })
  const pct = Math.round(status.percent * 100)

  return (
    <Card className={`border-amber-400/30 ${className}`}>
      <div className="flex items-start gap-3">
        <div className="shrink-0 w-10 h-10 rounded-xl bg-amber-400/15 text-amber-400 flex items-center justify-center">
          <Trophy className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display font-semibold">{tr('Your challenge')}</h3>
            <button type="button" onClick={leave} className="text-xs text-earth-500 hover:text-earth-300 shrink-0">{tr('Leave the challenge')}</button>
          </div>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">
            {tr('Log {hours} hours by {date}.', { hours: challenge.hours, date: fmtDate(challenge.end) })}
          </p>
          <div className="mt-3 h-2.5 rounded-full bg-earth-500/20 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tr('Your challenge')}>
            <div className={`h-full rounded-full ${status.complete ? 'bg-brand-500' : 'bg-amber-400'}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-earth-500 dark:text-earth-400">
            <span>{tr('{done} of {hours} hours', { done: status.hoursDone, hours: challenge.hours })}</span>
            {!status.complete && !status.expired && (
              <span>{status.daysLeft <= 1 ? tr('Last day!') : tr('{n} days left', { n: status.daysLeft })}</span>
            )}
          </div>
          {status.complete && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium text-brand-500">{tr('Challenge complete!')} {tr('You earned a new badge: {name}.', { name: findBadge(ownId)?.name || '' })}</p>
              <button type="button" onClick={next} className="btn-primary text-sm">{tr('New challenge')}</button>
            </div>
          )}
          {status.expired && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Time ran out. Ready for a new one?')}</p>
              <button type="button" onClick={next} className="btn-secondary text-sm">{tr('New challenge')}</button>
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
