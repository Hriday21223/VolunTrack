import { PICTURES } from '@/lib/pictureKey.js'
import { tr } from '@/lib/i18n.js'

// Shown once, right after a picture key is saved: the 4 pictures in order,
// big enough to screenshot. Never stored or sent anywhere: it lives only in
// the page's memory until they tap Done.
export default function PictureKeySummary({ picks, onDone }) {
  return (
    <div className="mt-4 rounded-2xl border border-brand-500/40 bg-brand-500/10 p-4 text-center space-y-3">
      <p className="font-semibold">{tr('This is your picture key')}</p>
      <ol className="flex items-center justify-center gap-2 sm:gap-3" aria-label={tr('This is your picture key')}>
        {picks.map((p, i) => (
          <li key={i} className="flex flex-col items-center">
            <span className="text-[11px] font-bold text-earth-400">{i + 1}</span>
            <span className="text-4xl sm:text-5xl leading-none" aria-hidden="true">{PICTURES[p]}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-earth-400">{tr('Take a screenshot to save it. Keep it somewhere only you can see.')}</p>
      <button type="button" className="btn-primary" onClick={onDone}>{tr('Done')}</button>
    </div>
  )
}
