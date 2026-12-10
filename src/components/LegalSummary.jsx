import { Link } from 'react-router-dom'
import { ScrollText } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { legalSummaryFor, legalAudienceFor } from '@/lib/legal.js'

// "The short version" of the Terms and Privacy Policy (#689), shown above
// the "I agree" box so the key points are read, not skipped. `role` picks the
// version for that kind of account (#821).
export default function LegalSummary({ role, points }) {
  const list = points || legalSummaryFor(role)
  const forQs = legalAudienceFor(role) ? `?for=${legalAudienceFor(role)}` : ''
  return (
    <div className="rounded-xl border border-earth-200 dark:border-white/10 bg-earth-50 dark:bg-white/5 p-3 text-sm">
      <p className="font-semibold flex items-center gap-1.5"><ScrollText className="w-4 h-4 text-brand-600" aria-hidden="true" />{tr('The short version')}</p>
      <ul className="mt-2 space-y-1.5 list-disc pl-5 text-earth-700 dark:text-earth-300">
        {list.map((p) => <li key={p}>{tr(p)}</li>)}
      </ul>
      <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">
        {tr('The full')}{' '}
        <Link to={`/terms${forQs}`} target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Terms of Service')}</Link>
        {' '}{tr('and')}{' '}
        <Link to={`/privacy${forQs}`} target="_blank" className="text-brand-700 dark:text-brand-300 font-medium hover:underline">{tr('Privacy Policy')}</Link>
        {' '}{tr('are what count.')}
      </p>
    </div>
  )
}
