// What search engines may index (sitemap.xml) and must skip (robots.txt).
// Used by generate-seo-files.mjs to write both files, and by
// tests/seo.test.js, which fails if a sitemap page is blocked by robots.txt
// (a bare '/log' once blocked /login) or isn't prerendered.
import { GUIDES } from '../src/lib/guides.js'

// Paths with no standalone SEO value and/or that carry sensitive tokens in
// their query string, plus every authenticated in-app route. Keep this in
// sync with the <Route> list in src/App.jsx.
export const DISALLOWED_PATHS = [
  // Public but token-bearing / pure utility flows.
  '/forgot-password',
  // A tablet running a task's kiosk from the organizer's QR (#1197).
  '/kiosk-device/',
  // A check-in helper's one-event link and the optional supervisor sign-in (#1801).
  '/checkin-helper',
  '/supervisor$',
  // An event's check-in code, now open without signing in (#1199).
  '/checkin/',
  '/school-chat',
  '/reset-password',
  '/reset-pin',
  '/sync-login',
  '/verify-hours',
  // One page per school's join link (#491): nothing for a search result.
  '/join/',
  // A student's personal invite link (#493).
  '/invite/',
  // A friend's "Volunteer with me" link for one task (#1445).
  '/with/',
  // A student's Year in review share link (#1005).
  '/y/',
  // An event ticket (#1071): the link is the ticket.
  '/events/ticket',
  // The admin's door screen (#1076).
  '/events/checkin/',
  // The self check-in kiosk (#1087).
  '/events/kiosk/',
  // A volunteer's join page for an online task (#1075).
  '/online/',
  '/handover',
  '/admin-invite',
  // The parent account's one-time set-up link (#1099).
  '/parent-setup',
  // The same for a school or organization made after a call.
  '/account-setup',
  // The picture key reset link (server/pictureKeyReset.js).
  '/picture-key-reset',
  '/parent-approval',
  '/email-preferences',
  // Email waitlist for launch news and its leave link (#1805).
  '/waitlist',
  // An admin's booking page and the signed link that moves or cancels a call.
  '/book',
  // Video calls, each behind its own link (#1919).
  '/call',
  '/s/',
  '/sign-certificate/',
  // The emailed link for a sign-up without an account (its token is the credential).
  '/signup/',
  // Authenticated app pages, behind a login/admin guard.
  '/parent',
  // Robots rules match by prefix, so a bare '/log' also blocked /login
  // (Search Console: "Blocked by robots.txt"). '$' ends the match at /log,
  // '/log?' covers its links like /log?shift=…; Google and Bing read both.
  '/log$',
  '/log?',
  '/calendar',
  '/achievements',
  '/reminders',
  '/reports',
  '/profile',
  '/settings',
  '/my-tasks',
  '/admin',
  '/school/dashboard',
  '/my-documents',
  '/organization/dashboard',
  // Backend API — not actually served on this domain in production
  // (VITE_API_URL points elsewhere), disallowed defensively anyway.
  '/api/',
]

// Public marketing / signup pages that should be indexed. `/about` is
// intentionally omitted — it canonicalizes to `/` (see About.jsx) to avoid
// duplicate content, so it's crawlable but not a separate sitemap entry.
export const SITEMAP_ENTRIES = [
  { path: '/', src: ['src/pages/About.jsx'], changefreq: 'weekly', priority: '1.0' },
  { path: '/register', src: ['src/pages/Register.jsx'], changefreq: 'monthly', priority: '0.8' },
  { path: '/register/student', src: ['src/pages/Register.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/register/parent', src: ['src/pages/Register.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/register/organizer', src: ['src/pages/Register.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/for-schools', src: ['src/pages/ForSchools.jsx'], changefreq: 'monthly', priority: '0.8' },
  { path: '/for-nhs-advisers', src: ['src/pages/ForNhsAdvisers.jsx'], changefreq: 'monthly', priority: '0.8' },
  { path: '/school-privacy', src: ['src/pages/SchoolPrivacy.jsx'], changefreq: 'monthly', priority: '0.6' },
  { path: '/school/register', src: ['src/pages/SchoolRegister.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/organization/register', src: ['src/pages/OrganizationRegister.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/contact', src: ['src/pages/Contact.jsx'], changefreq: 'monthly', priority: '0.6' },
  { path: '/login', src: ['src/pages/Login.jsx'], changefreq: 'monthly', priority: '0.5' },
  { path: '/help', src: ['src/pages/Help.jsx'], changefreq: 'monthly', priority: '0.5' },
  { path: '/status', src: ['src/pages/Status.jsx'], changefreq: 'daily', priority: '0.3' },
  // Schools and districts reviewing an app look for these.
  { path: '/privacy', src: ['src/pages/Privacy.jsx'], changefreq: 'monthly', priority: '0.4' },
  { path: '/terms', src: ['src/pages/Terms.jsx'], changefreq: 'monthly', priority: '0.4' },
  { path: '/refunds', src: ['src/pages/Refunds.jsx'], changefreq: 'monthly', priority: '0.3' },
  // Try it without an account (#1438).
  // Press and launch kit (#1455).
  { path: '/press', src: ['src/pages/Press.jsx'], changefreq: 'monthly', priority: '0.5' },
  { path: '/demo', src: ['src/pages/Demo.jsx', 'src/components/demo/StudentDemo.jsx', 'src/components/demo/AdviserDemo.jsx', 'src/components/demo/ParentDemo.jsx', 'src/components/demo/HostDemo.jsx'], changefreq: 'monthly', priority: '0.8' },
  // Free tools (#1434): no account needed.
  { path: '/tools', src: ['src/pages/tools/ToolsIndex.jsx'], changefreq: 'monthly', priority: '0.7' },
  { path: '/tools/volunteer-hours-calculator', src: ['src/pages/tools/HoursCalculator.jsx', 'src/lib/freeTools.js'], changefreq: 'monthly', priority: '0.8' },
  { path: '/tools/pvsa-checker', src: ['src/pages/tools/PvsaChecker.jsx', 'src/lib/freeTools.js'], changefreq: 'monthly', priority: '0.8' },
  { path: '/tools/activity-description', src: ['src/pages/tools/ActivityWriter.jsx', 'src/lib/activityWriter.js'], changefreq: 'monthly', priority: '0.8' },
  // Guides (src/lib/guides.js) are what students and parents search for.
  { path: '/guides', src: ['src/pages/Guides.jsx', 'src/lib/guides.js'], changefreq: 'monthly', priority: '0.6' },
  ...GUIDES.map((g) => ({ path: `/guides/${g.slug}`, src: ['src/pages/Guides.jsx', 'src/lib/guides.js'], changefreq: 'monthly', priority: '0.7' })),
  // Open opportunities anyone can browse; signing up needs an account.
  { path: '/volunteer-opportunities', src: ['src/pages/PublicOpportunities.jsx'], changefreq: 'daily', priority: '0.8' },
  // The public API docs (#622), prerendered like the rest.
  { path: '/developers', src: ['src/pages/Developers.jsx'], changefreq: 'monthly', priority: '0.5' },
]


/**
 * Whether a robots.txt Disallow rule blocks `path`, the way Google and Bing
 * read it: a prefix match, '*' for any characters, and a trailing '$' to end
 * the match there.
 */
export function robotsRuleBlocks(rule, path) {
  const anchored = rule.endsWith('$')
  const body = (anchored ? rule.slice(0, -1) : rule)
    .split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path)
}

// IndexNow (Bing, Yandex, Naver, Seznam; not Google): after a production
// deploy, scripts/indexnow.mjs tells them which sitemap pages changed. The
// key isn't a secret; it's published at /<key>.txt (public/), which is how
// they know the ping comes from this site.
export const INDEXNOW_KEY = '6e892c295bb0e1f9be481965265596b4'
