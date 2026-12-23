import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Download, Mail } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { OPERATOR_NAME, OPERATOR_LOCATION } from '@/lib/business.js'

// /press: the press and launch kit (#1455). A one-paragraph description,
// quick facts, the founder, logos and screenshots to download. English only,
// like /for-schools. Every fact must be true of the app today: keep it in
// step with /for-schools and src/lib/schoolFeatures.js. Prerendered and in
// the sitemap.

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')

const ONE_LINER = 'VolunTrack is a free app that helps students log volunteer hours, get them confirmed, and show them to their school.'

const DESCRIPTION = 'VolunTrack is a volunteer-hour tracker for students, the clubs and schools that require service hours, and the people who host volunteer events. Students log each activity on their phone in about a minute, and the person who supervised it confirms the hours from an email link, with no account needed. Advisers of honor societies and service clubs see every member’s total and who is behind, approve hours in one place, check volunteers in at events with a QR code, and print reports when hours are due. It works in any web browser, in 11 languages, and is free for students, parents and event hosts, and for one club of up to 50 students.'

const FACTS = [
  ['Launch', 'February 28, 2027'],
  ['Made by', `${OPERATOR_NAME}${OPERATOR_LOCATION ? `, ${OPERATOR_LOCATION}` : ''}`],
  ['Who it’s for', 'Students, parents, club and school advisers, and volunteer event hosts'],
  ['Price', 'Free for students, parents and hosts, and for one club of up to 50 students. Whole schools and districts are paid, on a quote.'],
  ['Languages', '11: English, Spanish, Vietnamese, Chinese, Hindi, Arabic, Portuguese, French, Bengali, Russian and Japanese'],
  ['Works on', 'Any web browser, on a phone or a computer'],
  ['Privacy', 'No ads, and we never sell anyone’s data. Students under 13 need a parent’s approval.'],
  ['Website', SITE_URL.replace(/^https?:\/\//, '')],
]

const HIGHLIGHTS = [
  'Log hours in about a minute, with a place, a supervisor and proof',
  'Supervisors confirm hours from an email link, without an account',
  'Goals and a weekly pace, so students aren’t short the week hours are due',
  'Advisers see who is behind, approve hours and print reports',
  'QR check-in at events fills in volunteers’ hours for them',
  'A signed record of hours students can share with colleges',
]

const LOGOS = [
  { file: '/logo.png', name: 'VolunTrack logo', size: 'PNG, 384 × 338' },
  { file: '/app-icon.png', name: 'App icon', size: 'PNG, 256 × 256' },
]

const SHOTS = [
  { file: '/screenshots/dashboard.webp', name: 'Student dashboard' },
  { file: '/screenshots/student-log.webp', name: 'Logging hours' },
  { file: '/screenshots/student-opportunities.webp', name: 'Finding volunteer events' },
  { file: '/screenshots/student-reports.webp', name: 'Reports' },
  { file: '/screenshots/parent.webp', name: 'Parent view' },
  { file: '/screenshots/volunteer-signups.webp', name: 'Event host: sign-ups' },
  { file: '/screenshots/dashboard-phone.webp', name: 'Student dashboard on a phone', phone: true },
  { file: '/screenshots/student-log-phone.webp', name: 'Logging hours on a phone', phone: true },
]

function CopyButton({ text }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setDone(true)
      setTimeout(() => setDone(false), 2000)
    } catch { /* the text is on the page to select by hand */ }
  }
  return (
    <button type="button" onClick={copy} className="btn-secondary text-sm">
      <Copy className="w-4 h-4" aria-hidden="true" /> {done ? 'Copied' : 'Copy'}
    </button>
  )
}

export default function Press() {
  useSeo({
    title: 'Press Kit',
    description: 'VolunTrack press kit: a short description, quick facts, the founder, and logos and screenshots to download. VolunTrack launches February 28, 2027.',
    path: '/press',
    image: '/og-image.png',
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to="/register" className="btn-primary hidden sm:inline-flex">Get started</Link>
      </PublicHeader>

      <main className="max-w-5xl mx-auto px-4 md:px-8 pb-20">
        <section className="text-center max-w-3xl mx-auto pt-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">Press kit</p>
          <h1 className="mt-3 text-3xl md:text-5xl font-bold leading-tight">VolunTrack launches February 28, 2027</h1>
          <p className="mt-4 text-lg text-earth-500 dark:text-earth-400">{ONE_LINER}</p>
          <div className="mt-6 flex flex-col sm:flex-row justify-center gap-3">
            <Link to="/contact?topic=press" className="btn-primary"><Mail className="w-4 h-4" aria-hidden="true" /> Press questions</Link>
            <Link to="/demo" className="btn-secondary">Try the demo</Link>
          </div>
        </section>

        <section className="mt-14" aria-labelledby="about">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="about" className="text-xl font-bold">About VolunTrack</h2>
              <CopyButton text={DESCRIPTION} />
            </div>
            <p className="mt-3 text-earth-600 dark:text-earth-300 leading-relaxed">{DESCRIPTION}</p>
          </Card>
        </section>

        <section className="mt-10 grid gap-4 md:grid-cols-2" aria-label="Facts and highlights">
          <Card>
            <h2 className="text-xl font-bold">Quick facts</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {FACTS.map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-2">
                  <dt className="font-semibold">{k}</dt>
                  <dd className="text-earth-500 dark:text-earth-400">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card>
            <h2 className="text-xl font-bold">What it does</h2>
            <ul className="mt-3 space-y-2 text-sm text-earth-500 dark:text-earth-400 list-disc pl-5">
              {HIGHLIGHTS.map((h) => <li key={h}>{h}</li>)}
            </ul>
          </Card>
        </section>

        <section className="mt-10" aria-labelledby="founder">
          <Card>
            <h2 id="founder" className="text-xl font-bold">The founder</h2>
            <p className="mt-3 text-earth-600 dark:text-earth-300 leading-relaxed">
              VolunTrack is made by {OPERATOR_NAME}{OPERATOR_LOCATION ? ` in ${OPERATOR_LOCATION.replace(', TX', ', Texas')}` : ''}, a 10th grader who started building it on June 14, 2026. Before that, they tried several volunteer-hour apps and weren’t comfortable with how those apps handled students’ personal information. So VolunTrack was built the other way around: it never sells anyone’s data, it asks only for what it needs, and students can download everything it keeps about them. What they’re proudest of is earning people’s trust with their information.
            </p>
            <p className="mt-3 text-earth-600 dark:text-earth-300 leading-relaxed">
              It’s built for a problem every service-club adviser knows: volunteer hours kept on paper logs and spreadsheets, signatures that are hard to check, and students finding out they’re short only when the hours are due. VolunTrack puts the log on the student’s phone, has the supervisor confirm it at the time, and lets the adviser see where everyone stands all year.
            </p>
          </Card>
        </section>

        <section className="mt-10" aria-labelledby="logos">
          <h2 id="logos" className="text-xl font-bold">Logos</h2>
          <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">Please don’t change the colors or stretch the logo.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {LOGOS.map((l) => (
              <Card key={l.file} className="flex items-center gap-4">
                <img src={l.file} alt={l.name} className="w-20 h-20 object-contain rounded-lg bg-white p-2" loading="lazy" />
                <div className="flex-1">
                  <p className="font-semibold">{l.name}</p>
                  <p className="text-xs text-earth-500 dark:text-earth-400">{l.size}</p>
                </div>
                <a href={l.file} download className="btn-secondary text-sm"><Download className="w-4 h-4" aria-hidden="true" /> Download</a>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-10" aria-labelledby="shots">
          <h2 id="shots" className="text-xl font-bold">Screenshots</h2>
          <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">Sample data, no real students. Free to use with articles about VolunTrack.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SHOTS.map((s) => (
              <Card key={s.file} className="flex flex-col gap-3">
                <img src={s.file} alt={s.name} loading="lazy" className={s.phone ? 'mx-auto max-h-72 rounded-lg' : 'w-full rounded-lg border border-earth-200 dark:border-white/10'} />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{s.name}</p>
                  <a href={s.file} download className="text-sm text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1"><Download className="w-4 h-4" aria-hidden="true" /> Download</a>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <Card className="mt-14 text-center">
          <h2 className="text-xl font-bold">Writing about VolunTrack?</h2>
          <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">
            <Link to="/contact?topic=press" className="text-brand-600 dark:text-brand-400 hover:underline">Send us a message</Link> for an interview, more pictures or a walk-through.
          </p>
          <p className="mt-4 text-sm">
            <Link to="/for-schools" className="text-brand-600 dark:text-brand-400 hover:underline">For schools</Link>
            {' · '}
            <Link to="/privacy" className="text-brand-600 dark:text-brand-400 hover:underline">Privacy policy</Link>
            {' · '}
            <Link to="/guides" className="text-brand-600 dark:text-brand-400 hover:underline">Guides</Link>
          </p>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
