import { Clock } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// View-only while a payment is pending at the bank (#1323): the admin marked
// it pending, so the account is open to look at but not to change.
export default function PendingLimitedNotice({ className = '' }) {
  return (
    <div role="status" data-testid="pending-limited" className={`p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sm flex items-start gap-2 ${className}`}>
      <Clock className="w-4 h-4 mt-0.5 shrink-0 text-sky-500" aria-hidden="true" />
      <span>{tr('Your payment is pending at the bank. You can see everything, but changes are paused until it clears.')}</span>
    </div>
  )
}
