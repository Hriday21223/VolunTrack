import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BadgeCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ClubPlanCard from '@/components/ClubPlanCard.jsx'
import { fmtDate } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const PERIOD_LABELS = {
  monthly: () => tr('per month'),
  yearly: () => tr('per year'),
  one_time: () => tr('one time'),
}

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 py-2 border-t border-earth-100 dark:border-white/5 first:border-t-0">
      <dt className="text-sm text-earth-500 dark:text-earth-400">{label}</dt>
      <dd className="text-sm font-medium text-right">{children}</dd>
    </div>
  )
}

// Setup → Billing's plan card (#1797): the plan, students used against the
// limit, the price, when it renews, the next invoice and how to move up.
// Reads GET /api/school/billing/plan (server/billingPlan.js).
export default function PlanSummaryCard({ onUpgraded }) {
  const [plan, setPlan] = useState(null)
  const [failed, setFailed] = useState(false)

  const load = () => {
    fetch(`${apiUrl}/school/billing/plan`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('failed'))))
      .then((d) => { setPlan(d.plan); setFailed(false) })
      .catch(() => setFailed(true))
  }
  useEffect(load, [])

  if (failed) return <Card><p role="alert" className="text-sm text-red-500">{tr('Could not load your plan.')}</p></Card>
  if (!plan) return null

  const planName = plan.kind === 'club' ? tr('Free club plan') : plan.kind === 'organization' ? tr('Paid by your organization') : tr('School plan')
  const students = plan.studentLimit
    ? tr('{n} of {limit}', { n: plan.studentCount, limit: plan.studentLimit })
    : tr('{n} (no limit)', { n: plan.studentCount })
  const price = plan.price?.free
    ? tr('Free')
    : plan.price
      ? `${plan.price.amount}${plan.price.period ? ` ${PERIOD_LABELS[plan.price.period]()}` : ''}`
      : plan.kind === 'school' ? tr('As on your invoice') : '—'

  return (
    <div className="space-y-4" data-testid="plan-summary">
      <Card>
        <h3 className="font-semibold mb-2 flex items-center gap-2"><BadgeCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Your plan')}</h3>
        <dl>
          <Row label={tr('Plan')}>{planName}{plan.organizationName ? ` · ${plan.organizationName}` : ''}</Row>
          <Row label={tr('Students')}>{students}</Row>
          {plan.kind !== 'organization' && <Row label={tr('Price')}>{price}</Row>}
          {plan.trialEndsAt && <Row label={tr('Free trial ends')}>{fmtDate(plan.trialEndsAt)}</Row>}
          {plan.kind === 'school' && (
            <Row label={plan.renewalStopped ? tr('Plan ends') : tr('Renews on')}>
              {plan.renewsOn ? fmtDate(plan.renewsOn) : tr('Not set yet')}
            </Row>
          )}
          {plan.nextInvoice && (
            <Row label={tr('Next invoice')}>
              {plan.nextInvoice.number}{plan.nextInvoice.dueDate ? ` · ${tr('due {date}', { date: fmtDate(plan.nextInvoice.dueDate) })}` : ''}
            </Row>
          )}
        </dl>
        {plan.kind === 'organization' && (
          <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{tr('Your organization pays for your school, so there is nothing for you to pay here.')}</p>
        )}
        {plan.kind === 'school' && (
          <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{tr('Nothing is ever charged automatically. Each period gets an invoice, listed below.')}</p>
        )}
      </Card>

      {plan.kind === 'club' && (
        <ClubPlanCard count={plan.studentCount} limit={plan.studentLimit} canUpgrade onUpgraded={(d) => { load(); onUpgraded?.(d) }} />
      )}

      {plan.kind !== 'organization' && (
        <Card>
          <h3 className="font-semibold mb-2">{tr('Compare plans')}</h3>
          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            <div className={`rounded-xl border p-3 ${plan.kind === 'club' ? 'border-brand-500' : 'border-earth-200 dark:border-white/10'}`}>
              <p className="font-medium">{tr('Free club')}{plan.kind === 'club' ? ` · ${tr('Your plan')}` : ''}</p>
              <ul className="mt-1 space-y-0.5 text-earth-600 dark:text-earth-300">
                <li>• {tr('Up to {n} students', { n: 50 })}</li>
                <li>• {tr('One adviser and one co-adviser')}</li>
                <li>• {tr('Every school feature')}</li>
                <li>• {tr('Free')}</li>
              </ul>
            </div>
            <div className={`rounded-xl border p-3 ${plan.kind === 'school' ? 'border-brand-500' : 'border-earth-200 dark:border-white/10'}`}>
              <p className="font-medium">{tr('School plan')}{plan.kind === 'school' ? ` · ${tr('Your plan')}` : ''}</p>
              <ul className="mt-1 space-y-0.5 text-earth-600 dark:text-earth-300">
                <li>• {tr('Unlimited students')}</li>
                <li>• {tr('More co-advisers')}</li>
                <li>• {tr('Every school feature')}</li>
                <li>• {tr('Priced for your school, invoiced')}</li>
              </ul>
            </div>
          </div>
          {plan.kind === 'club' && (
            <p className="text-xs text-earth-500 dark:text-earth-400 mt-3">
              {tr('To move up, type an upgrade code above or')}{' '}<Link to="/contact?topic=school" className="text-brand-700 dark:text-brand-300 hover:underline">{tr('contact us for a quote')}</Link>
            </p>
          )}
        </Card>
      )}
    </div>
  )
}
