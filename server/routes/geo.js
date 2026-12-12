import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey } from '../rateKey.js'

// Place search fallback for LocationPicker (src/lib/geocode.js). The browser
// asks Photon (photon.komoot.io) directly; only when that fails (Photon
// refusing an address, a network blocking it) does it ask here, and we ask
// Photon from our server. Photon's own answer is passed back unchanged, so the
// browser reads it the same way. The typed text isn't logged or stored; a
// short in-memory cache spares Photon repeat questions.

const router = express.Router()
const PHOTON_URL = 'https://photon.komoot.io/api/'
const CACHE_MS = 10 * 60 * 1000
const CACHE_MAX = 500
const cache = new Map()

const searchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150, keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many searches. Try again in a few minutes.' },
})

// → URLSearchParams for Photon, or null when the request isn't a sensible search.
export function photonParams(query) {
  const q = String(query?.q || '').trim()
  if (q.length < 2 || q.length > 200) return null
  const params = new URLSearchParams({ q, limit: '8', lang: 'en' })
  const lat = Number(query?.lat)
  const lng = Number(query?.lon ?? query?.lng)
  if (query?.lat != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    // Rounded: enough to rank nearby places first, not a precise position.
    params.set('lat', lat.toFixed(2)); params.set('lon', lng.toFixed(2))
  }
  return params
}

router.get('/search', searchLimiter, async (req, res) => {
  const params = photonParams(req.query)
  if (!params) return res.status(400).json({ error: 'Type at least 2 letters.' })
  const key = params.toString()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return res.json(hit.data)
  try {
    const r = await fetch(`${PHOTON_URL}?${key}`, {
      headers: { 'User-Agent': 'VolunTrack/1.0 (+https://volunteer-track-two.vercel.app)' },
      signal: AbortSignal.timeout(6000),
    })
    if (!r.ok) return res.status(502).json({ error: 'Place search is unavailable right now.' })
    const data = await r.json()
    const clean = { type: 'FeatureCollection', features: Array.isArray(data?.features) ? data.features.slice(0, 8) : [] }
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
    cache.set(key, { at: Date.now(), data: clean })
    res.set('Cache-Control', 'private, max-age=600')
    return res.json(clean)
  } catch {
    return res.status(502).json({ error: 'Place search is unavailable right now.' })
  }
})

export default router
