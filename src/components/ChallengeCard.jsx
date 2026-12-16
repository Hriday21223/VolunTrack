import { useCallback, useEffect, useState } from 'react'
import { Flag } from 'lucide-react'
import Card from '@/components/Card.jsx'
import SchoolBadgeIcon from '@/components/SchoolBadgeIcon.jsx'
import { BADGE_ICONS, BADGE_COLORS, BADGE_NAME_MAX } from '@/lib/schoolBadges.js'

import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const BLANK = { title: '', goalHours: '', endsOn: '', badgeName: '', badgeIcon: BADGE_ICONS[0], badgeColor: BADGE_COLORS[0], badgeHours: '', leaderboard: true }
const ICON_LABELS = { Trophy: 'Trophy', Star: 'Star', Heart: 'Heart', Leaf: 'Leaf', Flame: 'Flame', Medal: 'Medal', Sparkles: 'Sparkles', Award: 'Ribbon' }
const COLOR_LABELS = { amber: 'Gold', green: 'Green', blue: 'Blue', rose: 'Pink', purple: 'Purple' }
const fmtDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// Group challenge (#531): one shared hour goal for the whole school. Students
// see the progress bar and their own share; advisers (`manage`) can start one
// or end the running one. Only counts are shown, never who logged what.
// #1500: students join (opt-in) and, each time, choose whether to be on that
// challenge's leaderboard; an adviser can add a custom badge for joined
// students who log enough approved hours inside it.
export default function ChallengeCard({ manage = false, className = '' }) {
  const [challenge, setChallenge] = useState(undefined)
  const [form, setForm] = useState(BLANK)
  const [onBoard, setOnBoard] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetch(`${apiUrl}/school/challenge`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : { challenge: null }))
      .then((d) => setChallenge(d.challenge || null))
      .catch(() => setChallenge(null))
  }, [])
  useEffect(() => { load() }, [load])

  if (challenge === undefined) return null
  if (!challenge && !manage) return null

  const start = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${apiUrl}/school/challenge`, {
        method: 'POST',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        // The device's date: the server's is already tomorrow in the US evening (#1358).
        body: JSON.stringify({ ...form, goalHours: Number(form.goalHours), badgeHours: Number(form.badgeHours), startsOn: todayLocal() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not start the challenge.')
      setChallenge(data.challenge)
      setForm(BLANK)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const end = async () => {
    if (!window.confirm(tr('End this challenge now? Students will stop seeing it.'))) return
    setBusy(true); setError('')
    try {
      // Only hide it once the server has ended it; otherwise students still see it.
      const res = await fetch(`${apiUrl}/school/challenge/${challenge.id}`, { method: 'DELETE', headers: auth() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not end the challenge.'))
      setChallenge(null)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const member = async (action) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/school/challenge/${challenge.id}/${action}`, {
        method: 'POST',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ onBoard }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      setChallenge(d.challenge || null)
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  if (!challenge) {
    return (
      <Card className={className}>
        <h3 className="font-semibold flex items-center gap-2"><Flag className="w-4 h-4 text-brand-600" />{' '}{tr('Start a group challenge')}</h3>
        <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5 mb-3">{tr('A shared goal for all your students, like “500 hours together by Dec 1”. Everyone sees one progress bar fill up as anyone logs hours.')}</p>
        <form onSubmit={start} className="grid sm:grid-cols-[1fr,8rem,10rem,auto] gap-2">
          <input className="input" placeholder={tr('Fall food drive')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={120} />
          <input className="input" type="number" min="1" placeholder={tr('Hours')} value={form.goalHours} onChange={(e) => setForm({ ...form, goalHours: e.target.value })} required />
          <input className="input" type="date" value={form.endsOn} min={todayLocal()} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} required aria-label={tr('End date')} />
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? tr('Starting…') : tr('Start')}</button>
          <label className="sm:col-span-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.leaderboard} onChange={(e) => setForm({ ...form, leaderboard: e.target.checked })} />
            {tr('Show a leaderboard (only students who choose to be on it; first name and last initial)')}
          </label>
          <fieldset className="sm:col-span-4 rounded-xl border border-earth-200 dark:border-earth-800 p-3">
            <legend className="text-sm font-semibold px-1">{tr('Custom badge (optional)')}</legend>
            <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">{tr('Students who join and log this many approved hours during the challenge earn it. They keep it after it ends.')}</p>
            <div className="flex flex-wrap items-center gap-2">
              <SchoolBadgeIcon icon={form.badgeIcon} color={form.badgeColor} size="sm" earned={Boolean(form.badgeName)} />
              <input className="input flex-1 min-w-[10rem]" placeholder={tr('Badge name, like “Food Drive Hero”')} value={form.badgeName} maxLength={BADGE_NAME_MAX} onChange={(e) => setForm({ ...form, badgeName: e.target.value })} />
              <select className="input w-auto" value={form.badgeIcon} onChange={(e) => setForm({ ...form, badgeIcon: e.target.value })} aria-label={tr('Badge icon')}>
                {BADGE_ICONS.map((i) => <option key={i} value={i}>{tr(ICON_LABELS[i])}</option>)}
              </select>
              <select className="input w-auto" value={form.badgeColor} onChange={(e) => setForm({ ...form, badgeColor: e.target.value })} aria-label={tr('Badge color')}>
                {BADGE_COLORS.map((c) => <option key={c} value={c}>{tr(COLOR_LABELS[c])}</option>)}
              </select>
              <input className="input w-28" type="number" min="0.25" step="0.25" placeholder={tr('Hours each')} value={form.badgeHours} required={Boolean(form.badgeName)} onChange={(e) => setForm({ ...form, badgeHours: e.target.value })} />
            </div>
          </fieldset>
        </form>
        {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
      </Card>
    )
  }

  const pct = Math.min(100, (challenge.hours / challenge.goalHours) * 100)
  const done = challenge.hours >= challenge.goalHours
  return (
    <Card className={className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 flex items-center gap-1.5"><Flag className="w-3.5 h-3.5" /> {tr('Group challenge')}</p>
          <h3 className="font-display font-semibold mt-0.5 truncate">{challenge.title}</h3>
        </div>
        {manage && <button type="button" className="btn-ghost btn-sm shrink-0" onClick={end} disabled={busy}>{tr('End')}</button>}
      </div>
      <div className="mt-3 h-3 rounded-full bg-earth-100 dark:bg-earth-800 overflow-hidden">
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-sm">
        <strong>{tr('{h} of {g} hours together', { h: challenge.hours, g: challenge.goalHours })}</strong>
        {done ? ` · ${tr('Goal reached! 🎉')}` : ` · ${tr('ends {date}', { date: fmtDate(challenge.endsOn) })}`}
      </p>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-0.5">
        {tr('{n} students taking part', { n: challenge.participants })}
        {challenge.myHours != null && ` · ${challenge.myHours > 0 ? tr('you added {h} hours', { h: challenge.myHours }) : tr('log hours to add yours')}`}
      </p>
      {challenge.badge && (
        <div className="mt-3 flex items-center gap-3 rounded-xl bg-earth-50 dark:bg-earth-900/40 p-2.5">
          <SchoolBadgeIcon icon={challenge.badge.icon} color={challenge.badge.color} size="sm" earned={Boolean(challenge.badgeEarned)} />
          <p className="text-sm min-w-0">
            <strong>{challenge.badge.name}</strong>
            {' · '}
            {challenge.badgeEarned ? tr('You earned this badge! 🎉')
              : challenge.joined ? tr('{have} of {need} approved hours to earn it', { have: challenge.myApproved, need: challenge.badge.hours })
                : tr('Join and log {need} approved hours to earn it', { need: challenge.badge.hours })}
          </p>
        </div>
      )}
      {manage && (
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">
          {tr('{n} joined', { n: challenge.members })}
          {challenge.badge && ` · ${tr('{n} earned the badge', { n: challenge.badgesEarned })}`}
        </p>
      )}
      {!manage && challenge.joined === false && (
        <div className="mt-3 space-y-2">
          {challenge.leaderboard && challenge.canBeOnBoard && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={onBoard} onChange={(e) => setOnBoard(e.target.checked)} />
              <span>{tr('Show me on this challenge’s leaderboard (first name and last initial)')}</span>
            </label>
          )}
          <button type="button" className="btn-primary btn-sm" onClick={() => member('join')} disabled={busy}>{tr('Join the challenge')}</button>
        </div>
      )}
      {!manage && challenge.joined && (
        <p className="mt-3 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-brand-700 dark:text-brand-300 font-semibold">{tr('You’re in this challenge')}</span>
          {challenge.leaderboard && challenge.canBeOnBoard && (
            <span className="text-earth-500 dark:text-earth-400">{challenge.onBoard ? tr('You’re on the leaderboard') : tr('You’re not on the leaderboard')}</span>
          )}
          <button type="button" className="btn-ghost btn-sm" onClick={() => member('leave')} disabled={busy}>{tr('Leave the challenge')}</button>
        </p>
      )}
      {challenge.leaderboard && Array.isArray(challenge.board) && (
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-earth-500 dark:text-earth-400">{tr('Leaderboard · approved hours')}</p>
          {challenge.board.length === 0
            ? <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{tr('No one on the leaderboard yet.')}</p>
            : (
              <ol className="mt-1 space-y-1">
                {challenge.board.map((r, i) => (
                  <li key={i} className={`flex items-center justify-between text-sm rounded-lg px-2 py-1 ${r.isMe ? 'bg-brand-50 dark:bg-brand-900/30 font-semibold' : ''}`}>
                    <span>{r.rank}. {r.name}{r.isMe ? ` (${tr('you')})` : ''}</span>
                    <span>{tr('{h} hrs', { h: r.hours })}</span>
                  </li>
                ))}
              </ol>
            )}
        </div>
      )}
      {error && <p className="text-sm text-red-500 mt-2" role="alert">{error}</p>}
    </Card>
  )
}
