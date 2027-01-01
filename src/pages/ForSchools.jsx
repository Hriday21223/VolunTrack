import { FEATURES, STEPS } from '@/lib/schoolFeatures.js'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, CheckCircle2, QrCode, ClipboardCheck, FileSpreadsheet, GraduationCap, Users,
  ShieldCheck, Languages, Target, Mail, Printer, Layers, Zap, FileText, X, Download,
} from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import UpcomingEventBanner from '@/components/UpcomingEventBanner.jsx'
import ForSchoolsBooking from '@/components/ForSchoolsBooking.jsx'
import FoundingOffer from '@/components/FoundingOffer.jsx'
import { useSeo } from '@/hooks/useSeo.js'

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')
const CONTACT = '/contact?topic=school'
const START_CLUB = '/school/register'

// /for-schools (#491): the page an NHS, Key Club or service-club adviser lands
// on. What they get, how setup goes, and the questions they ask before saying
// yes. Prerendered (scripts/prerender.mjs) and in the sitemap.


// Why a school pays when students can already download their own report.
const COMPARE = {
  pdfs: [
    'One file per student, collected by email or on paper',
    'Hours the student typed in; most are self-reported',
    'A PDF can be edited before it reaches you',
    'You add up totals and find who is behind by hand',
  ],
  schools: [
    'Every student’s hours in one dashboard, as they log them',
    'Hours signed off by the supervisor or Task Maker, marked Approved',
    'You approve or send back entries yourself, with a reason',
    'Who is behind, deadline reminders, school-wide reports and certificates',
  ],
}

const FAQS = [
  { q: 'Students can download their own reports. Why would we need an account?', a: 'A student’s report is one student’s own record: most of it is self-reported, it comes one file at a time, and a PDF can be edited before it reaches you. With a school account you see every student’s hours in one place as they log them, see which hours a supervisor or Task Maker signed off, approve or send back entries yourself, and get totals, who is behind and graduation reports without adding anything up by hand.' },
  { q: 'What does it cost?', a: 'VolunTrack is free for students, volunteers and parents. One club or class with up to 50 students is free too, with every feature. A whole school, or a club with more students, is paid: send us a message and we will reply with a quote. A district pays per school, on one invoice for all its schools. If another school referred you, you both get a discount.' },
  { q: 'Can each counselor see only their own students?', a: 'Yes. Add each counselor as a co-adviser. They are asked which last names (and grades) they look after, for example A to Chaw, and then see and approve only those students. You can change it any time in School setup.' },
  { q: 'Can students send proof without uploading a file?', a: 'Yes. A student at your school can paste a link to a file in Google Drive, OneDrive, Dropbox, iCloud or Box. A Google Drive file opens right inside your Hours to check list.' },
  { q: 'Do students need to download an app?', a: 'No. VolunTrack works in any web browser on a phone or computer, so students can sign up the moment they scan your flyer.' },
  { q: 'Can one club use it, not the whole school?', a: 'Yes, and it is free for up to 50 students. Many schools start with one adviser: NHS, Key Club, a service club or a class. The club gets its own account, code and roster, and can move to a school plan later without losing anything.' },
  { q: 'How do students join?', a: 'They open your join link or scan the QR code on your flyer, then create an account or sign in. The code is filled in for them. Students can also type the school code in Settings.' },
  { q: 'What happens to student data?', a: 'Students’ hours belong to them and to your school. We never sell or trade personal data, and we share it only with the school or parent a student connects to. Read the privacy policy for the details schools and districts ask about.' },
  { q: 'How long does setup take?', a: 'About five minutes: create the account, set your requirement, and send the join link.' },
]

// "Download a sample report" (#1792): the same PDF an adviser downloads from
// Reports, filled with made-up students. The PDF code loads only on the tap.
function SampleReportButton() {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const download = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const [{ schoolHoursPDF }, { sampleReport }] = await Promise.all([import('@/lib/export.js'), import('@/lib/sampleReport.js')])
      await schoolHoursPDF({ ...sampleReport(), sample: true })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-6 text-center">
      <button type="button" className="btn-secondary" onClick={download} disabled={busy}>
        <Download className="w-4 h-4" aria-hidden="true" /> {busy ? 'Making the PDF…' : 'Download a sample report (PDF)'}
      </button>
      <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">The hours summary an adviser downloads from Reports, filled with made-up students. No real student data.</p>
      {failed && <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">Couldn’t make the sample PDF. Try again in a moment.</p>}
    </div>
  )
}

export default function ForSchools() {
  useSeo({
    title: 'Volunteer Hour Tracking for Schools and Clubs',
    description: 'Collect, approve and report student service hours in one place. Built for NHS, Key Club and service-club advisers: QR check-in, hour requirements, CSV and graduation reports.',
    path: '/for-schools',
    image: '/og/for-schools.png',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: `${SITE_URL}/for-schools`,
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
          <UpcomingEventBanner tone="light" className="mb-6" />
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">For advisers, coordinators and counselors</p>
          <h1 className="mt-3 text-3xl md:text-5xl font-bold leading-tight">Student volunteer hours, without the paper forms</h1>
          <p className="mt-4 text-lg text-earth-500 dark:text-earth-400">
            Students log their service hours on their phones. You approve them in one place, and the reports are ready when they are due. Set up for NHS, Key Club or your whole school in about five minutes.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
            <Link to={START_CLUB} className="btn-primary">Start a free club <ArrowRight className="w-4 h-4" /></Link>
            <Link to="/demo?as=adviser" className="btn-secondary">Try the adviser demo</Link>
            <Link to={CONTACT} className="btn-secondary">Get a quote for your school</Link>
          </div>
          <p className="mt-3 text-sm text-earth-500 dark:text-earth-400">Free for one club with up to 50 students. Always free for students and families.</p>
          <FoundingOffer className="mt-4" />
        </section>

        <section className="mt-16" aria-labelledby="features">
          <h2 id="features" className="text-2xl font-bold text-center">What you get</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <Card key={f.title}>
                <h3 className="font-semibold flex items-center gap-2"><f.icon className="w-5 h-5 text-brand-500 shrink-0" /> {f.title}</h3>
                <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{f.text}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16" aria-labelledby="why">
          <h2 id="why" className="text-2xl font-bold text-center">Why not just collect students’ reports?</h2>
          <p className="mt-3 text-center text-earth-500 dark:text-earth-400 max-w-2xl mx-auto">
            Students can download their own hours for free. That’s one student’s word, one file at a time. A school account is the whole school, checked.
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            <Card>
              <h3 className="font-semibold flex items-center gap-2"><FileText className="w-5 h-5 text-earth-400 shrink-0" /> Students’ own reports</h3>
              <ul className="mt-3 space-y-2 text-sm text-earth-500 dark:text-earth-400">
                {COMPARE.pdfs.map((t) => (
                  <li key={t} className="flex items-start gap-2"><X className="w-4 h-4 mt-0.5 text-earth-400 shrink-0" aria-hidden="true" /> {t}</li>
                ))}
              </ul>
            </Card>
            <Card className="border-brand-500/60">
              <h3 className="font-semibold flex items-center gap-2"><ClipboardCheck className="w-5 h-5 text-brand-500 shrink-0" /> VolunTrack for schools</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {COMPARE.schools.map((t) => (
                  <li key={t} className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 mt-0.5 text-brand-500 shrink-0" aria-hidden="true" /> {t}</li>
                ))}
              </ul>
            </Card>
          </div>
          <SampleReportButton />
        </section>

        <section className="mt-16" aria-labelledby="setup">
          <h2 id="setup" className="text-2xl font-bold text-center">Set up in five minutes</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-2">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <Card className="h-full">
                  <div className="flex items-start gap-3">
                    <span className="w-8 h-8 rounded-full bg-brand-500 text-white grid place-items-center font-bold shrink-0">{i + 1}</span>
                    <div>
                      <h3 className="font-semibold">{s.title}</h3>
                      <p className="mt-1 text-sm text-earth-500 dark:text-earth-400">{s.text}</p>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-16" aria-labelledby="kit">
          <Card>
            <h2 id="kit" className="text-xl font-bold">Your starter kit</h2>
            <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Every school account comes with what you need to get students signed up on day one:</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 text-sm">
              {[
                [QrCode, 'A join link and QR code for your school'],
                [Printer, 'A printable flyer, in English or Spanish'],
                [Mail, 'An announcement ready for email or Google Classroom'],
                [CheckCircle2, 'A short message for Remind or a group chat'],
              ].map(([Icon, text]) => (
                <li key={text} className="flex items-center gap-2"><Icon className="w-4 h-4 text-brand-500 shrink-0" /> {text}</li>
              ))}
            </ul>
          </Card>
        </section>

        {/* Pricing in plain words (#1770). English only, like the rest of this page. */}
        <section className="mt-16" aria-labelledby="pricing">
          <h2 id="pricing" className="text-2xl font-bold text-center">Pricing</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3 max-w-5xl mx-auto">
            {[
              { who: 'Students, volunteers, parents and Task Makers', price: 'Free', note: 'Always. No credit card and no ads.' },
              { who: 'One club or class, up to 50 students', price: 'Free', note: 'Every school feature included. Start today, no code needed.' },
              { who: 'Schools and organizations', price: 'Custom price', note: 'A whole school, a district or a nonprofit is paid, priced for its size. A district pays per school, on one invoice. Tell us about it and we will send a quote.' },
            ].map((p) => (
              <Card key={p.who} className="p-6">
                <p className="text-sm text-earth-500 dark:text-earth-400">{p.who}</p>
                <p className="mt-2 text-3xl font-bold">{p.price}</p>
                <p className="mt-2 text-sm text-earth-600 dark:text-earth-300 leading-6">{p.note}</p>
              </Card>
            ))}
          </div>
          <p className="mt-5 text-center text-sm"><Link to="/contact" className="text-brand-600 dark:text-brand-300 underline underline-offset-4">Get a quote for your school</Link></p>
        </section>

        <ForSchoolsBooking />

        <section className="mt-16 max-w-3xl mx-auto" aria-labelledby="faq">
          <h2 id="faq" className="text-2xl font-bold text-center">Questions advisers ask</h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className="group rounded-xl border border-earth-200 dark:border-white/10 p-4">
                <summary className="cursor-pointer font-medium">{f.q}</summary>
                <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4 text-center text-sm">
            <Link to="/school-privacy" className="text-brand-600 dark:text-brand-400 hover:underline">Student privacy and data safety</Link>
            {' · '}
            <Link to="/privacy" className="text-brand-600 dark:text-brand-400 hover:underline">Privacy policy</Link>
            {' · '}
            <Link to="/help" className="text-brand-600 dark:text-brand-400 hover:underline">Help for schools</Link>
            {' · '}
            <Link to="/for-nhs-advisers" className="text-brand-600 dark:text-brand-400 hover:underline">For NHS chapter advisers</Link>
          </p>
        </section>

        <Card className="mt-16 text-center">
          <h2 className="text-xl font-bold">Bring VolunTrack to your school</h2>
          <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Start free with one club today. For the whole school, tell us about it and we will send a quote and a registration code.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link to={START_CLUB} className="btn-primary">Start a free club <ArrowRight className="w-4 h-4" /></Link>
            <Link to={CONTACT} className="btn-secondary">Get a quote</Link>
            <Link to="/school/register?plan=school" className="btn-ghost">I have a code</Link>
          </div>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
