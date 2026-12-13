import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, ClipboardCheck, FileSpreadsheet, Mail, QrCode, Target, Users, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')
const START_CLUB = '/school/register'

// /for-nhs-advisers: the page for a National Honor Society chapter adviser,
// written around their own job (collecting members' service hours with
// proof before a deadline). English only, like /for-schools. Every claim must
// be true of the app: keep it in step with src/lib/schoolFeatures.js.
// Prerendered (scripts/prerender.mjs) and in the sitemap.

const BEFORE = [
  'Paper or Google Form logs, turned in at the last minute',
  'Signatures you can’t check, and hours you have to add up yourself',
  'Finding out in May who is short, when it’s too late to fix',
  'Members asking you how many hours they have',
]
const AFTER = [
  'Members log each service activity on their phone, the same day',
  'The supervisor confirms the hours from an email link, no account needed',
  'You see every member’s total, and who is behind, at any time',
  'Members see their own progress toward your chapter’s requirement',
]

const STEPS = [
  { icon: Target, title: 'Set your chapter’s requirement', text: 'Enter the hours your chapter requires. Members see how close they are; you see who is behind.' },
  { icon: Mail, title: 'Send members your join link', text: 'Your dashboard has a join link, a QR code, a printable flyer and a message ready for email, Remind or Google Classroom.' },
  { icon: ClipboardCheck, title: 'Hours come to you confirmed', text: 'When a member adds a supervisor’s email, the supervisor approves or rejects those hours from a one-time link. Anything no one confirmed waits in Hours to check, where you approve it or send it back with a reason.' },
  { icon: QrCode, title: 'Chapter projects check themselves in', text: 'At your own service project, put a QR code on screen. Members scan in and out, and their hours are filled in for them.' },
  { icon: FileSpreadsheet, title: 'Reports when they’re due', text: 'Print a report of who met the requirement and who is short, or download everyone’s hours as a CSV for your records.' },
  { icon: Users, title: 'Share the work', text: 'Add a co-adviser or officer to help approve. NHS, NJHS, Key Club and other clubs at your school can each have their own members and goals.' },
]

const FAQS = [
  { q: 'Is it really free for an NHS chapter?', a: 'Yes. One adviser and up to 50 members is a free club, with every school feature and no credit card. Members and their parents are always free. A bigger chapter, or the whole school, is paid: ask us for a quote.' },
  { q: 'Does it follow NHS rules?', a: 'Your chapter decides what counts. You set the number of hours, and you approve or send back each entry. You can also list approved places to serve, and entries from anywhere else are marked for you to look at first. VolunTrack isn’t affiliated with the National Honor Society or NASSP.' },
  { q: 'How do I know the hours are real?', a: 'Each entry can be confirmed by the person who supervised it, from an email link they get without making an account. Hours from your own events can come from a QR check-in. Anything no one confirmed waits for you in Hours to check, and members can attach proof such as a photo or a link to a file.' },
  { q: 'Do members need to download an app?', a: 'No. VolunTrack works in any web browser on a phone or computer, so members can join the moment they scan your flyer.' },
  { q: 'What about members under 13, or parents who want to see hours?', a: 'Students under 13 need a parent’s approval by email before their account works. Any member can link a parent, who then sees the hours with their own free account and can’t change anything.' },
  { q: 'What happens at the end of the year?', a: 'Download your records, and move every member up a grade in one click when the new year starts, with an undo. Members keep their own record, and can export a signed transcript of their hours for college applications.' },
]

export default function ForNhsAdvisers() {
  useSeo({
    title: 'NHS Service Hours Tracker for Chapter Advisers',
    description: 'Track National Honor Society service hours without paper logs. Members log hours on their phones, supervisors confirm by email, and you see who is behind. Free for chapters up to 50 members.',
    path: '/for-nhs-advisers',
    image: '/og/for-schools.png',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: `${SITE_URL}/for-nhs-advisers`,
      mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to={START_CLUB} className="btn-primary hidden sm:inline-flex">Start free</Link>
      </PublicHeader>

      <main className="max-w-5xl mx-auto px-4 md:px-8 pb-20">
        <section className="text-center max-w-3xl mx-auto pt-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">For National Honor Society advisers</p>
          <h1 className="mt-3 text-3xl md:text-5xl font-bold leading-tight">Stop chasing NHS service hours on paper</h1>
          <p className="mt-4 text-lg text-earth-500 dark:text-earth-400">
            Your members log their service on their phones, supervisors confirm it by email, and you see who is on track all year, not the week before the deadline.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
            <Link to={START_CLUB} className="btn-primary">Start your chapter free <ArrowRight className="w-4 h-4" /></Link>
            <Link to="/demo?as=adviser" className="btn-secondary">Try the adviser demo</Link>
            <Link to="/contact?topic=school" className="btn-ghost">Ask us a question</Link>
          </div>
          <p className="mt-3 text-sm text-earth-500 dark:text-earth-400">Free for one adviser and up to 50 members. Set up in about five minutes.</p>
        </section>

        <section className="mt-16" aria-labelledby="before-after">
          <h2 id="before-after" className="text-2xl font-bold text-center">Your chapter’s service hours, before and after</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="font-semibold">Collecting hours today</h3>
              <ul className="mt-3 space-y-2 text-sm text-earth-500 dark:text-earth-400">
                {BEFORE.map((t) => (
                  <li key={t} className="flex items-start gap-2"><X className="w-4 h-4 mt-0.5 text-earth-400 shrink-0" aria-hidden="true" /> {t}</li>
                ))}
              </ul>
            </Card>
            <Card className="border-brand-500/60">
              <h3 className="font-semibold">With VolunTrack</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {AFTER.map((t) => (
                  <li key={t} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-brand-500 shrink-0" aria-hidden="true" /> {t}</li>
                ))}
              </ul>
            </Card>
          </div>
        </section>

        <section className="mt-16" aria-labelledby="how">
          <h2 id="how" className="text-2xl font-bold text-center">How a chapter year works</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {STEPS.map((s) => (
              <Card key={s.title}>
                <h3 className="font-semibold flex items-center gap-2"><s.icon className="w-5 h-5 text-brand-500 shrink-0" aria-hidden="true" /> {s.title}</h3>
                <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{s.text}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16 max-w-3xl mx-auto" aria-labelledby="faq">
          <h2 id="faq" className="text-2xl font-bold text-center">Questions NHS advisers ask</h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className="group rounded-xl border border-earth-200 dark:border-white/10 p-4">
                <summary className="cursor-pointer font-medium">{f.q}</summary>
                <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-center text-sm">
            <Link to="/guides/nhs-service-hours" className="text-brand-600 dark:text-brand-400 hover:underline">Guide for members: tracking NHS service hours</Link>
            {' · '}
            <Link to="/for-schools" className="text-brand-600 dark:text-brand-400 hover:underline">VolunTrack for the whole school</Link>
            {' · '}
            <Link to="/privacy" className="text-brand-600 dark:text-brand-400 hover:underline">Privacy policy</Link>
          </p>
        </section>

        <Card className="mt-16 text-center">
          <h2 className="text-xl font-bold">Set up your chapter today</h2>
          <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Create a free club for your chapter, enter your hour requirement and send members the join link. That’s it.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link to={START_CLUB} className="btn-primary">Start your chapter free <ArrowRight className="w-4 h-4" /></Link>
          </div>
          <p className="mt-4 text-xs text-earth-500 dark:text-earth-400">VolunTrack isn’t affiliated with or endorsed by the National Honor Society or NASSP.</p>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
