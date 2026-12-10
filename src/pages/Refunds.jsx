import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'

// The refund policy (#1325). Terms → Cancellation and Refunds says the same
// thing in short and links here; keep the two in step.
export const REFUNDS_UPDATED = 'December 10, 2026'

const mail = (
  <a href="mailto:volunteertrackinfo@gmail.com" className="text-brand-700 dark:text-brand-300 hover:underline font-medium">volunteertrackinfo@gmail.com</a>
)

export default function Refunds() {
  useSeo({
    title: 'Refund Policy',
    description: 'How cancelling and refunds work for paid VolunTrack school and organization accounts.',
    path: '/refunds',
  })

  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/terms" className="btn-ghost hidden sm:inline-flex">Terms</Link>
        <Link to="/login" className="btn-ghost"><ArrowLeft className="w-4 h-4" /> Back to sign in</Link>
      </PublicHeader>

      <main className="max-w-3xl mx-auto px-4 md:px-8 pb-20">
        <h1 className="text-3xl md:text-4xl font-bold text-center">Refund Policy</h1>
        <p className="text-center text-earth-500 dark:text-earth-400 mt-2 text-sm">Last updated: {REFUNDS_UPDATED}</p>

        <Card className="mt-10 space-y-6 text-sm text-earth-700 dark:text-earth-200">
          <Section title="Who this is for">
            <p>This policy is for schools and organizations that pay for VolunTrack. Student, volunteer and parent accounts and free clubs are free, so there is nothing to refund. Students, volunteers and parents keep their own accounts and the hours in them whatever a school or organization decides.</p>
          </Section>

          <Section title="How to cancel">
            <p>The main account of a school or organization can cancel at any time by emailing {mail} from the account&apos;s contact email. Tell us the account&apos;s name or account ID. We then email the account&apos;s contact the refund worked out under this policy and a link to confirm the cancellation; the date we received your request is used for the refund. Nothing changes until you confirm. Once you confirm, your account is locked, any unpaid invoices are cancelled, and we email you a copy of every invoice you&apos;ve paid and your refund statement.</p>
          </Section>

          <Section title="Cancelling part way through a period you paid for">
            <p>You get back the months you haven&apos;t used: what you paid for the period, divided by the number of months in it, times the months left. The month in which we receive your request counts as used, and your account keeps working until the end of that month. For example, on a yearly plan of $1,200 that started January 1, a request on August 20 uses January to August, so September to December come back: $1,200 ÷ 12 × 4 = $400. On a monthly plan, the month you cancel in is used, so there is nothing to refund for it.</p>
          </Section>

          <Section title="Periods you paid ahead that haven't started">
            <p>If you paid ahead for future periods, each one that hasn&apos;t started yet is refunded in full: the amount you actually paid for it. You can also cancel an unpaid pay-ahead invoice yourself from your billing page before its period starts, and nothing is owed for it. Periods you keep stay at the price you paid.</p>
          </Section>

          <Section title="How the amount is worked out">
            <p>Refunds are based on the amount you actually paid for a period, after any discount, coupon or referral credit, and including any tax charged on it. The sign-up fee, and any other one-time fee shown on its own line, is not refundable. Nothing is owed for a period you haven&apos;t paid for yet.</p>
          </Section>

          <Section title="How and when you get it">
            <p>Refunds go back the same way you paid: to the bank account a transfer came from, or to the card used. Please allow 24–48 hours after you confirm the cancellation for us to send it, and in every case we send it within 30 days. Your bank or card company may take a few extra days to show it.</p>
          </Section>

          <Section title="Mistakes and double payments">
            <p>If you paid the same invoice twice, or paid more than the invoice asked for, we return the extra the same way, within 30 days of finding it, whether or not you cancel.</p>
          </Section>

          <Section title="Questions">
            <p>Questions about a refund go to {mail}. This policy is part of our{' '}
              <Link to="/terms" className="text-brand-700 dark:text-brand-300 hover:underline font-medium">Terms of Service</Link>.
            </p>
          </Section>
        </Card>
      </main>

      <Footer />
    </div>
  )
}

function Section({ title, children }) {
  return (
    <div>
      <h2 className="font-display font-semibold text-base mb-1.5">{title}</h2>
      {children}
    </div>
  )
}
