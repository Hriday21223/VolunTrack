#!/usr/bin/env node
// Regenerates public/robots.txt and public/sitemap.xml with the real site
// domain baked in, so the deploy's `npm run build` (which runs this via the
// "prebuild" npm script) always ships correct static SEO files without
// hand-editing them whenever the deployed domain changes.
//
// Uses Vite's own env-loading (same precedence as `vite build` itself) so
// this stays in sync with vite.config.js. When VITE_SITE_URL is unset it
// writes nothing, leaving the committed files as they are — falling back to
// localhost here would dirty tracked files with URLs that must never ship.
import { writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import { GUIDES } from '../src/lib/guides.js'
import { DISALLOWED_PATHS, SITEMAP_ENTRIES } from './seo-pages.mjs'
import { dirname, resolve } from 'path'
import { loadEnv } from 'vite'
import { resolveSiteUrl } from './site-url.mjs'
import { llmsFullText } from './llms-full.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = resolve(__dirname, '../public')

// This script only ever runs as `prebuild` immediately before `vite build`,
// which defaults to mode "production" — match that so it reads the same
// .env files vite build itself will use.
const env = loadEnv('production', resolve(__dirname, '..'), '')
if (!env.VITE_SITE_URL) {
  console.log('[generate-seo-files] VITE_SITE_URL is unset — keeping the committed public/robots.txt, public/sitemap.xml and public/llms.txt (llms-full.txt is made only at deploy)')
  process.exit(0)
}
const SITE_URL = resolveSiteUrl(env)

// Search engines mostly ignore changefreq/priority and use <lastmod> to decide
// what to re-crawl, and they stop trusting it when it's always "today". So
// each entry's date is the last commit that touched its page's source (`src`),
// YYYY-MM-DD as the sitemap format expects. Without git history (a shallow
// clone gives every file the same date) the entry has no <lastmod> at all,
// which is better than a wrong one; the deploy workflow fetches full history.
function lastChanged(files) {
  if (!files?.length) return null
  try {
    if (execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true') return null
    const day = execFileSync('git', ['log', '-1', '--format=%cs', '--', ...files], { encoding: 'utf8' }).trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
  } catch {
    return null
  }
}

// AI / LLM crawlers we explicitly welcome so the marketing pages can be read,
// summarised, and cited by answer engines. A named User-agent group is the
// most specific match for that bot, so each one has to repeat the Disallow
// list — otherwise the bot would ignore the `*` group's rules and reach the
// token-bearing / authenticated routes.
const AI_CRAWLERS = [
  'GPTBot', 'ChatGPT-User', 'OAI-SearchBot',        // OpenAI
  'ClaudeBot', 'Claude-Web', 'anthropic-ai',        // Anthropic
  'PerplexityBot', 'Perplexity-User',               // Perplexity
  'Google-Extended',                                // Gemini / Vertex
  'Applebot-Extended',                              // Apple Intelligence
  'CCBot',                                          // Common Crawl
  'Amazonbot', 'Bytespider', 'Meta-ExternalAgent', 'cohere-ai',
]

const disallowBlock = DISALLOWED_PATHS.map((p) => `Disallow: ${p}`).join('\n')

const robotsTxt = `User-agent: *
Allow: /
${disallowBlock}

${AI_CRAWLERS.map((ua) => `User-agent: ${ua}`).join('\n')}
Allow: /
${disallowBlock}

Sitemap: ${SITE_URL}/sitemap.xml
`

// llms.txt — an at-a-glance map of the site for LLMs, following the
// llmstxt.org convention: an H1, a one-line summary, then curated links.
const llmsTxt = `# VolunTrack

> VolunTrack is a free volunteer hour tracker for students, parents, volunteers, schools, and organizations. Log hours, set goals, earn badges, get supervisor verification by email, and export PDF/CSV reports and certificates for school and community-service requirements.

## Core pages

- [Home / overview](${SITE_URL}/): what VolunTrack is, features, pricing, and FAQ
- [Help & Handbooks](${SITE_URL}/help): role-by-role guides and a full FAQ for students, parents, volunteers, schools, school co-admins, organizations, and admins
- [Sign up](${SITE_URL}/register): create a free student, parent, or volunteer account
- [School sign up](${SITE_URL}/school/register): start a free club for up to 50 students with no code, or set up a whole school with the one-time registration code VolunTrack provides (contact us for a quote), then manage students and review hours
- [Organization sign up](${SITE_URL}/organization/register): manage multiple schools under one organization
- [For schools](${SITE_URL}/for-schools): for NHS, Key Club and service-club advisers — approving hours, requirements, QR check-in, reports, and the starter kit (join link, QR flyer, ready-to-send messages)
- [For NHS advisers](${SITE_URL}/for-nhs-advisers): for National Honor Society chapter advisers — members log service hours on their phones, supervisors confirm by email, the adviser sees who is behind; free for one chapter up to 50 members
- [Student privacy for schools](${SITE_URL}/school-privacy): how VolunTrack protects student data in plain English — who sees records, students under 13 (COPPA), FERPA, security, access records, a school's own storage, export and deletion
- [Press kit](${SITE_URL}/press): a short description of VolunTrack, quick facts, the founder, and logos and screenshots to download; launches February 28, 2027
- [Demo](${SITE_URL}/demo): try sample dashboards without an account — a student (goal progress, weekly pace, verified hours, badges, a practice log entry), a club adviser (members' progress, approving hours), a parent (a child's hours, read only) and an event host (sign-ups, waitlist, check-in); nothing is saved
- [Free tools](${SITE_URL}/tools): free, no-account tools for students
- [Volunteer hours calculator](${SITE_URL}/tools/volunteer-hours-calculator): how many volunteer hours a week a student needs to reach a goal by a deadline
- [PVSA checker](${SITE_URL}/tools/pvsa-checker): which President’s Volunteer Service Award level (Bronze, Silver, Gold) an age and 12 months of hours reach
- [Activity description writer](${SITE_URL}/tools/activity-description): turns a student's notes into Common App activity descriptions of 150 characters or fewer (a template, not AI; nothing is sent)
- [Guides](${SITE_URL}/guides): practical articles on logging service hours (every guide in full: [llms-full.txt](${SITE_URL}/llms-full.txt))
${GUIDES.map((g) => `- [${g.title}](${SITE_URL}/guides/${g.slug}): ${g.description}`).join('\n')}
- [Developers](${SITE_URL}/developers): the read-only API and webhooks for schools, districts and event organizers
- [Contact](${SITE_URL}/contact): support and feedback
- [System status](${SITE_URL}/status): live service status

## Key facts

- Free for students, volunteers and parents. One club or class with up to 50 students is free too, with every feature; a whole school, a larger club or an organization (district) is paid, with a quote from VolunTrack
- For NHS, Key Club, service clubs, schools and districts in the US; built for community service and volunteer hour requirements
- Students log hours in about a minute (date, hours, activity, place, supervisor), add proof as a photo, file or link, and see progress toward their goal or school requirement
- Hours can be confirmed by a supervisor from an emailed link (no account needed), by the event organizer, by QR check-in and check-out at events, or by the school's adviser in one place
- Scan a paper log: a photo or PDF of a paper hours sheet becomes entries to check, and a blank log can be printed
- Reports: PDF and CSV hours reports, printable certificates, a graduation report for counselors, an impact report, Common App activity entries, and a signed transcript anyone can verify
- Schools set their own rules: required fields, hour requirements by grade, approved places, award levels (e.g. Bronze/Silver/Gold), deadlines with automatic reminders
- Event organizers (nonprofits, clubs) post events with shifts, waitlists, waivers and QR or kiosk check-in, then sign everyone's hours in one place
- Parents link to their student's account, see their hours, set a weekly goal and get a weekly summary
- Available in 11 languages: English, Spanish, Vietnamese, Chinese, Hindi, Arabic, Portuguese, French, Bengali, Russian and Japanese
- Privacy: VolunTrack never sells personal data; students under 13 need a parent's approval to sign up; people can download their data anytime
- Works in any web browser and installs as an app (Progressive Web App); works offline after the first visit
- A read-only API and webhooks for schools, districts and organizers ([Developers](${SITE_URL}/developers))

## Policies

- [Privacy](${SITE_URL}/privacy)
- [Terms](${SITE_URL}/terms)
`

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_ENTRIES.map(({ path, src, changefreq, priority }) => `  <url>
    <loc>${SITE_URL}${path}</loc>
${lastChanged(src) ? `    <lastmod>${lastChanged(src)}</lastmod>\n` : ''}    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`).join('\n')}
</urlset>
`

writeFileSync(resolve(PUBLIC_DIR, 'robots.txt'), robotsTxt)
writeFileSync(resolve(PUBLIC_DIR, 'sitemap.xml'), sitemapXml)
writeFileSync(resolve(PUBLIC_DIR, 'llms.txt'), llmsTxt)
writeFileSync(resolve(PUBLIC_DIR, 'llms-full.txt'), llmsFullText(SITE_URL))

console.log(`[generate-seo-files] wrote public/robots.txt, public/sitemap.xml and public/llms.txt for ${SITE_URL}`)
