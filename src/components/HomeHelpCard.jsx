import { useState } from 'react'
import { Hand, Medal, HelpCircle } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { PVSA_GROUPS } from '@/lib/freeTools.js'
import { readPvsaGroup, savePvsaGroup } from '@/lib/pvsaGroup.js'
import { tr } from '@/lib/i18n.js'

const GROUP_LABELS = {
  kids: () => tr('Ages 5–10'),
  teens: () => tr('Ages 11–15'),
  young: () => tr('Ages 16–25'),
  adults: () => tr('Ages 26 and up'),
}

// Plain words for two things students asked about (#1795): the Volunteer
// button at the top of Home, and the PVSA age that "stays on this device".
// The age can be changed here too (same device-only setting as the card).
export default function HomeHelpCard() {
  const [group, setGroup] = useState(readPvsaGroup)
  const pick = (value) => { setGroup(value); savePvsaGroup(value) }
  return (
    <Card>
      <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><HelpCircle className="w-4 h-4 text-brand-600" />{' '}{tr('What things on Home mean')}</h3>
      <div className="space-y-4 text-sm">
        <div className="flex gap-3">
          <Hand className="w-4 h-4 mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
          <p className="text-earth-600 dark:text-earth-300">
            <span className="font-semibold">{tr('The Volunteer button')}</span>{' '}
            {tr('at the top of Home shows events that need volunteers right now, so you can sign up for one. Tap it again to go back to your hours.')}
          </p>
        </div>
        <div className="flex gap-3">
          <Medal className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
          <div className="flex-1">
            <p className="text-earth-600 dark:text-earth-300">
              <span className="font-semibold">{tr('PVSA age group')}</span>{' '}
              {tr('decides how many hours you need for the President’s Volunteer Service Award. We save it only on this phone or computer, not in your account, so on a new device you pick it again.')}
            </p>
            <select className="input mt-2 max-w-xs" aria-label={tr('PVSA age group')} value={group} onChange={(e) => pick(e.target.value)}>
              <option value="">{tr('Not picked yet')}</option>
              {PVSA_GROUPS.map((g) => <option key={g.id} value={g.id}>{GROUP_LABELS[g.id]()}</option>)}
              <option value="none">{tr('Don’t show the PVSA')}</option>
            </select>
          </div>
        </div>
      </div>
    </Card>
  )
}
