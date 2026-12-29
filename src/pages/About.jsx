import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Target, Trophy, FileText, Calendar, ShieldCheck, Users, Clock, ChevronDown, Star, CheckCircle, QrCode, CalendarClock, ClipboardCheck, BarChart3, Building2, Heart, TreePine, BookOpen as Book, Stethoscope, PawPrint, Palette, Dumbbell, Church, Megaphone, Ambulance, Globe, School, GraduationCap, Building, TrendingUp, Smartphone, Download, Lock, Bell, Zap, Menu, X, FileSignature, UserPlus, Link2, Mail, ClipboardList } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PromoBanner from '@/components/PromoBanner.jsx'
import LanguagePicker from '@/components/LanguagePicker.jsx'
import UpcomingEventBanner from '@/components/UpcomingEventBanner.jsx'
import DashboardGallery from '@/components/DashboardGallery.jsx'
import { HoursStory, FloatingStart, PhonePreview } from '@/components/HomeMotion.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { useMagnetic, useSpotlight } from '@/hooks/useMotion.js'
import { roleLabel, anonymousReviewerName } from '@/lib/reviewerLabel.js'
import { tr, language } from '@/lib/i18n.js'
import { daysToLaunch, launchDateText } from '@/lib/launch.js'
import { useEarlyAccessOn, EARLY_ACCESS_INSTAGRAM } from '@/lib/earlyAccess.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'


const FEATURES = [
  { icon: Calendar,  title: tr('Simple hour logging'), body: tr('Log activity, time, location, and proof so your volunteer work is always ready to share.') },
  { icon: Target,    title: tr('Goal progress'), body: tr('Set a target and watch the progress ring fill as your hours add up.') },
  { icon: Trophy,    title: tr('Achievements'), body: tr('Earn badges for consistency, milestones, and service across categories.') },
  { icon: FileText,  title: tr('Reports & certificates'), body: tr('Download a PDF or CSV, or print a certificate of service.') },
]

const DETAILED_FEATURES = [
  { icon: FileSignature, title: tr('Signed, verifiable hours'), body: tr('Supervisors approve your hours with a signature: in person on your phone, from a link you email them, or from their own VolunTrack account if they posted the task. On a laptop, they can scan a QR code and sign on their phone instead.') },
  { icon: Download, title: tr('Export ready for anything'), body: tr('Download PDF reports with signatures, CSV data exports, and printable certificates for NHS, honor societies, scholarships, and school requirements.') },
  { icon: Lock, title: tr('Private by design'), body: tr('Your hours sync securely so your school can review them, and only you, your school and parents you invite can see them. We never sell your data or show ads.') },
  { icon: Bell, title: tr('Reminders'), body: tr('Set recurring reminders so you never forget to log a session. Turn on notifications and they reach you even when VolunTrack isn\'t open.') },
  { icon: Smartphone, title: tr('Works on any device'), body: tr('Log hours from your phone, tablet, or laptop. Add it to your home screen and it keeps working offline.') },
  { icon: TrendingUp, title: tr('Visual progress tracking'), body: tr('Monitor your monthly trends with bar charts, watch goal rings fill up, and see your all-time totals on one dashboard.') },
  { icon: QrCode, title: tr('Event check-in and check-out'), body: tr('Volunteers check in and out at events with a QR code, a kiosk and their own private PIN, or a check-out PIN from the Task Maker. Their hours are worked out from the times and sent to the Task Maker to sign.') },
  { icon: CalendarClock, title: tr('Find events when you\'re free'), body: tr('Tell VolunTrack the days and times you\'re usually free, and Opportunities shows only the events that fit.') },
  { icon: ClipboardCheck, title: tr('Clubs and assignments'), body: tr('Advisers group students into clubs, give a club an hours assignment with a due date, and see who has finished. Students attach their entries to it.') },
]

// "How it works" (and the line under Categories) for whichever account the
// visitor picked in the gallery above them. Student is the default, so the page reads as it always has until
// someone switches tabs. Parents and organizers get their own steps rather
// than ones about logging hours and earning badges.
const HOW_IT_WORKS = {
  student: {
    heading: tr('How do you start tracking volunteer hours?'),
    intro: tr('Create a free account, log your hours, track progress toward a goal, and export a report. No credit card, and it takes under five minutes.'),
    categories: tr('VolunTrack supports a wide range of volunteer categories so you can log whatever service you do.'),
    steps: [
      { icon: Users, title: tr('Create your account'), body: tr('Sign up free and confirm your email with a 6-digit code. No credit card needed.') },
      { icon: Clock, title: tr('Log your hours'), body: tr('Record activity, duration, location, and supervisor details on the go.') },
      { icon: BarChart3, title: tr('Track progress'), body: tr('Watch your monthly totals, goal rings, and achievements fill up.') },
      { icon: Trophy, title: tr('Earn & export'), body: tr('Earn badges along the way, then download a report for school or a scholarship.') },
    ],
  },
  parent: {
    heading: tr('How do you follow your child’s hours?'),
    intro: tr('A free parent account shows what your child has logged and how close they are to their goal. It’s read only, so the record stays theirs.'),
    categories: tr('Whatever kind of service your child does, it counts, and you’ll see each entry with its category.'),
    steps: [
      { icon: UserPlus, title: tr('Create a parent account'), body: tr('Sign up free and choose “I’m a Parent.” No credit card needed.') },
      { icon: Link2, title: tr('Link to your child'), body: tr('Your child finds their link code in Settings → Family. Enter it once to connect.') },
      { icon: TrendingUp, title: tr('Follow their progress'), body: tr('See every entry, what’s approved or still waiting, and whether they’re on pace for their school’s requirement.') },
      { icon: Mail, title: tr('Get a weekly summary'), body: tr('Every Monday, an email with what they logged last week. Turn it off any time.') },
    ],
  },
  volunteer: {
    heading: tr('How do you find volunteers?'),
    intro: tr('Post an opportunity, approve who signs up, and sign off their hours in VolunTrack. No paperwork for you or the students.'),
    categories: tr('A food bank, a park cleanup, tutoring, an animal shelter: whatever your cause, the students who help can log it.'),
    steps: [
      { icon: Users, title: tr('Create your account'), body: tr('Sign up free and choose “I’m a Volunteer Task Maker.”') },
      { icon: ClipboardList, title: tr('Post a task'), body: tr('Add what, where, when, and how many volunteers you need. Students find it on their Opportunities page.') },
      { icon: CheckCircle, title: tr('Approve sign-ups'), body: tr('Approve or decline each volunteer who signs up, and message them all at once.') },
      { icon: FileSignature, title: tr('Sign off their hours'), body: tr('Volunteers check in and out, and their hours come to you to sign in one go. See the impact your events add up to.') },
    ],
  },
}

const CATEGORIES = [
  { icon: Heart,     label: tr('Community Service'), color: 'bg-brand-100 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200' },
  { icon: TreePine,  label: tr('Environmental'), color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  { icon: Book,      label: tr('Education & Tutoring'), color: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200' },
  { icon: Stethoscope, label: tr('Health & Wellness'), color: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200' },
  { icon: PawPrint,  label: tr('Animal Welfare'), color: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  { icon: Palette,   label: tr('Arts & Culture'), color: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/40 dark:text-fuchsia-200' },
  { icon: Dumbbell,  label: tr('Sports & Coaching'), color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200' },
  { icon: Church,    label: tr('Religious & Faith'), color: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200' },
  { icon: Megaphone, label: tr('Political & Advocacy'), color: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  { icon: Ambulance, label: tr('Disaster Relief'), color: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200' },
]

const AUDIENCES = [
  {
    icon: GraduationCap, title: tr('Students'),
    body: tr('For middle and high school: track required service hours for NHS, NJHS, honor societies, scholarships, and college applications. Download a signed report when it’s due.'),
    perks: [tr('Goal-based hour tracking'), tr('Signed supervisor approval'), tr('PDF & CSV exports')],
  },
  {
    icon: School, title: tr('School clubs & organizations'),
    body: tr('Manage group service requirements, monitor member participation, and generate reports for advisors and administrators.'),
    perks: [tr('Member oversight'), tr('Club assignments'), tr('Bulk reporting')],
  },
  {
    icon: Building, title: tr('Schools & districts'),
    body: tr('Adopt VolunTrack across your entire school or district. Set your own rules (required fields, hour goals, and whether entries must be signed or carry your own form), and every student logs the same way.'),
    perks: [tr('Your own requirements'), tr('Signatures & school forms'), tr('Admin & school helper dashboards')],
  },
  {
    icon: Globe, title: tr('Nonprofits & community groups'),
    body: tr('Post volunteer tasks, approve sign-ups, sign off volunteers\' hours right in VolunTrack, and print impact reports for grants and your board.'),
    perks: [tr('Check-in and check-out'), tr('Sign off hours in-app'), tr('Impact reporting')],
  },
]

const FAQS = [
  { q: tr('Is VolunTrack free?'), a: tr('Yes for students, volunteers, parents and people who post volunteer tasks, with every feature and no ads or hidden fees. One club or class with up to 50 students is free too. A whole school or district pays for its account; contact us for a quote.') },
  { q: tr('Can I export my hours for school requirements?'), a: tr('Yes. From the Reports page you can download a formatted PDF, export a CSV for spreadsheets, or print a certificate of service. Every entry carries its date, hours, activity, category, supervisor, and verification status. If you\'re linked to a school, you can also submit a report to them directly and track whether it\'s approved.') },
  { q: tr('How does supervisor verification work?'), a: tr('Your supervisor approves the entry with a signature, or rejects it. If they\'re next to you, they can sign right on your phone. If not, add their email: VolunTrack can email them a one-time review link, or give you a ready-made email to send yourself. They don’t need an account, and on a laptop they can scan a QR code to sign on their phone. For tasks from the Opportunities page, the Task Maker signs it off from their own VolunTrack account. The entry then shows as Pending, Approved, or Rejected, and your school can see how each one was signed.') },
  { q: tr('Is my data private?'), a: tr('Yes. Your hours are stored in a secure database, protected by your password and, if you turn them on, two-factor authentication or a passkey. They\'re visible only to you, the school you join, parents you invite, and the Task Makers of events you sign up for. A signature drawn on your own phone stays on it; a signature from an emailed link or a Task Maker is kept with the entry so your school can check it. We never sell your data or show ads.') },
  { q: tr('Can schools and organizations use VolunTrack?'), a: tr('Yes. One club or class with up to 50 students can start free right away from the school sign-up page. For a whole school, contact us for a quote and we\'ll send a one-time registration code to set up its account. The school then shares a join code so students link their hours to the school for review and approval, with dashboards for reports, students, and announcements. A school sets its own requirements: which fields an entry needs, extra questions, the hour goal, and whether each entry must be signed (by the supervisor, the student, or both) or come with the school\'s own form, including a Google Form students fill in without leaving VolunTrack. Up to 10 school helpers can share a school\'s dashboard. Organization accounts (for managing multiple schools) are set up the same way, with an invite or a one-time code from us, on custom pricing.') },
  { q: tr('Can a parent follow my hours?'), a: tr('Only if you invite them. In Settings, generate a family link code and share it with your parent, who enters it in their own account. Each code works once, and you can see and remove linked parents at any time. They get a read-only view of hours you log from the moment they link. Earlier entries stay private, and they can\'t edit or delete anything. They can also get an optional weekly progress email they can unsubscribe from at any time.') },
  { q: tr('Where can I find volunteer opportunities?'), a: tr('Anyone can browse open opportunities on our Volunteer opportunities page, no account needed, and if you\'re 13 or older you can sign up for many of them with just your name and email. With a free account, the Opportunities page sorts them by distance and signs you up in one tap. Once the Task Maker approves you, they sign off your hours from their own account, so there\'s nothing to email.') },
  { q: tr('What if I forget to log a session?'), a: tr('You can log past sessions anytime. Just set the date when you add the entry. The Reminders page also lets you schedule recurring nudges so sessions don\'t pile up unrecorded.') },
  { q: tr('Does VolunTrack work offline?'), a: tr('Yes. VolunTrack is a Progressive Web App. After your first visit, it keeps working without an internet connection, and the hours already on your device stay available. Anything that needs the server, like syncing or school submissions, catches up once you\'re back online.') },
  { q: tr('What if I switch devices?'), a: tr('Sign in on the new device with your email and password and your hours come with you. To skip typing your password, go to Settings on a signed-in device and generate a sync PIN (the card is called Mobile sync PIN on a computer, Laptop sync PIN on a phone). On the new device, choose Use sync PIN on the login page and enter the 5-digit code, or scan its QR code. A sync PIN works once and expires after 15 minutes.') },
  { q: tr('Do I need to create an account?'), a: tr('To keep your hours, yes. A free account is how your hours are saved, synced across your devices, and shared with your school. Sign up with your name, email, password (at least 8 characters) and date of birth, then enter the 6-digit code we email you; it expires after 10 minutes. If you\'re under 13, a parent or guardian approves the account by email first. If you\'re 13 or older, you can sign up for many events, or check in at one, with just your name and email.') },
  { q: tr('Is there a mobile app?'), a: tr('Android and iPhone apps are on the way to Google Play and the App Store. Until then, VolunTrack is a Progressive Web App: open it in your phone\'s browser and tap "Add to Home Screen" for an app-like experience that works offline.') },
]


function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-white/10 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-medium text-earth-200 hover:text-white transition-colors"
      >
        {q}
        <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="pb-5 text-sm text-earth-400 leading-7">
          {a}
        </div>
      )}
    </div>
  )
}

// While sign-up is invite-only (#1761), say so next to the sign-up buttons:
// the form asks for a code, and nothing here used to mention one.
function EarlyAccessNote({ className = '', light = false }) {
  const on = useEarlyAccessOn()
  if (!on) return null
  const muted = light ? 'text-brand-100' : 'text-earth-300'
  const link = light ? 'text-white underline underline-offset-4' : 'text-brand-300 hover:text-brand-200 underline underline-offset-4'
  return (
    <div className={`max-w-xl mx-auto text-sm leading-6 ${muted} ${className}`}>
      {/* The launch date and a countdown (#1770); the plain line on launch day or after. */}
      <p className="font-semibold text-white">
        {daysToLaunch() > 0
          ? tr('Invite-only until we launch on {date} ({days} days to go): you’ll need an early-access code to sign up.', { date: launchDateText(language), days: daysToLaunch() })
          : tr('Invite-only until launch: you’ll need an early-access code to sign up.')}
      </p>
      <p className="mt-1">{tr('No code yet? Every one of our Instagram posts says a word to comment. Comment it on any post and we’ll DM you a code, or ask your school club.')}</p>
      <p className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1">
        <a href={EARLY_ACCESS_INSTAGRAM} target="_blank" rel="noopener noreferrer" className={link}>{tr('Open our Instagram')}</a>
        <Link to="/school/register" className={link}>{tr('Starting a club or school? You don’t need a code.')}</Link>
      </p>
    </div>
  )
}

export default function About() {
  const [navOpen, setNavOpen] = useState(false)
  // Which account the visitor picked in the dashboard gallery.
  const [audience, setAudience] = useState('student')
  const howItWorks = HOW_IT_WORKS[audience] || HOW_IT_WORKS.student
  const [testimonials, setTestimonials] = useState([])

  useEffect(() => {
    fetch(`${apiUrl}/reviews/public`)
      .then((r) => (r.ok ? r.json() : { reviews: [] }))
      .then((d) => setTestimonials(d.reviews || []))
      .catch(() => {})
  }, [])

  // Patches the static SoftwareApplication schema in index.html (rather than
  // adding a second script tag) so AI/search crawlers see one consistent
  // entity — enriched with a real aggregateRating once genuine reviews load,
  // and cleared again if none are approved. Never fabricates a count.
  useEffect(() => {
    const script = document.getElementById('ld-software-app')
    if (!script) return
    const data = JSON.parse(script.textContent)
    // Insider reviews (friends or family of the founder) are shown, labelled,
    // but not counted in the rating search engines see.
    const counted = testimonials.filter((t) => !t.insider)
    if (counted.length > 0) {
      const avg = counted.reduce((sum, t) => sum + t.rating, 0) / counted.length
      data.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.round(avg * 10) / 10,
        reviewCount: counted.length,
      }
    } else {
      delete data.aggregateRating
    }
    script.textContent = JSON.stringify(data)
  }, [testimonials])

  // FAQPage structured data generated from the same FAQS content rendered
  // below, so AI answer engines can cite question/answer pairs directly.
  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }

  // Rendered at both "/" and "/about" for logged-out visitors — canonicalize
  // to "/" so search engines don't treat them as duplicate pages.
  useSeo({
    title: tr('Volunteer Hour Tracker App for Students & Schools'),
    description: tr('Free volunteer hour tracker app for students. Log community service hours, get them signed, and download a report for NHS, scholarships or graduation.'),
    canonicalPath: '/',
    jsonLd: faqJsonLd,
  })

  // The hero's buttons and the closing call to action, for the floating button.
  const heroCtaRef = useRef(null)
  const endCtaRef = useRef(null)
  // Microinteractions (#1396): the main button leans toward the mouse, and a
  // soft light follows the mouse across the feature cards.
  const magnetRef = useMagnetic()
  const spotlightRef = useSpotlight()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  // Re-runs when testimonials load in, since that section is only mounted
  // (and only then has a `[data-animate]` element for this observer to find)
  // once the async fetch above resolves with at least one approved review.
  useEffect(() => {
    const els = document.querySelectorAll('[data-animate]')
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('animate-visible')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.08 }
    )
    els.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [testimonials])

  return (
    <div className="min-h-screen relative overflow-hidden bg-[radial-gradient(circle_at_top_left,rgba(63,131,68,0.24),transparent_28%),radial-gradient(circle_at_top_right,rgba(160,124,68,0.18),transparent_20%),radial-gradient(circle_at_bottom_left,rgba(39,84,45,0.22),transparent_22%),linear-gradient(180deg,#0a130d_0%,#0f1f15_40%,#151f10_100%)] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,255,255,0.08),transparent_14%),radial-gradient(circle_at_80%_20%,rgba(184,149,93,0.18),transparent_18%),radial-gradient(circle_at_50%_80%,rgba(63,131,68,0.16),transparent_16%)]" />
      <div className="relative px-4 md:px-8 py-5">
        <header className="relative flex items-center justify-between gap-3 animate-fade-in-up">
          <Link to="/" className="flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-11 h-11 object-contain" />
            <div>
              <p className="text-sm uppercase tracking-[0.35em] text-earth-500 dark:text-earth-400">VolunTrack</p>
              <p className="font-display font-bold text-lg text-earth-900 dark:text-earth-100">{tr('Volunteer hour tracking')}</p>
            </div>
          </Link>

          <div className="hidden md:flex items-center gap-3">
            <Link to="/" className="btn-ghost">{tr('Home')}</Link>
            <Link to="/for-schools" className="btn-ghost">{tr('For schools')}</Link>
            <Link to="/contact" className="btn-ghost">{tr('Contact')}</Link>
            <Link to="/status" className="btn-ghost">{tr('Status')}</Link>
            <Link to="/login" className="btn-ghost">{tr('Sign in')}</Link>
            <Link to="/register" className="btn-primary">{tr('Get started')}</Link>
            {/* The page is translated (#988); the picker lives in the top bar so
                it doesn't push the hero's proof down (#1764). */}
            <LanguagePicker compact />
          </div>

          <button
            onClick={() => setNavOpen((v) => !v)}
            className="md:hidden btn-ghost p-2"
            aria-label={navOpen ? tr('Close menu') : tr('Open menu')}
            aria-expanded={navOpen}
          >
            {navOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>

          {navOpen && (
            <div className="md:hidden absolute top-full right-0 mt-2 w-56 rounded-xl border border-white/10 bg-[#0a1a14] shadow-xl z-50 flex flex-col p-2 gap-1">
              <Link to="/" className="btn-ghost w-full justify-start" onClick={() => setNavOpen(false)}>{tr('Home')}</Link>
              <Link to="/for-schools" className="btn-ghost w-full justify-start" onClick={() => setNavOpen(false)}>{tr('For schools')}</Link>
              <Link to="/contact" className="btn-ghost w-full justify-start" onClick={() => setNavOpen(false)}>{tr('Contact')}</Link>
              <Link to="/status" className="btn-ghost w-full justify-start" onClick={() => setNavOpen(false)}>{tr('Status')}</Link>
              <Link to="/login" className="btn-ghost w-full justify-start" onClick={() => setNavOpen(false)}>{tr('Sign in')}</Link>
              <Link to="/register" className="btn-primary w-full justify-center" onClick={() => setNavOpen(false)}>{tr('Get started')}</Link>
              <LanguagePicker compact className="px-3 py-2" />
            </div>
          )}
        </header>

        <main ref={spotlightRef} className="max-w-[1400px] mx-auto px-4 md:px-8 pb-20">

          <section data-animate className="mt-16 md:mt-24 text-center max-w-4xl mx-auto">
            {/* The next event for schools (#995), only while one is coming up. */}
            <UpcomingEventBanner className="mb-6" />
            {/* A running offer takes the spot above the headline; the standing
                "free for students" pill is the fallback when there is none, so
                the hero never opens with a hole. */}
            <PromoBanner
              className="inline-block text-left mb-6 max-w-md"
              fallback={(
                <div className="inline-flex items-center gap-2 rounded-full border border-brand-700/30 bg-brand-900/20 px-4 py-1.5 text-xs font-medium text-brand-300 mb-6">
                  <Zap className="w-3.5 h-3.5 animate-float" /> {tr('Free for students, no credit card')}
                </div>
              )}
            />
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-white leading-tight">
              {tr('Your volunteer hours, logged, signed and ready when school asks.')}
            </h1>
            <p className="mt-5 text-lg md:text-xl text-earth-300 max-w-2xl mx-auto leading-8">
              {tr('Log a session in about a minute, get your supervisor to sign it on your phone, and print a report when NHS, a scholarship or graduation asks for your hours. Free for students.')}
            </p>
            <div ref={heroCtaRef} className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <span ref={magnetRef} className="flex">
                <Link to="/register" className="btn-primary inline-flex w-full sm:w-auto items-center gap-2 justify-center px-8 py-3.5 rounded-xl text-base font-semibold">
                  {tr('Create your free account')} <ArrowRight className="w-4 h-4" />
                </Link>
              </span>
              <Link to="/login" className="btn-secondary inline-flex justify-center px-8 py-3.5 rounded-xl text-base font-semibold">
                {tr('Sign in')}
              </Link>
            </div>
            <p className="mt-4 text-sm">
              <Link to="/demo" className="text-brand-300 hover:text-brand-200 underline underline-offset-4">{tr('Not sure yet? Try the demo, no account needed')}</Link>
            </p>
            {/* Advisers are the ones who pay; give them a line of their own (#1764). */}
            <p className="mt-3 text-sm text-earth-300">
              {tr('Club adviser? See who’s short on hours before the deadline.')}{' '}
              <Link to="/for-schools" className="text-brand-300 hover:text-brand-200 underline underline-offset-4">{tr('Free for clubs up to 50 students')}</Link>
            </p>
            <EarlyAccessNote className="mt-5" />
            <div className="mt-8 flex flex-wrap items-center justify-center gap-5 text-sm text-earth-400">
              <span className="flex items-center gap-1.5"><CheckCircle className="w-4 h-4 text-brand-400" /> {tr('No credit card')}</span>
              <span className="flex items-center gap-1.5"><CheckCircle className="w-4 h-4 text-brand-400" /> {tr('Private by design')}</span>
              <span className="flex items-center gap-1.5"><CheckCircle className="w-4 h-4 text-brand-400" /> {tr('Export anytime')}</span>
            </div>
            <PhonePreview role={audience} />
          </section>

          {/* The product itself, for every kind of account — see DashboardGallery. */}
          <DashboardGallery onRoleChange={setAudience} />

          <HoursStory />

          <section data-animate className="mt-16 text-center" aria-live="polite">
            <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('How it works')}</p>
            <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{howItWorks.heading}</h2>
            <p className="mt-3 text-earth-300 max-w-xl mx-auto font-semibold">
              {howItWorks.intro}
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {howItWorks.steps.map(({ icon: Icon, title, body }, i) => (
                <div key={title} className="relative" style={{ animationDelay: `${i * 120}ms` }}>
                  <div className="w-14 h-14 rounded-full bg-brand-900/30 border border-brand-700/30 grid place-items-center text-brand-300 mx-auto mb-4 text-lg font-bold">
                    {i + 1}
                  </div>
                  <div className="w-11 h-11 rounded-3xl bg-brand-900/30 border border-brand-700/30 grid place-items-center text-brand-300 mx-auto mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="font-semibold mb-2 text-white text-center">{title}</div>
                  <div className="text-sm leading-6 text-slate-300 text-center max-w-xs mx-auto">{body}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Which account to make by age (#1793): middle schoolers under 13
              go through a parent, as Register and parentConsent.js require. */}
          <section data-animate data-testid="age-paths" className="mt-16">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Middle and high school')}</p>
              <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('Which account do you need?')}</h2>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 max-w-3xl mx-auto">
              <Card className="border border-white/10 bg-slate-900/70 text-white">
                <div className="w-11 h-11 rounded-3xl bg-brand-100 grid place-items-center text-brand-700 mb-4"><GraduationCap className="w-5 h-5" aria-hidden="true" /></div>
                <div className="font-semibold mb-2 text-white">{tr('13 or older: your own student account')}</div>
                <p className="text-sm leading-6 text-slate-300">{tr('Sign up with your email, confirm it with a 6-digit code and start logging. Invite a parent later if you want them to follow along.')}</p>
                <Link to="/register/student" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-300 hover:text-brand-200">{tr('Student Sign Up')} <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
              </Card>
              <Card className="border border-white/10 bg-slate-900/70 text-white">
                <div className="w-11 h-11 rounded-3xl bg-sky-100 grid place-items-center text-sky-700 mb-4"><Users className="w-5 h-5" aria-hidden="true" /></div>
                <div className="font-semibold mb-2 text-white">{tr('Under 13: a parent is part of it')}</div>
                <p className="text-sm leading-6 text-slate-300">{tr('Sign up as a student with a parent or guardian’s email, and the account opens once they approve it. Or a parent makes the account from their own family dashboard, so no student email is needed.')}</p>
                <div className="mt-3 flex flex-wrap gap-x-5">
                  <Link to="/register/student" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-300 hover:text-brand-200">{tr('Student Sign Up')} <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
                  <Link to="/register/parent" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-300 hover:text-brand-200">{tr('Parent Sign Up')} <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
                </div>
              </Card>
            </div>
          </section>

          <section data-animate className="mt-20">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Categories')}</p>
              <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('Track every type of service.')}</h2>
              <p className="mt-3 text-earth-400 max-w-xl mx-auto">
                {howItWorks.categories}
              </p>
            </div>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {CATEGORIES.map(({ icon: Icon, label, color }, i) => (
                <span key={label} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ${color}`} style={{ animationDelay: `${i * 60}ms` }}>
                  <Icon className="w-4 h-4" />
                  {label}
                </span>
              ))}
            </div>
          </section>

          <section data-animate className="mt-20">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Core features')}</p>
                <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('What can you do with VolunTrack?')}</h2>
                <p className="mt-3 text-earth-300 font-semibold max-w-xl">
                  {tr('Log hours with proof, track progress toward a goal, earn achievement badges, and download PDF or CSV reports and certificates.')}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-brand-100 px-4 py-2 text-sm font-semibold text-brand-700 dark:bg-brand-900/30 dark:text-brand-300"><ShieldCheck className="w-4 h-4" /> {tr('Private: no ads, never sold')}</span>
                <span className="inline-flex items-center gap-2 rounded-full bg-earth-100 px-4 py-2 text-sm font-semibold text-earth-700 dark:bg-white/5 dark:text-earth-300"><Users className="w-4 h-4" /> {tr('Volunteer Task Maker: post opportunities')}</span>
                <span className="inline-flex items-center gap-2 rounded-full bg-earth-100 px-4 py-2 text-sm font-semibold text-earth-700 dark:bg-white/5 dark:text-earth-300"><FileSignature className="w-4 h-4" /> {tr('Signed supervisor approval')}</span>
              </div>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, body }, i) => (
                <Card key={title} className="spotlight-card border border-white/10 bg-slate-900/70 text-white" style={{ animationDelay: `${i * 100}ms` }}>
                  <div className="w-11 h-11 rounded-3xl bg-brand-100 grid place-items-center text-brand-700 mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="font-semibold mb-2 text-white">{title}</div>
                  <div className="text-sm leading-6 text-slate-300">{body}</div>
                </Card>
              ))}
            </div>
          </section>

          <section data-animate className="mt-20">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Everything included')}</p>
              <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('A deeper look at what you get.')}</h2>
              <p className="mt-3 text-earth-400 max-w-xl mx-auto">
                {tr('VolunTrack is packed with tools designed to make service tracking simple, motivating, and professional.')}
              </p>
            </div>
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {DETAILED_FEATURES.map(({ icon: Icon, title, body }, i) => (
                <Card key={title} className="spotlight-card border border-white/10 bg-slate-900/70 text-white p-6" style={{ animationDelay: `${i * 80}ms` }}>
                  <div className="w-10 h-10 rounded-xl bg-brand-900/40 border border-brand-700/30 grid place-items-center text-brand-300 mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="font-semibold mb-2 text-white">{title}</div>
                  <div className="text-sm leading-6 text-slate-300">{body}</div>
                </Card>
              ))}
            </div>
          </section>

          <section data-animate className="mt-20">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Who it’s for')}</p>
              <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('Built for everyone who serves.')}</h2>
              <p className="mt-3 text-earth-400 max-w-xl mx-auto">
                {tr('Whether you’re a student tracking NHS hours or a nonprofit coordinating volunteers, VolunTrack adapts to your needs.')}
              </p>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-2">
              {AUDIENCES.map(({ icon: Icon, title, body, perks }, i) => (
                <Card key={title} className="spotlight-card border border-white/10 bg-slate-900/70 text-white p-6" style={{ animationDelay: `${i * 100}ms` }}>
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-brand-900/40 border border-brand-700/30 grid place-items-center text-brand-300 shrink-0">
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <div className="font-semibold text-white text-lg">{title}</div>
                      <p className="mt-2 text-sm leading-6 text-slate-300">{body}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {perks.map((p) => (
                          <span key={p} className="inline-flex items-center gap-1 rounded-full bg-white/5 px-3 py-1 text-xs text-earth-300">
                            <CheckCircle className="w-3 h-3 text-brand-400" /> {p}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>

          {testimonials.length > 0 && (
            <section data-animate className="mt-20">
              <div className="text-center">
                <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Testimonials')}</p>
                <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('What people are saying.')}</h2>
              </div>
              <div className="mt-10 grid gap-6 md:grid-cols-3">
                {testimonials.map(({ id, rating, comment, name, role, insider }, i) => (
                  <Card key={id} className="spotlight-card border border-white/10 bg-slate-900/70 text-white p-6" style={{ animationDelay: `${i * 100}ms` }}>
                    <div className="flex gap-1 mb-4">
                      {[...Array(5)].map((_, j) => (
                        <Star key={j} className={`w-4 h-4 ${j < rating ? 'fill-brand-400 text-brand-400' : 'text-earth-700'}`} />
                      ))}
                    </div>
                    <p className="text-sm leading-7 text-slate-300 italic">&ldquo;{comment}&rdquo;</p>
                    <div className="mt-6 pt-4 border-t border-white/10">
                      <div className="font-semibold text-sm text-white">{name || anonymousReviewerName(role)}</div>
                      {name && <div className="text-xs text-earth-400">{roleLabel(role)}</div>}
                      {insider && <div className="text-xs text-amber-300 mt-0.5">{tr('Friend of the founder')}</div>}
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          )}


          {/* Pricing in plain words, not only in the FAQ (#1770). */}
          <section data-animate className="mt-20" aria-labelledby="pricing">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('Pricing')}</p>
              <h2 id="pricing" className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('Free for students. Simple for schools.')}</h2>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3 max-w-5xl mx-auto">
              {[
                { who: tr('Students, volunteers, parents and Task Makers'), price: tr('Free'), note: tr('No credit card and no ads.') },
                { who: tr('One club or class, up to 50 students'), price: tr('Free'), note: tr('Every school feature included.') },
                { who: tr('Schools and organizations'), price: tr('Custom price'), note: tr('Paid, priced for your size: a whole school, a district or a nonprofit. Tell us about it and we’ll send a quote.') },
              ].map((p) => (
                <Card key={p.who} className="p-6 border border-white/10 bg-slate-900/70 text-white">
                  <p className="text-sm text-earth-300">{p.who}</p>
                  <p className="mt-2 text-3xl font-bold">{p.price}</p>
                  <p className="mt-2 text-sm text-earth-300 leading-6">{p.note}</p>
                </Card>
              ))}
            </div>
            <p className="mt-5 text-center text-sm">
              <Link to="/contact" className="text-brand-300 hover:text-brand-200 underline underline-offset-4">{tr('Get a quote for your school')}</Link>
            </p>
          </section>

          <section data-animate className="mt-20">
            <div className="text-center">
              <p className="text-sm uppercase tracking-[0.35em] text-brand-600">{tr('FAQ')}</p>
              <h2 className="mt-3 text-3xl font-bold text-earth-950 dark:text-white">{tr('Frequently asked questions.')}</h2>
            </div>
            <div className="mt-8 max-w-2xl mx-auto">
              <Card className="spotlight-card border border-white/10 bg-slate-900/70 text-white p-6 md:p-8">
                {FAQS.map((faq) => (
                  <FaqItem key={faq.q} q={faq.q} a={faq.a} />
                ))}
              </Card>
            </div>
          </section>

          <section ref={endCtaRef} data-animate className="mt-20 rounded-[2rem] bg-gradient-to-br from-brand-600 to-brand-700 p-10 md:p-16 text-center">
            <h2 className="text-3xl md:text-4xl font-bold text-white">{tr('Log your first hours today.')}</h2>
            <p className="mt-3 text-brand-100 max-w-lg mx-auto leading-7">
              {tr('Log your first hours in minutes. It’s free for students, with no credit card and no ads.')}
            </p>
            <EarlyAccessNote className="mt-4" light />
            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <Link to="/register" className="btn-secondary inline-flex items-center gap-2 justify-center bg-white text-brand-700 hover:bg-white/90 px-8 py-3 rounded-xl font-semibold">
                {tr('Create your free account')} <ArrowRight className="w-4 h-4" />
              </Link>
              <Link to="/contact" className="inline-flex items-center gap-2 justify-center border border-white/30 text-white hover:bg-white/10 px-8 py-3 rounded-xl font-semibold transition-colors">
                {tr('Talk to us')}
              </Link>
            </div>
          </section>

          <section data-animate className="mt-16 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <Card className="p-8">
              <h3 className="text-2xl font-semibold text-earth-950 dark:text-white">{tr('Built for fast volunteering workflows')}</h3>
              <p className="mt-4 text-earth-700 dark:text-earth-300 leading-7">
                {tr('From your first log to your first service certificate, VolunTrack keeps the experience smooth and distraction-free. It helps learners, clubs, and service coordinators keep reliable records without complicated setup.')}
              </p>
              <ul className="mt-6 space-y-3 text-sm text-earth-700 dark:text-earth-300">
                <li className="flex items-start gap-3"><CheckCircle className="w-5 h-5 text-brand-500 shrink-0 mt-0.5" /> {tr('Save each session with location, category, and supervisor details')}</li>
                <li className="flex items-start gap-3"><CheckCircle className="w-5 h-5 text-brand-500 shrink-0 mt-0.5" /> {tr('Watch your month and goal progress in one dashboard')}</li>
                <li className="flex items-start gap-3"><CheckCircle className="w-5 h-5 text-brand-500 shrink-0 mt-0.5" /> {tr('Get each entry signed in person, by email, or by the Task Maker')}</li>
                <li className="flex items-start gap-3"><CheckCircle className="w-5 h-5 text-brand-500 shrink-0 mt-0.5" /> {tr('Export proofs instantly for school or community review')}</li>
              </ul>
            </Card>
            <Card className="p-8 bg-gradient-to-br from-brand-600 to-brand-700 text-white">
              <div className="space-y-4">
                <div className="text-sm uppercase tracking-[0.35em] text-brand-200">{tr('What’s new')}</div>
                <div className="text-3xl font-bold">{tr('Sign up for events without an account')}</div>
                <p className="leading-7 text-brand-100">
                  {tr('Anyone 13 or older can now find volunteer opportunities on our website and sign up with just a name and email; after the event, the Task Maker emails them a signed certificate. Students can also scan a paper log, sign their own entries and preview a report before sending it to school.')}
                </p>
                <Link to="/volunteer-opportunities" className="btn-secondary inline-flex items-center gap-2 bg-white text-brand-700 hover:bg-white/90">{tr('Find opportunities')}</Link>
              </div>
            </Card>
          </section>
        </main>

        <Footer tone="dark" className="mt-16" />
        <FloatingStart heroRef={heroCtaRef} hideNearRef={endCtaRef} />
      </div>
    </div>
  )
}
