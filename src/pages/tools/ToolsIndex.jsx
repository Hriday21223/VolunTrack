import { Link } from 'react-router-dom'
import { ArrowRight, Award, Calculator, PenLine } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import ToolShell from './ToolShell.jsx'

const TOOLS = [
  { to: '/tools/volunteer-hours-calculator', icon: Calculator, title: 'Volunteer hours calculator', text: 'How many hours a week you need to reach your goal by your deadline.' },
  { to: '/tools/pvsa-checker', icon: Award, title: 'President’s Volunteer Service Award checker', text: 'Which PVSA level your hours reach, and how many more for the next one.' },
  { to: '/tools/activity-description', icon: PenLine, title: 'Activity description writer', text: 'Turn your notes into Common App activity descriptions of 150 characters or fewer.' },
]

export default function ToolsIndex() {
  useSeo({
    title: 'Free Volunteer Hour Tools for Students',
    description: 'Free tools for students who volunteer: a volunteer hours calculator, a President’s Volunteer Service Award level checker and a Common App activity description writer. No account needed.',
    path: '/tools',
  })
  return (
    <ToolShell>
      <section className="pt-4 text-center">
        <h1 className="text-3xl md:text-4xl font-bold leading-tight">Free volunteer hour tools</h1>
        <p className="mt-3 text-earth-500 dark:text-earth-400">Quick answers for students who volunteer. Free, and no account needed.</p>
      </section>
      <div className="mt-8 grid gap-4">
        {TOOLS.map((t) => (
          <Link key={t.to} to={t.to} className="block group">
            <Card className="group-hover:border-brand-500/60 transition-colors">
              <h2 className="font-semibold flex items-center gap-2"><t.icon className="w-5 h-5 text-brand-500" aria-hidden="true" /> {t.title}</h2>
              <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">{t.text}</p>
              <p className="mt-2 text-sm text-brand-600 dark:text-brand-400 flex items-center gap-1">Open <ArrowRight className="w-4 h-4" aria-hidden="true" /></p>
            </Card>
          </Link>
        ))}
      </div>
      <p className="mt-8 text-center text-sm">
        <Link to="/guides" className="text-brand-600 dark:text-brand-400 hover:underline">Read our guides for students</Link>
        {' · '}
        <Link to="/demo" className="text-brand-600 dark:text-brand-400 hover:underline">Try the VolunTrack demo</Link>
      </p>
    </ToolShell>
  )
}
