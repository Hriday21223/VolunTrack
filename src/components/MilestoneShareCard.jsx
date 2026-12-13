import { PartyPopper, Share2, X } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// "You hit 50 volunteer hours!" (#1443): offered once per milestone on the
// dashboard, opening the Story picture in Share my hours.
export default function MilestoneShareCard({ milestone, onShare, onDismiss }) {
  return (
    <div className="relative mb-4 rounded-2xl border border-brand-500/40 bg-brand-500/10 p-4">
      <button type="button" onClick={onDismiss} aria-label={tr('Not now')} className="absolute right-2 top-2 p-1.5 text-earth-400 hover:text-earth-200">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      <p className="font-display font-semibold flex items-center gap-2 pr-8">
        <PartyPopper className="w-5 h-5 text-brand-500" aria-hidden="true" /> {tr('You hit {n} volunteer hours!', { n: milestone })}
      </p>
      <p className="mt-1 text-sm text-earth-600 dark:text-earth-300">{tr('Share it on your Instagram Story. We made the picture for you; it’s made on your device and nothing is posted unless you share it.')}</p>
      <button type="button" onClick={onShare} className="btn-primary btn-sm mt-3"><Share2 className="w-3.5 h-3.5" /> {tr('Make my Story')}</button>
    </div>
  )
}
