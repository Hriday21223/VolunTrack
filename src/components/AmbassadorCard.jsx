import { useState } from 'react'
import { Award, Copy, Check } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useData } from '@/hooks/useData.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { inviteUrl } from '@/lib/invite.js'
import { tr } from '@/lib/i18n.js'

// The invite badges, in order (src/lib/achievements.js). Recognition only.
const TIERS = [
  { n: 1, name: () => tr('Bring a Friend') },
  { n: 5, name: () => tr('Team Builder') },
  { n: 10, name: () => tr('VolunTrack Ambassador') },
]

// Ambassadors (#1805, optional feature ambassadors): a student's progress
// toward the invite badges, with their link. Counts only, never who joined.
// Under-13s have no invite link (server/routes/invites.js), so no card.
export default function AmbassadorCard() {
  const on = useFeature('ambassadors')
  const { invite, friendsInvited } = useData()
  const [copied, setCopied] = useState(false)

  if (!on || !invite?.code) return null
  const next = TIERS.find((t) => friendsInvited < t.n)
  const copy = async () => {
    try { await navigator.clipboard.writeText(inviteUrl(invite.code)); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* blocked */ }
  }

  return (
    <Card data-testid="ambassador-card">
      <h3 className="font-display font-semibold flex items-center gap-2"><Award className="w-4 h-4 text-amber-500" aria-hidden="true" /> {tr('Ambassadors')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
        {next
          ? tr('{n} friends joined with your link. {left} more for the {badge} badge.', { n: friendsInvited, left: next.n - friendsInvited, badge: next.name() })
          : tr('{n} friends joined with your link. You’re a VolunTrack Ambassador. Thank you!', { n: friendsInvited })}
      </p>
      <ol className="mt-3 flex flex-wrap gap-2 text-xs">
        {TIERS.map((t) => (
          <li key={t.n} className={`rounded-full px-3 py-1 border ${friendsInvited >= t.n ? 'border-amber-500/50 bg-amber-500/10 text-amber-300' : 'border-white/10 text-earth-400'}`}>
            {t.name()} · {t.n}
          </li>
        ))}
      </ol>
      <button type="button" onClick={copy} className="btn-secondary btn-sm mt-3" data-no-success>
        {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
        {copied ? tr('Link copied') : tr('Copy my invite link')}
      </button>
      <p className="hint mt-2">{tr('Badges and a thank-you only. There are no prizes or money.')}</p>
    </Card>
  )
}
