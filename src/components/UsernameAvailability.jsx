import { Check, X } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// "Available" / "Already taken" next to a username box (#1824), from
// useUsernameAvailability(). Says nothing while checking or when it can't tell.
export default function UsernameAvailability({ status, id }) {
  return (
    <p id={id} className="text-xs mt-1 min-h-4" role="status" aria-live="polite">
      {status === 'available' && <span className="inline-flex items-center gap-1 text-brand-600"><Check className="w-3.5 h-3.5" aria-hidden="true" />{tr('Available')}</span>}
      {status === 'taken' && <span className="inline-flex items-center gap-1 text-red-400"><X className="w-3.5 h-3.5" aria-hidden="true" />{tr('Already taken')}</span>}
    </p>
  )
}
