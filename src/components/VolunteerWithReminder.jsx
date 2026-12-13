import { useState } from 'react'
import { Link } from 'react-router-dom'
import { HeartHandshake, X, ArrowRight } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { readVolunteerWith, clearVolunteerWith, volunteerWithPath } from '@/lib/volunteerWith.js'

// After opening a friend's "Volunteer with me" link (#1445) and then making
// an account or signing in elsewhere, the dashboard brings them back to that
// event. Gone once they sign up for it (Opportunities clears it) or close it.
export default function VolunteerWithReminder() {
  const [saved, setSaved] = useState(() => readVolunteerWith())
  if (!saved) return null
  const dismiss = () => { clearVolunteerWith(); setSaved(null) }
  return (
    <Card className="border-brand-500/30 flex items-start gap-3">
      <HeartHandshake className="w-6 h-6 text-brand-500 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="font-semibold">
          {saved.name ? tr('{name} invited you to volunteer with them', { name: saved.name }) : tr('A friend invited you to volunteer with them')}
        </p>
        {saved.title && <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5 truncate">{saved.title}</p>}
        <Link to={volunteerWithPath(saved.code, saved.taskId)} className="btn-primary btn-sm mt-3">
          {tr('See the event and sign up')} <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
      <button type="button" onClick={dismiss} className="text-earth-500 hover:text-earth-300" aria-label={tr('Close')}>
        <X className="w-4 h-4" />
      </button>
    </Card>
  )
}
