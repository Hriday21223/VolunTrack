import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Baby, Database, Download, Eye, KeyRound, Lock, School, Trash2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')
const START_CLUB = '/school/register'

// /school-privacy (#1774): student privacy and data safety in plain English,
// for advisers, principals and district reviewers. English only, like
// /for-schools. Every line must be true of the app and agree with
// src/pages/Privacy.jsx, which stays the policy itself; change both together.
// Prerendered (scripts/prerender.mjs) and in the sitemap.

const SECTIONS = [
  {
    icon: School,
    title: 'Your students’ records stay under your control',
    points: [
      'Only your school’s admins and the school helpers you add see your students’ hours (and, if your school belongs to an organization such as your district, that organization). You can limit a school helper, such as a counselor, to some students by last name or grade.',
      'A student’s linked parent sees that student’s hours and can’t change them. Nobody else sees a student’s record unless the student shares it.',
      'When a student moves schools, the record goes to the new school only after it accepts the transfer, and your school stops seeing it.',
      'We use student data only to run VolunTrack for you: tracking hours, reports and verification. We never sell it, never show ads, and never send students marketing for anyone else.',
    ],
  },
  {
    icon: Baby,
    title: 'Students under 13 (COPPA)',
    points: [
      'A student who signs up on their own and is under 13 has to give a parent’s email. The account stays locked until the parent approves it from the email. If the parent says no, or doesn’t answer within 14 days, the account is deleted.',
      'We don’t keep a student’s date of birth. For an under-13 we keep only the date they turn 13.',
      'Students your school adds, or who sign in through your school’s Google or Microsoft account, are covered by the school’s own consent, as with your other school tools.',
    ],
  },
  {
    icon: Lock,
    title: 'Keeping accounts safe',
    points: [
      'Everything travels over HTTPS. Passwords are stored only as a scrambled (hashed) copy, never as typed.',
      'Advisers can turn on a second sign-in step: an authenticator app, a passkey or an emailed code. You can also have students sign in with your school’s Google, Microsoft or other single sign-on.',
      'The first sign-in from a new device sends an email with a one-tap way to sign out everywhere. The app locks itself after a few minutes away.',
      'Sign-up forms and sign-in are protected from bots, and repeated wrong passwords are slowed down.',
    ],
  },
  {
    icon: Eye,
    title: 'A record of who looked at what',
    points: [
      'Every time someone opens a student’s documents or your school’s roster, VolunTrack writes it down: who, what and when. Nobody can edit or delete these records.',
      'They are kept for up to 400 days, so access to student records can be checked after the fact.',
    ],
  },
  {
    icon: Database,
    title: 'Proof files can stay in your own storage',
    points: [
      'Your school can connect its own Google Drive, SharePoint or S3-compatible storage. Then proof files and reports go straight from the student’s device to your storage, and we keep only a pointer to the file.',
      'Without your own storage, a proof photo stays on the student’s device, and a report a student sends your school is kept by us until the student or the school deletes it.',
      'Students can also paste a link to a file in Google Drive, OneDrive, Dropbox, iCloud or Box instead of uploading it.',
    ],
  },
  {
    icon: Download,
    title: 'Getting your data out',
    points: [
      'Advisers can download every student’s hours as a CSV file, or print reports as PDFs, at any time.',
      'Each student can download all of their own data from Settings, and export a signed transcript of their hours that anyone can check is genuine.',
      'There is no lock-in: your records are yours, and you can take them with you.',
    ],
  },
  {
    icon: Trash2,
    title: 'Deleting data',
    points: [
      'A student or parent can delete their own account from Settings. That erases their hours, goals, documents and family links from our servers.',
      'A school or organization account is closed by asking us, so records other people rely on are closed or handed over properly.',
      'An account nobody signs in to for 18 months is warned by email, then made inactive. Nothing in it is deleted until someone asks.',
      'Some things are kept for a set time: access records for 400 days, help chats for 90 days, event group messages for 30 days after the event is signed off, and the list of emails we sent for 30 days.',
    ],
  },
  {
    icon: KeyRound,
    title: 'The companies that help us run VolunTrack',
    points: [
      'A few service providers process data only to run VolunTrack, such as our hosting, database and email sender. They don’t use it for their own purposes.',
      'Optional features use others only when you or the student turn them on, for example text messages to supervisors or reading a photo of a paper log.',
      'The full list, with what each one receives, is in our privacy policy.',
    ],
  },
]

const FAQS = [
  { q: 'Is VolunTrack FERPA compliant?', a: 'VolunTrack is built for the way FERPA expects school tools to work: your school decides who sees student records, we use them only to provide the service to you, we never sell them or use them for ads, and every view of a student’s documents or roster is recorded. Whether a tool meets your district’s rules is your district’s call, so if you need a data-privacy agreement or a questionnaire filled in, contact us.' },
  { q: 'Does VolunTrack follow COPPA for students under 13?', a: 'Yes. A child under 13 who signs up on their own needs a parent’s approval by email before the account works, and is deleted if the parent declines or doesn’t answer within 14 days. Students your school adds are covered by your school’s consent.' },
  { q: 'Do you sell student data or show ads?', a: 'No. There are no ads and no tracking cookies, and we never sell or trade anyone’s data.' },
  { q: 'Can we keep proof files out of VolunTrack?', a: 'Yes. Connect your school’s Google Drive, SharePoint or S3-compatible storage, and files go straight there from the student’s device. We keep only a pointer.' },
  { q: 'How do we get our data back if we stop using VolunTrack?', a: 'Download every student’s hours as a CSV and your reports as PDFs at any time. Students keep their own accounts and can download their own data or a signed transcript.' },
]

export default function SchoolPrivacy() {
  useSeo({
    title: 'Student Privacy and Data Safety for Schools',
    description: 'How VolunTrack protects student data, in plain English: who sees records, students under 13 (COPPA), FERPA, security, access records, your own storage, export and deletion.',
    path: '/school-privacy',
    image: '/og/for-schools.png',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: `${SITE_URL}/school-privacy`,
      mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/for-schools" className="btn-ghost">For schools</Link>
        <Link to={START_CLUB} className="btn-primary hidden sm:inline-flex">Start free</Link>
      </PublicHeader>

      <main id="main" className="max-w-4xl mx-auto px-4 md:px-8 pb-20">
        <section className="text-center max-w-3xl mx-auto pt-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">For schools and districts</p>
          <h1 className="mt-3 text-3xl md:text-5xl font-bold leading-tight">Student privacy and data safety</h1>
          <p className="mt-4 text-lg text-earth-500 dark:text-earth-400">
            What VolunTrack does with your students’ information, in plain English: who can see it, how it’s kept safe, and how to get it out or delete it.
          </p>
        </section>

        <div className="mt-12 grid gap-4">
          {SECTIONS.map(({ icon: Icon, title, points }) => (
            <Card key={title} className="p-6">
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Icon className="w-5 h-5 text-brand-600 dark:text-brand-400 shrink-0" aria-hidden="true" /> {title}
              </h2>
              <ul className="mt-3 space-y-2 list-disc pl-5 text-earth-700 dark:text-earth-300 leading-7">
                {points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </Card>
          ))}
        </div>

        <section className="mt-16" aria-labelledby="faq">
          <h2 id="faq" className="text-2xl font-bold text-center">Questions reviewers ask</h2>
          <div className="mt-8 space-y-3">
            {FAQS.map((f) => (
              <details key={f.q} className="card p-4 group">
                <summary className="cursor-pointer font-semibold">{f.q}</summary>
                <p className="mt-2 text-earth-700 dark:text-earth-300 leading-7">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <Card className="mt-16 text-center p-6">
          <h2 className="text-xl font-bold">Need more for your district’s review?</h2>
          <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">
            The full details are in our <Link to="/privacy" className="text-brand-600 dark:text-brand-400 underline">privacy policy</Link>. For a data-privacy agreement, a security questionnaire or anything else, write to us.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link to="/contact" className="btn-primary">Contact us <ArrowRight className="w-4 h-4" /></Link>
            <Link to="/for-schools" className="btn-secondary">Back to For schools</Link>
          </div>
        </Card>
      </main>
      <Footer />
    </div>
  )
}
