import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Sprout, Flame, Award, Medal, Trophy, Crown, Compass, Sparkles, CalendarCheck, Sun, TrendingUp, UserPlus, Users, Rocket, Star, Gem,
  BadgeCheck, Printer, Loader2,
} from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useSeo } from '@/hooks/useSeo.js'
import { findBadge } from '@/lib/achievements.js'
import SchoolBadgeIcon from '@/components/SchoolBadgeIcon.jsx'
import { getPublicPortfolio } from '@/lib/portfolio.js'
import { unitLabel } from '@/lib/impactCounts.js'
import { tr } from '@/lib/i18n.js'
import { fmtDate } from '@/utils/date.js'
import { verifiedHowLabel } from '@/lib/verifiedHow.js'

// Public volunteer portfolio (/p/:slug): what a student chose to share from
// their APPROVED hours, for a college application. No sign-in; the slug is the
// key. Kept out of search engines with a robots noindex tag (and the API
// sends X-Robots-Tag), and laid out to print cleanly.

const ICONS = { Sprout, Flame, Award, Medal, Trophy, Crown, Compass, Sparkles, CalendarCheck, Sun, TrendingUp, UserPlus, Users, Rocket, Star, Gem }

function hours(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100
  return tr('{n} h', { n: v.toLocaleString() })
}

export default function Portfolio() {
  const { slug } = useParams()
  const [state, setState] = useState({ status: 'loading' })

  useSeo({
    title: state.data ? tr('{name} · Volunteer portfolio', { name: state.data.name }) : tr('Volunteer portfolio'),
    description: tr('Volunteer hours verified by Task Makers on VolunTrack.'),
    path: `/p/${slug}`,
  })

  useEffect(() => {
    const tag = document.createElement('meta')
    tag.name = 'robots'
    tag.content = 'noindex, nofollow'
    document.head.appendChild(tag)
    return () => tag.remove()
  }, [])

  useEffect(() => {
    let live = true
    setState({ status: 'loading' })
    getPublicPortfolio(slug)
      .then((data) => { if (live) setState({ status: 'ready', data }) })
      .catch((e) => { if (live) setState({ status: e.status === 404 ? 'missing' : 'error', message: e.message }) })
    return () => { live = false }
  }, [slug])

  return (
    <div className="min-h-screen px-4 py-8 page-shell text-earth-900 dark:text-earth-100 print:bg-white print:text-black print:py-0">
      <div className="w-full max-w-2xl mx-auto">
        <Link to="/" className="flex items-center gap-2.5 justify-center mb-6 print:mb-3">
          <img src={`${import.meta.env.BASE_URL}logo-icon.webp`} alt="" className="w-9 h-9 object-contain" />
          <span className="font-display font-bold text-xl">VolunTrack</span>
        </Link>

        {state.status === 'loading' && (
          <Card className="grid place-items-center py-16"><Loader2 className="w-6 h-6 text-brand-600 animate-spin" aria-label={tr('Loading…')} /></Card>
        )}
        {state.status === 'missing' && (
          <Card className="text-center">
            <h1 className="text-xl font-bold">{tr('This portfolio isn\'t available')}</h1>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-2">
              {tr('The link may be mistyped, or the student may have turned their page off or made a new link.')}
            </p>
          </Card>
        )}
        {state.status === 'error' && (
          <Card className="text-center">
            <p className="text-sm text-amber-600 dark:text-amber-300">{state.message}</p>
          </Card>
        )}
        {state.status === 'ready' && <PortfolioBody data={state.data} />}
      </div>
    </div>
  )
}

function PortfolioBody({ data }) {
  const badges = (data.badges || []).map(findBadge).filter(Boolean)
  return (
    <Card padded={false} className="p-6 sm:p-8 print:shadow-none print:border-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{tr('Volunteer portfolio')}</p>
      <h1 className="text-2xl sm:text-3xl font-display font-bold mt-1 break-words">{data.name}</h1>
      {data.school && <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{data.school}</p>}

      <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-4xl font-display font-bold text-brand-700 dark:text-brand-300">{hours(data.totalHours)}</div>
          <div className="text-sm text-earth-500 dark:text-earth-400">
            {data.entryCount === 1 ? tr('1 approved entry') : tr('{n} approved entries', { n: data.entryCount })}
          </div>
        </div>
      </div>

      {data.verification?.length > 0 && (
        <section className="mt-6 rounded-xl border border-brand-200 dark:border-[#1f2e25] p-4 break-inside-avoid" data-testid="verified-record">
          <h2 className="font-display font-semibold flex items-center gap-2"><BadgeCheck className="w-4 h-4 text-brand-600" /> {tr('Verified record')}</h2>
          <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{tr('Every hour here was confirmed by someone other than the student. Hours still waiting or sent back are never shown.')}</p>
          <ul className="mt-3 grid gap-1 text-sm">
            {data.verification.map((v) => (
              <li key={v.how} className="flex justify-between gap-3">
                <span>{verifiedHowLabel(v.how)}</span>
                <span className="tabular-nums text-earth-500 dark:text-earth-400 shrink-0">{hours(v.hours)} · {v.entries === 1 ? tr('1 entry') : tr('{n} entries', { n: v.entries })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.entryCount > 0 ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-300">
          <BadgeCheck className="w-4 h-4 shrink-0" /> {tr('Hours verified by Task Makers on VolunTrack')}
        </p>
      ) : (
        <p className="mt-3 text-sm text-earth-500 dark:text-earth-400">{tr('No approved hours yet.')}</p>
      )}

      {data.categories?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('Hours by category')}</h2>
          <ul className="space-y-2">
            {data.categories.map((c) => (
              <li key={c.category}>
                <div className="flex justify-between gap-3 text-sm">
                  <span>{tr(c.category)}</span>
                  <span className="font-medium tabular-nums">{hours(c.hours)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-earth-100 dark:bg-[#1f2e25] mt-1 overflow-hidden print:border print:border-earth-200">
                  <div className="h-full bg-brand-500" style={{ width: `${data.totalHours ? Math.max(2, (c.hours / data.totalHours) * 100) : 0}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.impact?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('What their hours did')}</h2>
          <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {data.impact.map((t) => (
              <li key={t.unit} className="rounded-xl border border-earth-100 dark:border-[#1f2e25] px-3 py-2">
                <div className="font-display text-xl font-bold tabular-nums">{Number(t.count).toLocaleString()}</div>
                <div className="text-sm text-earth-500">{unitLabel(t.unit)}</div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-earth-400 mt-2">{tr('Counted by the student on approved entries.')}</p>
        </section>
      )}

      {data.kindWords?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('Kind words')}</h2>
          <ul className="space-y-3">
            {data.kindWords.map((w, i) => (
              <li key={i} className="rounded-xl border border-earth-100 dark:border-[#1f2e25] p-4">
                <blockquote className="text-sm whitespace-pre-wrap break-words">&ldquo;{w.message}&rdquo;</blockquote>
                <p className="text-xs text-earth-500 mt-2">
                  — {w.from === 'Event organizer' ? tr('Task Maker') : tr('Supervisor')}{w.what ? `, ${w.what}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.skills?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('Top skills')}</h2>
          <ul className="flex flex-wrap gap-2">
            {data.skills.map((k) => (
              <li key={k.skill} className="rounded-full border border-earth-100 dark:border-[#1f2e25] px-3 py-1 text-sm">
                {tr(k.skill)} <span className="text-earth-500 tabular-nums">· {hours(k.hours)}</span>
                {k.vouched > 0 && (
                  <span className="ml-1.5 text-brand-700 dark:text-brand-300 font-medium" title={tr('A supervisor saw this skill and vouched for it when signing off the hours.')}>
                    ✓ {k.vouched === 1 ? tr('vouched by a supervisor') : tr('vouched by supervisors {n} times', { n: k.vouched })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(badges.length > 0 || data.schoolBadges?.length > 0) && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('Badges')}</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {badges.map((b) => {
              const Icon = ICONS[b.icon] || Trophy
              return (
                <li key={b.id} className="flex items-center gap-2.5 rounded-xl border border-earth-100 dark:border-[#1f2e25] px-3 py-2 text-sm">
                  <Icon className="w-4 h-4 text-brand-600 shrink-0" /> {b.title}
                </li>
              )
            })}
            {/* Badges from school challenges (#1520), in the school's own look. */}
            {(data.schoolBadges || []).map((b, i) => (
              <li key={`school-${i}`} className="flex items-center gap-2.5 rounded-xl border border-earth-100 dark:border-[#1f2e25] px-3 py-2 text-sm">
                <SchoolBadgeIcon icon={b.icon} color={b.color} size="sm" />
                <span className="min-w-0">
                  <span className="block">{b.name}</span>
                  <span className="block text-xs text-earth-500 dark:text-earth-400">{b.school ? `${b.title} · ${b.school}` : b.title}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* References the student chose to show, whose writers agreed (#593). */}
      {data.references?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('References')}</h2>
          <ul className="space-y-4">
            {data.references.map((r, i) => (
              <li key={`${r.date}-${i}`} className="rounded-xl border border-earth-100 dark:border-[#1f2e25] p-4 break-inside-avoid">
                <p className="text-sm whitespace-pre-line">{r.text}</p>
                <p className="text-sm font-medium mt-3">{r.writerName}{r.writerTitle ? `, ${r.writerTitle}` : ''}</p>
                <p className="text-xs text-earth-500 dark:text-earth-400">{[r.organization, r.relationship, fmtDate(r.date)].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.activities?.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display font-semibold mb-3">{tr('Activities')}</h2>
          <ul className="divide-y divide-earth-100 dark:divide-[#1f2e25]">
            {data.activities.map((a, i) => (
              <li key={`${a.date}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-sm break-inside-avoid">
                <div className="min-w-0">
                  <div className="font-medium break-words">{a.title}</div>
                  <div className="text-xs text-earth-500 dark:text-earth-400">{fmtDate(a.date)}{a.how ? ` · ${verifiedHowLabel(a.how)}` : ''}</div>
                </div>
                <span className="font-medium tabular-nums shrink-0">{hours(a.hours)}</span>
              </li>
            ))}
          </ul>
          {data.activitiesTruncated && (
            <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{tr('Showing the most recent {n} activities.', { n: data.activities.length })}</p>
          )}
        </section>
      )}

      <div className="mt-8 pt-4 border-t border-earth-100 dark:border-[#1f2e25] flex flex-wrap items-center justify-between gap-3 text-xs text-earth-500 dark:text-earth-400">
        <span>
          {tr('Shared by the student from VolunTrack. Only hours a Task Maker or supervisor approved are counted.')}
          {data.checkedAt && <> {tr('This page is live: it was up to date on {date}.', { date: fmtDate(data.checkedAt.slice(0, 10)) })}</>}
        </span>
        <button onClick={() => window.print()} className="btn-secondary inline-flex items-center gap-1.5 text-sm print:hidden">
          <Printer className="w-4 h-4" /> {tr('Print')}
        </button>
      </div>
    </Card>
  )
}
