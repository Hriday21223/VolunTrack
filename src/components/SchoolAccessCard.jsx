import { ShieldCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

// Your access for a school's own staff (#1788): the main adviser next to a
// school helper (role school_staff). Keep in step with the routes that are
// requireAuth('school') only in server/routes/school.js.
export default function SchoolAccessCard({ role }) {
  const main = role === 'school'
  return (
    <Card data-testid="school-access-card">
      <h3 className="font-display font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-brand-600" />{' '}{tr('Your access')}</h3>
      <p className="text-sm font-medium">{main ? tr('You’re the main adviser.') : tr('You’re a school helper.')}</p>
      <dl className="mt-3 space-y-3 text-sm">
        <div>
          <dt className="font-medium">{tr('Main adviser and school helpers')}</dt>
          <dd className="text-earth-500 dark:text-earth-400">{tr('See students and their hours, approve or send back hours, run reports, message students, post school events and manage clubs.')}</dd>
        </div>
        <div>
          <dt className="font-medium">{tr('Main adviser only')}</dt>
          <dd className="text-earth-500 dark:text-earth-400">{tr('School setup (requirements, sign-in, branding, billing), adding or removing school helpers, changing the school code, handing the school to someone else, moving students up a grade and leaderboard settings.')}</dd>
        </div>
      </dl>
      {!main && <p className="mt-3 text-sm text-earth-500 dark:text-earth-400">{tr('Your main adviser can limit you to some clubs. Ask them if you need more.')}</p>}
      <p className="mt-3 text-xs text-earth-500 dark:text-earth-400">{tr('Approval history shows who approved which hours, and opening student records is logged.')}</p>
    </Card>
  )
}
