// Requests the website passes on (#1388, middleware.js at the repo root) carry
// the shared secret in x-vt-proxy and the caller's own address in
// x-vt-client-ip. When the secret matches PROXY_SECRET, that address becomes
// X-Forwarded-For, so req.ip (trust proxy 1) is the person, not Vercel's
// server, and every per-address rate limit keeps working. Both headers are
// always removed, so nothing downstream sees the secret and a request straight
// to the backend can't pick its own address.
import crypto from 'node:crypto'
import net from 'node:net'

export function secretMatches(given, secret = process.env.PROXY_SECRET) {
  if (!secret || typeof given !== 'string' || !given) return false
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(secret).digest()
  return crypto.timingSafeEqual(a, b)
}

export function trustSiteProxy(req, _res, next) {
  const given = req.headers['x-vt-proxy']
  const ip = String(req.headers['x-vt-client-ip'] || '').trim()
  delete req.headers['x-vt-proxy']
  delete req.headers['x-vt-client-ip']
  if (secretMatches(given)) {
    req.viaSite = true
    if (net.isIP(ip)) req.headers['x-forwarded-for'] = ip
  } else if (process.env.RENDER) {
    // A request straight to the backend (#1400). On Render it always arrives
    // through Cloudflare, which writes CF-Connecting-IP itself (replacing any
    // the caller sent), while the last X-Forwarded-For entry, which trust
    // proxy reads, is one of Cloudflare's own servers and changes from one
    // request to the next. So the caller is CF-Connecting-IP.
    const cf = String(req.headers['cf-connecting-ip'] || '').trim()
    if (net.isIP(cf)) req.headers['x-forwarded-for'] = cf
  }
  next()
}
