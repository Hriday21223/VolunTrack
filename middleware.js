// Vercel Routing Middleware (#1388): every /api request from the website goes
// on to the backend from here, so people only ever see the website's own
// address. It adds two headers the backend trusts only together:
//   x-vt-proxy      the shared secret (VT_PROXY_SECRET here, PROXY_SECRET on
//                   Render), so a request straight to the backend can't fake it
//   x-vt-client-ip  the caller's own address, which Vercel sets itself and a
//                   visitor can't change, so the backend's per-address limits
//                   keep counting people instead of Vercel's servers
// Without the secret it still passes the request on, just without them.
// vercel.json has the same /api rewrite as a fallback.
//
// Link previews go through here too: when a chat app or social site fetches
// /join/<code>, /invite/<code>, /p/<slug>, /y/<slug>, /with/<code>/<task>
// or /opportunities?task=,
// it gets the backend's preview page (/api/og/…) with the same two headers,
// so its address counts and the backend's address never appears. Everyone
// else carries on to the app.
import { next, rewrite } from '@vercel/functions'

const BACKEND = 'https://voluntrack-backend-frrh.onrender.com'

export const config = {
  matcher: ['/api/:path*', '/join/:path*', '/invite/:path*', '/p/:path*', '/y/:path*', '/with/:path*', '/opportunities'],
  runtime: 'nodejs',
}

// Link-preview robots (the same list vercel.json used to match).
const PREVIEW_BOTS = /facebookexternalhit|facebot|whatsapp|twitterbot|slackbot|slack-imgproxy|discordbot|telegrambot|linkedinbot|skypeuripreview|snap url preview|pinterestbot|redditbot|applebot|iframely|embedly/i
const PREVIEW_PAGES = [
  [/^\/join\/([^/]+)\/?$/, 'join'],
  [/^\/invite\/([^/]+)\/?$/, 'invite'],
  [/^\/p\/([^/]+)\/?$/, 'p'],
  [/^\/y\/([^/]+)\/?$/, 'y'],
]

// The backend preview page for a robot's request, or null for everyone else.
export function previewUrl(requestUrl, userAgent) {
  if (!PREVIEW_BOTS.test(String(userAgent || ''))) return null
  const url = new URL(requestUrl)
  let path = null
  for (const [re, kind] of PREVIEW_PAGES) {
    const m = re.exec(url.pathname)
    if (m) path = `/api/og/${kind}/${encodeURIComponent(decodeURIComponentSafe(m[1]))}`
  }
  // "Volunteer with me" (#1445): /with/<invite code>/<task id>.
  const withLink = /^\/with\/([a-z2-9]{10})\/([A-Za-z0-9_-]+)\/?$/.exec(url.pathname)
  if (withLink) path = `/api/og/with/${withLink[1]}/${withLink[2]}`
  if (url.pathname === '/opportunities') {
    const task = url.searchParams.get('task') || ''
    if (/^[A-Za-z0-9_-]+$/.test(task)) path = `/api/og/event/${task}`
  }
  if (!path) return null
  const dest = new URL(BACKEND)
  dest.pathname = path
  return dest.origin === BACKEND ? dest : null
}

function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s) } catch { return s }
}

// The address to send a request on to: always the backend's host, and only
// for paths under /api. Setting pathname (rather than resolving the path
// against BACKEND) keeps a path like //other.host/x on the backend.
export function backendUrl(requestUrl) {
  const url = new URL(requestUrl)
  if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return null
  const dest = new URL(BACKEND)
  dest.pathname = url.pathname
  dest.search = url.search
  return dest.origin === BACKEND ? dest : null
}

export default function middleware(request) {
  const isApi = /^\/api(\/|$)/.test(new URL(request.url).pathname)
  const dest = isApi ? backendUrl(request.url) : previewUrl(request.url, request.headers.get('user-agent'))
  if (!dest) return isApi ? new Response('Not found', { status: 404 }) : next()
  const headers = new Headers(request.headers)
  headers.delete('x-vt-proxy')
  headers.delete('x-vt-client-ip')
  headers.delete('x-vt-client-country')
  for (const name of [...headers.keys()]) if (name.startsWith('x-middleware-')) headers.delete(name)
  const secret = process.env.VT_PROXY_SECRET
  const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  if (secret) {
    headers.set('x-vt-proxy', secret)
    if (ip) headers.set('x-vt-client-ip', ip)
    // The visitor's country, which Vercel works out itself (#1406, site insights).
    const country = request.headers.get('x-vercel-ip-country')
    if (country) headers.set('x-vt-client-country', country)
  }
  return rewrite(dest, { request: { headers } })
}
