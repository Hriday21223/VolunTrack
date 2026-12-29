import { Info } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { isNativeApp } from '@/lib/platform.js'
import { useCardPayments } from '@/lib/cardPayments.js'

/**
 * "How paying works" on a school's Setup → Billing and an organization's
 * billing (#1800). Payments are manual: a bank transfer, then *I've paid this*
 * with the bank's confirmation number, and our team marks the invoice Paid
 * once the money is found. Card only when Stripe is set up (and never in the
 * phone apps). Admin → Money tells the same story from our side; keep the two
 * in step. Text only: it changes nothing about how paying works.
 * `canPay` is false for a school co-admin, who can't claim or pay by card.
 */
export default function HowPaymentWorks({ canPay = true, className = '' }) {
  const card = useCardPayments() && !isNativeApp
  return (
    <div className={`text-sm rounded-xl bg-earth-500/5 p-3 ${className}`} data-testid="how-payment-works">
      <p className="font-medium flex items-center gap-2">
        <Info className="w-4 h-4 text-brand-600" aria-hidden="true" />{' '}{tr('How paying works')}
      </p>
      <ol className="mt-2 list-decimal pl-5 space-y-1 text-earth-600 dark:text-earth-300">
        <li>{tr('We email each invoice, and it shows here too.')}</li>
        <li>{tr('Pay by bank transfer to the details under How to pay. Put the reference on the payment so we can match it.')}</li>
        <li>{tr('Then press “I’ve paid this” under the invoice and type the bank’s confirmation number.')}</li>
        <li>{tr('Our team checks the bank and marks the invoice Paid. Until we find the payment it stays Not paid yet, which can take a few business days. If we can’t match it, we’ll email you and you can send the number again.')}</li>
      </ol>
      {card && (
        <p className="mt-2 text-earth-600 dark:text-earth-300">{tr('Or press Pay by card to pay through Stripe. A card payment turns the invoice Paid by itself within a minute.')}</p>
      )}
      {!canPay && (
        <p className="mt-2 text-xs text-earth-500">{tr('Only the main school account can press “I’ve paid this” or pay by card.')}</p>
      )}
    </div>
  )
}
