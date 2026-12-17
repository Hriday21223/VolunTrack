import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, ChevronRight, Download, Zap } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { GUIDES, guideBySlug } from '@/lib/guides.js'
import NotFound from '@/pages/NotFound.jsx'
import { tr } from '@/lib/i18n.js'

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')

// /guides and /guides/:slug (#487): practical articles for what students and
// parents search for, each ending in a sign-up. Content lives in
// src/lib/guides.js; prerendered by scripts/prerender.mjs and listed in the
// sitemap by scripts/generate-seo-files.mjs.

function Header() {
  return (
    <PublicHeader>
      <Link to="/login" className="btn-ghost">{tr('Sign in')}</Link>
      <Link to="/register" className="btn-primary hidden sm:inline-flex">{tr('Get started free')}</Link>
    </PublicHeader>
  )
}

function SignUpCta() {
  return (
    <Card className="mt-10 text-center">
      <h2 className="text-xl font-bold">{tr('Track your hours with VolunTrack')}</h2>
      <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{tr('Free for students. Log hours in a minute, see your goal, and export a report when it’s due.')}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <Link to="/register" className="btn-primary">{tr('Create a free account')} <ArrowRight className="w-4 h-4" /></Link>
        <Link to="/demo" className="btn-ghost">{tr('Try the demo')}</Link>
        <Link to="/for-schools" className="btn-ghost">{tr('For schools')}</Link>
      </div>
    </Card>
  )
}

export function GuidesIndex() {
  useSeo({
    title: 'Volunteer Hour Guides',
    description: 'Practical guides for students and parents: NHS service hours, community service hours, how many hours you need, a free printable log sheet, the President’s Volunteer Service Award and finding places to volunteer.',
    path: '/guides',
    image: '/og/guides.png',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Volunteer Hour Guides',
      url: `${SITE_URL}/guides`,
      hasPart: GUIDES.map((g) => ({ '@type': 'Article', headline: g.title, url: `${SITE_URL}/guides/${g.slug}` })),
    },
  })
  useEffect(() => { window.scrollTo(0, 0) }, [])

  return (
    <div className="min-h-screen page-shell">
      <Header />
      <main className="max-w-3xl mx-auto px-4 md:px-8 pb-20">
        <h1 className="text-3xl md:text-4xl font-bold text-center">{tr('Volunteer hour guides')}</h1>
        <p className="text-center text-earth-500 dark:text-earth-400 mt-3">{tr('Simple, practical advice for logging service hours that count.')}</p>
        <ul className="mt-10 space-y-4">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Link to={`/guides/${g.slug}`} className="block group">
                <Card className="transition group-hover:border-brand-500/50">
                  <h2 className="text-lg font-semibold flex items-center gap-2"><BookOpen className="w-4 h-4 text-brand-500 shrink-0" /> {g.title}</h2>
                  <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">{g.description}</p>
                  <span className="mt-3 inline-flex items-center gap-1 text-sm text-brand-600 dark:text-brand-400">{tr('Read the guide')} <ChevronRight className="w-4 h-4" /></span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
        <SignUpCta />
      </main>
      <Footer />
    </div>
  )
}

function Paragraph({ p }) {
  if (Array.isArray(p)) {
    return (
      <ul className="list-disc pl-6 space-y-1.5">
        {p.map((item) => <li key={item}>{item}</li>)}
      </ul>
    )
  }
  return <p>{p}</p>
}

// The free printable log sheet (the volunteer-hours-log-sheet guide): the
// same blank log the app prints from Scan a paper log, built in the browser.
const BLANK_LOG_COLUMNS = ['Date', 'Activity / Place', 'Hours', 'Supervisor', 'Supervisor email', 'Supervisor signature']
function BlankLogDownload() {
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const { blankPaperLogPDF } = await import('@/lib/export.js')
      await blankPaperLogPDF({ columns: BLANK_LOG_COLUMNS })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <p className="text-earth-700 dark:text-earth-200">{tr('Free volunteer hours log sheet, ready to print (PDF, letter size).')}</p>
      <button type="button" className="btn-primary" onClick={download} disabled={busy}>
        <Download className="w-4 h-4" aria-hidden="true" />{' '}{busy ? tr('Preparing…') : tr('Download the log sheet')}
      </button>
    </Card>
  )
}

// Section anchors for the table of contents (#1543): stable, readable ids.
const sectionId = (heading) => heading.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Minutes to read, at about 200 words a minute.
function readingMinutes(guide) {
  const text = [guide.answer, guide.intro, ...guide.sections.flatMap((s) => [s.heading, ...s.body.flat()])].join(' ')
  return Math.max(1, Math.round(text.split(/\s+/).length / 200))
}

export function GuidePage() {
  const { slug } = useParams()
  const guide = guideBySlug(slug)
  useSeo(guide ? {
    title: guide.title,
    description: guide.description,
    path: `/guides/${guide.slug}`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: guide.title,
        description: guide.description,
        abstract: guide.answer,
        dateModified: guide.updated,
        datePublished: guide.updated,
        mainEntityOfPage: `${SITE_URL}/guides/${guide.slug}`,
        author: { '@type': 'Organization', name: 'VolunTrack', url: SITE_URL },
        publisher: { '@type': 'Organization', name: 'VolunTrack', logo: { '@type': 'ImageObject', url: `${SITE_URL}/app-icon.png` } },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: 'Guides', item: `${SITE_URL}/guides` },
          { '@type': 'ListItem', position: 3, name: guide.short, item: `${SITE_URL}/guides/${guide.slug}` },
        ],
      },
    ],
  } : { title: 'Guide not found', path: '/guides' })
  useEffect(() => { window.scrollTo(0, 0) }, [slug])

  if (!guide) return <NotFound />
  const others = GUIDES.filter((g) => g.slug !== guide.slug)

  return (
    <div className="min-h-screen page-shell">
      <Header />
      <main className="max-w-3xl mx-auto px-4 md:px-8 pb-20">
        <nav aria-label="Breadcrumb" className="text-sm text-earth-500 dark:text-earth-400">
          <Link to="/" className="hover:underline">{tr('Home')}</Link>{' / '}
          <Link to="/guides" className="hover:underline">{tr('Guides')}</Link>
        </nav>
        <article>
          <h1 className="mt-3 text-3xl md:text-4xl font-bold leading-tight">{guide.title}</h1>
          <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">Updated {new Date(`${guide.updated}T00:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} · {readingMinutes(guide)} min read</p>
          {/* The answer first (#1543): what people searched for, before the detail. */}
          <div className="mt-6 rounded-2xl border border-brand-300/60 dark:border-brand-700/50 bg-brand-50 dark:bg-brand-900/20 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />Short answer
            </p>
            <p className="mt-1.5 text-earth-800 dark:text-earth-100">{guide.answer}</p>
          </div>
          <p className="mt-6 text-lg text-earth-700 dark:text-earth-200">{guide.intro}</p>
          {guide.sections.length > 2 && (
            <nav aria-label="On this page" className="mt-6 rounded-2xl border border-earth-200 dark:border-[#24382c] p-4">
              <p className="text-sm font-semibold">On this page</p>
              <ol className="mt-2 space-y-1 text-sm list-decimal list-inside">
                {guide.sections.map((sec) => (
                  <li key={sec.heading}><a href={`#${sectionId(sec.heading)}`} className="text-brand-600 dark:text-brand-400 hover:underline">{sec.heading}</a></li>
                ))}
              </ol>
            </nav>
          )}
          {guide.download === 'blank-log' && <BlankLogDownload />}
          {guide.link && (
            <Card className="mt-6 flex justify-center">
              <Link to={guide.link.to} className="btn-primary">{tr(guide.link.label)} <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
            </Card>
          )}
          <Card className="mt-8 space-y-8 text-earth-700 dark:text-earth-200">
            {guide.sections.map((s) => (
              <section key={s.heading} id={sectionId(s.heading)} className="space-y-3 scroll-mt-24">
                <h2 className="text-xl font-semibold text-earth-900 dark:text-white">{s.heading}</h2>
                {s.body.map((p, i) => <Paragraph key={i} p={p} />)}
              </section>
            ))}
          </Card>
        </article>
        <SignUpCta />
        <section className="mt-10">
          <h2 className="text-lg font-semibold">{tr('More guides')}</h2>
          <ul className="mt-3 space-y-2">
            {others.map((g) => (
              <li key={g.slug}><Link to={`/guides/${g.slug}`} className="text-brand-600 dark:text-brand-400 hover:underline">{g.title}</Link></li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  )
}
