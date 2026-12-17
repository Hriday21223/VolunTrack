import { useEffect, useState } from 'react'
import { MessageSquareHeart } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { hasServerSession, getKindWords, setKindWordShown } from '@/lib/portfolio.js'
import { fmtDate } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// Kind words (#1530): every thank-you from an event host and every note a
// supervisor left when signing off, kept in one place. The student picks up
// to five to quote on their volunteer portfolio, shown by role, never the
// writer's name.
export default function KindWordsCard() {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const signedIn = hasServerSession()

  useEffect(() => {
    if (!signedIn) return
    getKindWords().then(setState).catch(() => setState(null))
  }, [signedIn])

  if (!state || state.words.length === 0) return null
  const shownCount = state.words.filter((w) => w.shown).length

  const toggle = async (w) => {
    setBusy(`${w.kind}:${w.id}`)
    setError('')
    try {
      setState(await setKindWordShown(w.kind, w.id, !w.shown))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2">
        <MessageSquareHeart className="w-4 h-4 text-brand-600" />{' '}{tr('Kind words')}
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">
        {tr('Notes from the people you volunteered with. Show up to {n} on your volunteer portfolio.', { n: state.maxShown })}
      </p>
      <ul className="mt-3 space-y-3">
        {state.words.map((w, i) => (
          <li key={`${w.kind}:${w.id}`} style={{ animationDelay: `${Math.min(i, 6) * 70}ms` }} className="fade-in-up rounded-xl border border-earth-100 dark:border-[#1f2e25] p-3">
            <p className="text-sm whitespace-pre-wrap break-words">&ldquo;{w.message}&rdquo;</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-earth-500 dark:text-earth-400">
                {w.kind === 'thanks' ? tr('Event organizer') : tr('Supervisor')}
                {w.what ? ` · ${w.what}` : ''}
                {w.date ? ` · ${fmtDate(w.date)}` : ''}
              </span>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={w.shown}
                  disabled={busy === `${w.kind}:${w.id}` || (!w.shown && shownCount >= state.maxShown)}
                  onChange={() => toggle(w)}
                />
                {tr('Show on my portfolio')}
              </label>
            </div>
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-2" role="alert">{error}</p>}
      <p className="text-xs text-earth-400 mt-3">{tr('Your portfolio shows only the words, the activity and “Event organizer” or “Supervisor”, never their name. It shows them only while your portfolio is on.')}</p>
    </Card>
  )
}
