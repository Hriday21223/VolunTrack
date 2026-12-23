import { Link } from 'react-router-dom'
import { Plus, MapPin, CalendarDays, FileText, Trophy, Flame, Award, Clock } from 'lucide-react'
import CountUp from '@/components/CountUp.jsx'
import { fmtHours } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// The top of Home in the phone app (#1551): an activity ring for the goal with
// the hours in the middle, three small numbers beside it, and a row of round
// shortcuts, like a phone's own fitness or banking apps. The website keeps its
// own summary cards.
export default function NativeHomeHero({ total, approved = 0, sessions, thisMonth, ringValue, ringTarget, ringLabel, streak, badges }) {
  const hasGoal = ringTarget > 0
  const pct = hasGoal ? Math.min(1, ringValue / ringTarget) : 0
  const R = 52
  const C = 2 * Math.PI * R
  const actions = [
    { to: '/log', label: tr('Log hours'), icon: Plus, main: true },
    { to: '/opportunities', label: tr('Find events'), icon: MapPin },
    { to: '/calendar', label: tr('Calendar'), icon: CalendarDays },
    { to: '/reports', label: tr('Reports'), icon: FileText },
    { to: '/achievements', label: tr('Badges'), icon: Trophy },
  ]
  return (
    <section className="native-hero mb-4">
      <div className="rounded-[1.375rem] bg-gradient-to-br from-brand-800/70 via-[#0f1c22] to-[#0f1c22] p-4">
        <div className="flex items-center gap-4">
          <div className="relative h-[7.5rem] w-[7.5rem] shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="11" />
              <circle
                cx="60" cy="60" r={R} fill="none" stroke="url(#native-ring)" strokeWidth="11" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - pct)} className="native-ring-fill"
              />
              <defs>
                <linearGradient id="native-ring" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#8fbf90" />
                  <stop offset="100%" stopColor="#3f8344" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-[1.6rem] font-bold leading-none tracking-tight"><CountUp value={total} format={(n) => String(Math.round(n * 10) / 10)} /></div>
                <div className="mt-1 text-[0.6875rem] font-medium uppercase tracking-wide text-earth-400">{tr('hours')}</div>
              </div>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-2.5">
            <p className="text-[0.8125rem] leading-snug text-earth-300">
              {hasGoal
                ? tr('{pct}% of {goal}', { pct: Math.round(pct * 100), goal: ringLabel })
                : <Link to="/settings?section=profile" className="text-brand-300 underline-offset-2">{tr('Set a goal to fill the ring')}</Link>}
            </p>
            <Mini icon={Clock} label={tr('This month')} value={fmtHours(thisMonth)} />
            <Mini icon={Flame} label={tr('Week streak')} value={`${streak?.current || 0}${streak?.freezes ? ` · 🧊${streak.freezes}` : ''}`} hot={streak?.current > 0} />
            <Mini icon={Award} label={tr('Badges')} value={`${badges.earned}/${badges.total}`} />
          </div>
        </div>
        <p className="mt-3 text-xs text-earth-400">{tr('{n} sessions logged', { n: sessions })}{' · '}{tr('{approved} approved, {waiting} not approved yet', { approved: fmtHours(approved), waiting: fmtHours(Math.max(0, total - approved)) })}</p>
      </div>

      <nav className="native-actions -mx-4 mt-3 flex gap-4 overflow-x-auto px-5 pb-1" aria-label={tr('Shortcuts')}>
        {actions.map(({ to, label, icon: Icon, main }) => (
          <Link key={to} to={to} className="flex w-[4.25rem] shrink-0 flex-col items-center gap-1.5 text-center">
            <span className={`native-action grid h-14 w-14 place-items-center rounded-full ${main ? 'bg-brand-600 text-white' : 'bg-[#15262d] text-brand-300'}`}>
              <Icon className="h-6 w-6" />
            </span>
            <span className="text-[0.6875rem] leading-tight text-earth-300">{label}</span>
          </Link>
        ))}
      </nav>
    </section>
  )
}

function Mini({ icon: Icon, label, value, hot }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className={`h-4 w-4 shrink-0 ${hot ? 'text-orange-400' : 'text-brand-400'}`} />
      <span className="flex-1 truncate text-[0.8125rem] text-earth-400">{label}</span>
      <span className="text-[0.9375rem] font-semibold">{value}</span>
    </div>
  )
}
