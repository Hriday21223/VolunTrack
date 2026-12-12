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
import { rewrite } from '@vercel/functions'

const BACKEND = 'https://voluntrack-backend-frrh.onrender.com'

export const config = { matcher: '/api/:path*', runtime: 'nodejs' }

export default function middleware(request) {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  headers.delete('x-vt-proxy')
  headers.delete('x-vt-client-ip')
  const secret = process.env.VT_PROXY_SECRET
  const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  if (secret) {
    headers.set('x-vt-proxy', secret)
    if (ip) headers.set('x-vt-client-ip', ip)
  }
  return rewrite(new URL(url.pathname + url.search, BACKEND), { request: { headers } })
}
