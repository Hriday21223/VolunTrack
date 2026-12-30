import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Instagram } from 'lucide-react'
import { cn } from '@/utils/cn.js'
import { OPERATOR_NAME, OPERATOR_LOCATION } from '@/lib/business.js'
import { waitlistOpen } from '@/lib/waitlist.js'

const LINKS = [
  { to: '/contact', label: 'Contact' },
  { to: '/status', label: 'Status' },
  { to: '/help', label: 'Help' },
  { to: '/volunteer-opportunities', label: 'Volunteer opportunities' },
  { to: '/guides', label: 'Guides' },
  { to: '/tools', label: 'Free tools' },
  { to: '/demo', label: 'Try the demo' },
  { to: '/for-schools', label: 'For schools' },
  { to: '/press', label: 'Press' },
  { to: '/terms', label: 'Terms' },
  { to: '/refunds', label: 'Refunds' },
  { to: '/privacy', label: 'Privacy' },
]

// Shared footer for the public (logged-out) pages. `tone="dark"` is for
// About, whose background is always dark regardless of theme; the default
// tone is theme-aware for the legal/status pages that follow the app theme.
export default function Footer({ tone = 'auto', className }) {
  const dark = tone === 'dark'
  // Email waitlist link (#1805, feature email_waitlist), only while it's open.
  const [waitlist, setWaitlist] = useState(false)
  useEffect(() => { let live = true; waitlistOpen().then((v) => { if (live) setWaitlist(v) }); return () => { live = false } }, [])
  return (
    <footer
      className={cn(
        'border-t text-sm',
        dark
          ? 'border-white/10 text-earth-400'
          : 'border-earth-200 text-earth-500 dark:border-white/10 dark:text-earth-400',
        className,
      )}
    >
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 flex flex-wrap items-center justify-between gap-4">
        <span>&copy; {new Date().getFullYear()} VolunTrack · {OPERATOR_LOCATION ? `${OPERATOR_NAME}, ${OPERATOR_LOCATION}.` : `${OPERATOR_NAME}${OPERATOR_NAME.endsWith('.') ? '' : '.'}`} All rights reserved.</span>
        <div className="flex flex-wrap items-center gap-4">
          {LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className={cn('transition-colors', dark ? 'hover:text-white' : 'hover:text-earth-900 dark:hover:text-white')}
            >
              {l.label}
            </Link>
          ))}
          <a
            href="https://www.instagram.com/volunteertrackofficial/"
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'inline-flex items-center gap-1.5 transition-colors',
              dark ? 'hover:text-white' : 'hover:text-earth-900 dark:hover:text-white',
            )}
            // Contains the visible text, so "click volunteertrackofficial" works by voice.
            aria-label="@volunteertrackofficial on Instagram"
          >
            <Instagram className="w-4 h-4" />
            @volunteertrackofficial
          </a>
          {waitlist && (
            <Link to="/waitlist" className={cn('transition-colors', dark ? 'hover:text-white' : 'hover:text-earth-900 dark:hover:text-white')}>
              No Instagram? Get launch news by email
            </Link>
          )}
        </div>
      </div>
    </footer>
  )
}
