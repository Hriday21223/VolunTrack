import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Circle, Rocket, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useData } from '@/hooks/useData.jsx'
import { inviteUrl } from '@/lib/invite.js'
import { firstWeekSteps, allDone, FIRST_WEEK_BADGE } from '@/lib/firstWeek.js'
import { tr } from '@/lib/i18n.js'

const DISMISS_KEY = 'voluntrack:first-week-dismissed'
const SHARED_KEY = 'voluntrack:first-week-shared'

// Per account on this device: { userId: true }.
function readFlag(key, userId) {
  try { return !!JSON.parse(localStorage.getItem(key) || '{}')[userId] } catch { return false }
}
function writeFlag(key, userId) {
  try {
    const all = JSON.parse(localStorage.getItem(key) || '{}')
    all[userId] = true
    localStorage.setItem(key, JSON.stringify(all))
  } catch { /* storage blocked */ }
}

// First-week checklist (#1457): set a goal, log the first hour, join your
// school, invite a friend. Finishing it earns the Off to a Great Start badge.
// The Dashboard shows it to new students only (isNewAccount()).
export default function FirstWeekCard({ user, schoolGoalHours = 0 }) {
  const { goals, logs, invite, friendsInvited, earned, earnBadge } = useData()
  const userId = user?.id || 'local'
  const [hidden, setHidden] = useState(() => readFlag(DISMISS_KEY, userId))
  const [shared, setShared] = useState(() => readFlag(SHARED_KEY, userId))
  const [note, setNote] = useState('')

  const canInvite = !!invite?.code
  const steps = firstWeekSteps({ goals, logs, schoolId: user?.schoolId, schoolGoalHours, canInvite, friendsInvited, shared })
  const done = allDone(steps)
  const hasBadge = earned.includes(FIRST_WEEK_BADGE)

  useEffect(() => {
    if (done && !hasBadge) earnBadge(FIRST_WEEK_BADGE)
  }, [done, hasBadge, earnBadge])

  if (hidden || (done && hasBadge)) return null

  const dismiss = () => { writeFlag(DISMISS_KEY, userId); setHidden(true) }

  const shareInvite = async () => {
    const url = inviteUrl(invite.code)
    let ok = false
    let copy = typeof navigator.share !== 'function'
    if (!copy) {
      try {
        await navigator.share({ title: 'VolunTrack', text: tr('I track my volunteer hours on VolunTrack. It is free. Join me:'), url })
        ok = true
      } catch (e) {
        // Cancelled: leave it. Sharing not available here: copy instead.
        copy = e?.name !== 'AbortError'
      }
    }
    if (copy) {
      try {
        await navigator.clipboard.writeText(url)
        ok = true
        setNote(tr('Link copied. Send it to a friend.'))
      } catch {
        setNote(url)
      }
    }
    if (ok) { writeFlag(SHARED_KEY, userId); setShared(true) }
  }

  const LABELS = {
    goal: { text: tr('Set a goal'), action: <Link to="/settings?section=profile" className="text-xs text-brand-400 hover:underline">{tr('Set one')}</Link> },
    log: { text: tr('Log your first hour'), action: <Link to="/log" className="text-xs text-brand-400 hover:underline">{tr('Log hours')}</Link> },
    school: { text: tr('Join your school or club'), action: <Link to="/settings?section=school" className="text-xs text-brand-400 hover:underline">{tr('Join')}</Link> },
    invite: { text: tr('Invite a friend'), action: <button type="button" onClick={shareInvite} className="text-xs text-brand-400 hover:underline">{tr('Share my link')}</button> },
  }
  const count = steps.filter((s) => s.done).length

  return (
    <Card className="border-brand-500/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2"><Rocket className="w-4 h-4 text-brand-500" aria-hidden="true" /> {tr('Your first week')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
            {tr('Finish these {n} steps to earn the Off to a Great Start badge.', { n: steps.length })}
          </p>
        </div>
        <button type="button" onClick={dismiss} className="text-earth-500 hover:text-earth-300 shrink-0" aria-label={tr('Not now')}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-3">
        <div className="h-2 rounded-full bg-earth-200 dark:bg-white/10 overflow-hidden" aria-hidden="true">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${(count / steps.length) * 100}%` }} />
        </div>
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('{done} of {total} done', { done: count, total: steps.length })}</p>
      </div>
      <ul className="mt-3 space-y-2">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 text-sm">
            {s.done
              ? <CheckCircle2 className="w-5 h-5 text-brand-500 shrink-0" aria-hidden="true" />
              : <Circle className="w-5 h-5 text-earth-500 shrink-0" aria-hidden="true" />}
            <span className={s.done ? 'flex-1 line-through text-earth-500' : 'flex-1'}>
              {LABELS[s.id].text}
              <span className="sr-only">{s.done ? ` (${tr('done')})` : ''}</span>
            </span>
            {!s.done && LABELS[s.id].action}
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-earth-500 dark:text-earth-400 break-all" role="status">{note}</p>}
    </Card>
  )
}
