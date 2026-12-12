// Shared by the browser collector (src/lib/siteInsights.js) and the server
// (server/routes/siteInsights.js, #1406): our own counts of rage clicks, dead
// clicks, scroll depth, click heat maps and visitors from AI assistants.
// Counts only: nothing here names a person, and paths never keep a query
// string, a hash or anything that looks like an id.

// Public pages that get scroll depth and click heat maps (visitors who aren't
// signed in). '/guides/' covers every guide.
export const HEATMAP_PATHS = [
  '/', '/about', '/for-schools', '/contact', '/help', '/guides', '/guides/:slug',
  '/volunteer-opportunities', '/events', '/status', '/privacy', '/terms',
  '/refunds', '/developers', '/register', '/login', '/school/register',
  '/organization/register',
]

export const KINDS = ['rage', 'dead', 'scroll', 'click', 'ai']
// '0' is sent for every view, so the others read as a share of views.
export const SCROLL_BUCKETS = ['0', '25', '50', '75', '100']
export const DEVICES = ['desktop', 'mobile']
// The heat map grid: columns across the screen, rows of 100 px down the page.
export const GRID_COLS = 20
export const GRID_ROWS = 80
export const ROW_PX = 100
export const MAX_EVENTS = 40
export const LABEL_MAX = 60

// AI assistants a visitor can arrive from, by referrer host or utm_source.
export const AI_SOURCES = [
  { name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'], utm: ['chatgpt', 'openai'] },
  { name: 'Gemini', hosts: ['gemini.google.com', 'bard.google.com'], utm: ['gemini', 'bard'] },
  { name: 'Perplexity', hosts: ['perplexity.ai'], utm: ['perplexity'] },
  { name: 'Copilot', hosts: ['copilot.microsoft.com', 'copilot.cloud.microsoft'], utm: ['copilot'] },
  { name: 'Claude', hosts: ['claude.ai'], utm: ['claude'] },
]

/** 'ChatGPT' etc. for a referrer URL or a utm_source value, else null. */
export function aiSourceFrom(referrer = '', utmSource = '') {
  let host = ''
  try { host = referrer ? new URL(referrer).hostname.toLowerCase() : '' } catch { host = '' }
  const utm = String(utmSource || '').toLowerCase()
  for (const s of AI_SOURCES) {
    if (s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return s.name
    if (utm && s.utm.some((u) => utm.includes(u))) return s.name
  }
  return null
}

/**
 * The page with anything that could name a record taken out: no query string
 * or hash, and a segment holding a digit (ids, codes, tokens) becomes ':id'.
 * Guides keep one shape so they share a heat map.
 */
export function normalizePath(path) {
  const clean = String(path || '/').split(/[?#]/)[0].slice(0, 200) || '/'
  if (/^\/guides\/[^/]+\/?$/.test(clean)) return '/guides/:slug'
  const parts = clean.split('/').map((seg) => (/\d/.test(seg) || seg.length > 40 ? ':id' : seg))
  const out = parts.join('/').replace(/\/+$/, '')
  return out || '/'
}

export const isHeatmapPath = (path) => HEATMAP_PATHS.includes(normalizePath(path))

/**
 * Checks one event from the browser and returns the row it counts toward
 * ({ kind, path, target, bucket }), or null when it's malformed.
 */
export function readEvent(e) {
  if (!e || typeof e !== 'object' || !KINDS.includes(e.kind)) return null
  const path = normalizePath(e.path)
  if (e.kind === 'rage' || e.kind === 'dead') {
    const target = cleanLabel(e.target) || 'unlabelled'
    return { kind: e.kind, path, target, bucket: '' }
  }
  if (e.kind === 'ai') {
    const source = AI_SOURCES.find((s) => s.name === e.target)
    return source ? { kind: 'ai', path, target: source.name, bucket: '' } : null
  }
  if (!isHeatmapPath(path)) return null
  const device = DEVICES.includes(e.device) ? e.device : null
  if (!device) return null
  if (e.kind === 'scroll') {
    const bucket = String(e.depth)
    return SCROLL_BUCKETS.includes(bucket) ? { kind: 'scroll', path, target: device, bucket } : null
  }
  // click: a cell of the grid
  const col = Number(e.col)
  const row = Number(e.row)
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null
  return { kind: 'click', path, target: device, bucket: `${col},${row}` }
}

export const BROWSERS = ['Chrome', 'Safari', 'Edge', 'Firefox', 'Samsung Internet', 'Opera', 'Other']

/** A browser family from the user agent (order matters: Edge and Opera say Chrome too). */
export function browserFamily(ua = '') {
  const s = String(ua)
  if (/Edg(e|A|iOS)?\//.test(s)) return 'Edge'
  if (/OPR\/|Opera/.test(s)) return 'Opera'
  if (/SamsungBrowser\//.test(s)) return 'Samsung Internet'
  if (/Firefox\/|FxiOS\//.test(s)) return 'Firefox'
  if (/Chrome\/|CriOS\//.test(s)) return 'Chrome'
  if (/Safari\//.test(s) && /Version\//.test(s)) return 'Safari'
  return 'Other'
}

/**
 * Groups events into rows with counts, so a batch is one upsert per row.
 * `context` adds the visitor's country and browser family to every row.
 */
export function tallyEvents(events, context = {}) {
  const country = /^[A-Z]{2}$/.test(context.country || '') ? context.country : ''
  const browser = BROWSERS.includes(context.browser) ? context.browser : 'Other'
  const rows = new Map()
  for (const raw of (Array.isArray(events) ? events : []).slice(0, MAX_EVENTS)) {
    const ev = readEvent(raw)
    if (!ev) continue
    const key = `${ev.kind}\u0000${ev.path}\u0000${ev.target}\u0000${ev.bucket}`
    const row = rows.get(key)
    if (row) row.count += 1
    else rows.set(key, { ...ev, country, browser, count: 1 })
  }
  return [...rows.values()]
}

export function trackingRefused(nav = typeof navigator !== 'undefined' ? navigator : {}, win = typeof window !== 'undefined' ? window : {}) {
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || win.doNotTrack === '1' || nav.msDoNotTrack === '1'
}

/** A safe name for the button: digits and anything email-like are blanked. */
export function cleanLabel(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (!t || t.includes('@')) return ''
  return t.replace(/\d+/g, '#').slice(0, LABEL_MAX)
}
