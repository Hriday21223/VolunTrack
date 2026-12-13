import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, GraduationCap, Heart, Info, School } from 'lucide-react'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import StudentDemo from '@/components/demo/StudentDemo.jsx'
import AdviserDemo from '@/components/demo/AdviserDemo.jsx'
import ParentDemo from '@/components/demo/ParentDemo.jsx'
import HostDemo from '@/components/demo/HostDemo.jsx'

// /demo (#1438, #1463): sample dashboards anyone can try before signing up,
// one per kind of account, picked with ?as=student|adviser|parent|host.
// Everything lives in page state: nothing is saved, sent or stored on the
// device, and a reload starts over. English only, like the free tools. Keep
// what each view claims true of the real app.

const DEMO_VIEWS = [
  { id: 'student', label: 'Student', icon: GraduationCap, Component: StudentDemo, signup: { to: '/register/student', text: 'Create free account' } },
  { id: 'adviser', label: 'Club adviser', icon: School, Component: AdviserDemo, signup: { to: '/school/register', text: 'Start a free club' } },
  { id: 'parent', label: 'Parent', icon: Heart, Component: ParentDemo, signup: { to: '/register/parent', text: 'Create parent account' } },
  { id: 'host', label: 'Event host', icon: CalendarDays, Component: HostDemo, signup: { to: '/register/organizer', text: 'Create host account' } },
]

export default function Demo() {
  const [params, setParams] = useSearchParams()
  const view = DEMO_VIEWS.find((v) => v.id === params.get('as')) || DEMO_VIEWS[0]
  useSeo({
    title: 'Try VolunTrack Free: Demo Dashboards',
    description: 'Try VolunTrack without an account. See sample dashboards for a student, a club adviser, a parent and an event host: log hours, approve entries, follow a child’s hours and check volunteers in.',
    path: '/demo',
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  const pick = (id) => {
    const next = new URLSearchParams(params)
    if (id === 'student') next.delete('as')
    else next.set('as', id)
    setParams(next, { replace: true })
  }
  const { Component } = view

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to={view.signup.to} className="btn-primary hidden sm:inline-flex">{view.signup.text}</Link>
      </PublicHeader>

      <main className="max-w-5xl mx-auto px-4 md:px-8 pb-20">
        <h1 className="text-2xl md:text-3xl font-bold text-center">Try VolunTrack</h1>
        <p className="mt-1 text-center text-sm text-earth-500 dark:text-earth-400">Pick who you are to see your side of the app.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Demo for">
          {DEMO_VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={v.id === view.id}
              onClick={() => pick(v.id)}
              className={v.id === view.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
            >
              <v.icon className="w-4 h-4" aria-hidden="true" /> {v.label}
            </button>
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm flex items-start gap-2" role="note">
          <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>This is a demo with sample data. Try the buttons: nothing you do is saved or sent, and reloading starts over.</span>
        </div>

        <div role="tabpanel" aria-label={view.label}>
          <Component key={view.id} />
        </div>
      </main>
      <Footer />
    </div>
  )
}
