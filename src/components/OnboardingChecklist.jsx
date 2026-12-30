import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Circle, ListChecks, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const DISMISS_KEY = 'voluntrack:onboarding-dismissed'

// Step ids come from server/onboardingSteps.js.
const STEPS = {
  school_contact: { text: () => tr('Add an email for student questions'), to: '/school/dashboard/setup/branding' },
  school_rules: { text: () => tr('Set your hours rules and goal'), to: '/school/dashboard/setup/requirements' },
  school_students: { text: () => tr('Invite your first students'), to: '/school/dashboard/students/add' },
  school_helper: { text: () => tr('Add a co-adviser (optional)'), to: '/school/dashboard/setup/staff' },
  school_hours: { text: () => tr('Approve your first hours'), to: '/school/dashboard/students/review' },
  org_profile: { text: () => tr('Fill in your profile'), to: '/organization/dashboard/profile' },
  org_schools: { text: () => tr('Invite your first school'), to: '/organization/dashboard/invites' },
  org_rules: { text: () => tr('Set hours rules for your schools'), to: '/organization/dashboard/requirements' },
  tm_profile: { text: () => tr('Tell volunteers about yourself'), to: '/settings?section=profile' },
  tm_task: { text: () => tr('Post your first event'), to: '/my-tasks' },
  tm_signup: { text: () => tr('Get your first sign-up'), to: '/my-tasks' },
}

function dismissed(userId) {
  try { return !!JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}')[userId] } catch { return false }
}

// Getting-started checklist (#1805, optional feature onboarding_checklist)
// for schools, co-advisers, organizations and Task Makers. Hides itself when
// every step is done or the person closes it (this device).
export default function OnboardingChecklist({ user, className = '' }) {
  const on = useFeature('onboarding_checklist')
  const userId = user?.id || ''
  const [steps, setSteps] = useState(null)
  const [hidden, setHidden] = useState(() => dismissed(userId))

  useEffect(() => {
    if (!on || hidden) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let live = true
    fetch(`${apiUrl}/growth/onboarding`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && Array.isArray(d?.steps)) setSteps(d.steps.filter((s) => STEPS[s.id])) })
      .catch(() => {})
    return () => { live = false }
  }, [on, hidden])

  if (!on || hidden || !steps || steps.length === 0 || steps.every((s) => s.done)) return null

  const dismiss = () => {
    try {
      const all = JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}')
      all[userId] = true
      localStorage.setItem(DISMISS_KEY, JSON.stringify(all))
    } catch { /* storage blocked */ }
    setHidden(true)
  }
  const count = steps.filter((s) => s.done).length

  return (
    <Card className={`border-brand-500/30 ${className}`} data-testid="onboarding-checklist">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2"><ListChecks className="w-4 h-4 text-brand-500" aria-hidden="true" /> {tr('Getting started')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{tr('A few first steps. Each one ticks itself off when it’s done.')}</p>
        </div>
        <button type="button" onClick={dismiss} className="text-earth-500 hover:text-earth-300 shrink-0" aria-label={tr('Not now')}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-3">
        <div className="h-2 rounded-full bg-earth-200 dark:bg-white/10 overflow-hidden" aria-hidden="true">
          <div className="h-full bg-brand-500 transition-all" style={{ width: `${(count / steps.length) * 100}%` }} />
        </div>
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('{done} of {total} done', { done: count, total: steps.length })}</p>
      </div>
      <ul className="mt-3 space-y-2">
        {steps.map((s) => (
          <li key={s.id} className="flex items-center gap-3 text-sm">
            {s.done
              ? <CheckCircle2 className="w-5 h-5 text-brand-500 shrink-0" aria-hidden="true" />
              : <Circle className="w-5 h-5 text-earth-500 shrink-0" aria-hidden="true" />}
            <span className={s.done ? 'flex-1 line-through text-earth-500' : 'flex-1'}>
              {STEPS[s.id].text()}
              <span className="sr-only">{s.done ? ` (${tr('done')})` : ''}</span>
            </span>
            {!s.done && <Link to={STEPS[s.id].to} className="text-xs text-brand-400 hover:underline">{tr('Go')}</Link>}
          </li>
        ))}
      </ul>
    </Card>
  )
}
