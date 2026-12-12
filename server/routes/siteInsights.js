import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { tallyEvents, normalizePath, browserFamily, DEVICES, HEATMAP_PATHS, GRID_COLS, GRID_ROWS, BROWSERS } from '../../src/lib/siteInsightsShared.js'

// Our own site insights (#1406), in place of a third-party tool like
// Microsoft Clarity: rage clicks, dead clicks, scroll depth, click heat maps
// and visitors from AI assistants, sent by src/lib/siteInsights.js on the
// website. Stored as daily counts in site_insights; no account, address,
// device id or typed text is kept, so nothing can be traced to a person.
// Kept KEEP_DAYS days. Shown in Admin → Site health (Incidents area). Each
// row also carries the visitor's country (req.clientCountry, from
// server/siteProxy.js) and browser family, for the card's filters; never the
// address or the full user agent.

const router = express.Router()
const KEEP_DAYS = 90

const beaconLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests.' },
})
const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX, keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

let sincePrune = 0

// POST /api/insights { events: [...] } — sent with navigator.sendBeacon, so
// the answer is never read; it's 204 either way unless the body is unusable.
router.post('/', beaconLimiter, requireDb, async (req, res) => {
  const rows = tallyEvents(req.body?.events, { country: req.clientCountry, browser: browserFamily(req.get('user-agent')) })
  if (!rows.length) return res.status(204).end()
  try {
    // One statement for the batch: unnest the columns and add to today's rows.
    await query(
      `INSERT INTO site_insights (day, kind, path, target, bucket, country, browser, count)
       SELECT (now() AT TIME ZONE 'America/Chicago')::date, k, p, t, b, co, br, c
         FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[]) AS x(k, p, t, b, co, br, c)
       ON CONFLICT (day, kind, path, target, bucket, country, browser)
       DO UPDATE SET count = site_insights.count + EXCLUDED.count`,
      ['kind', 'path', 'target', 'bucket', 'country', 'browser', 'count'].map((col) => rows.map((r) => r[col])),
    )
    sincePrune += 1
    if (sincePrune >= 200) {
      sincePrune = 0
      query(`DELETE FROM site_insights WHERE day < CURRENT_DATE - $1::int`, [KEEP_DAYS]).catch(() => {})
    }
    return res.status(204).end()
  } catch (error) {
    console.error('site insights failed:', error.message)
    return res.status(500).json({ error: 'Could not record that.' })
  }
})

const daysFrom = (v) => ([7, 30, 90].includes(Number(v)) ? Number(v) : 30)
const sinceSql = (days) => `(now() AT TIME ZONE 'America/Chicago')::date - ${days - 1}`

// ?country=US&browser=Chrome → extra WHERE text and its parameters, numbered
// after the `offset` parameters the query already has. 'unknown' = no country.
export function filterSql(q, offset = 0) {
  const parts = []
  const params = []
  const country = typeof q.country === 'string' && /^([A-Z]{2}|unknown)$/.test(q.country) ? q.country : null
  if (country) { params.push(country === 'unknown' ? '' : country); parts.push(`country = $${offset + params.length}`) }
  if (BROWSERS.includes(q.browser)) { params.push(q.browser); parts.push(`browser = $${offset + params.length}`) }
  return { sql: parts.map((x) => ` AND ${x}`).join(''), params }
}

// GET /api/insights/admin?days=7|30|90 — the summary for the card.
router.get('/admin', adminLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const days = daysFrom(req.query.days)
  const since = sinceSql(days)
  const filtered = filterSql(req.query).params.length > 0
  // FILTER marks where the country/browser filter goes in each query.
  const run = (sql, extra = []) => {
    const f = filterSql(req.query, extra.length)
    return query(sql.replace('FILTER', f.sql), [...extra, ...f.params])
  }
  try {
    const top = (kind) => run(
      `SELECT path, target, SUM(count)::int AS count FROM site_insights
        WHERE kind = $1 AND day >= ${since} FILTER
        GROUP BY path, target ORDER BY count DESC LIMIT 25`,
      [kind],
    )
    const [rage, dead, aiSources, aiPages, aiDays, scroll, countries, browsers] = await Promise.all([
      top('rage'),
      top('dead'),
      run(`SELECT target AS source, SUM(count)::int AS count FROM site_insights
            WHERE kind = 'ai' AND day >= ${since} FILTER GROUP BY target ORDER BY count DESC`),
      run(`SELECT path, SUM(count)::int AS count FROM site_insights
            WHERE kind = 'ai' AND day >= ${since} FILTER GROUP BY path ORDER BY count DESC LIMIT 10`),
      run(`SELECT to_char(day, 'YYYY-MM-DD') AS day, SUM(count)::int AS count FROM site_insights
            WHERE kind = 'ai' AND day >= ${since} FILTER GROUP BY day ORDER BY day`),
      run(`SELECT path, target AS device, bucket, SUM(count)::int AS count FROM site_insights
            WHERE kind = 'scroll' AND day >= ${since} FILTER GROUP BY path, target, bucket`),
      // The filter choices: every country and browser seen in the range,
      // most events first, whatever is picked now.
      query(`SELECT country AS value, SUM(count)::int AS count FROM site_insights
              WHERE day >= ${since} GROUP BY country ORDER BY count DESC`),
      query(`SELECT browser AS value, SUM(count)::int AS count FROM site_insights
              WHERE day >= ${since} GROUP BY browser ORDER BY count DESC`),
    ])
    // Scroll depth per page and device: views, then the share that reached each depth.
    const pages = new Map()
    for (const r of scroll.rows) {
      const key = `${r.path}|${r.device}`
      const page = pages.get(key) || { path: r.path, device: r.device, views: 0, reached: { 25: 0, 50: 0, 75: 0, 100: 0 } }
      if (r.bucket === '0') page.views += r.count
      else page.reached[r.bucket] += r.count
      pages.set(key, page)
    }
    return res.json({
      days,
      filtered,
      rage: rage.rows,
      dead: dead.rows,
      ai: { sources: aiSources.rows, pages: aiPages.rows, byDay: aiDays.rows },
      scroll: [...pages.values()].filter((p) => p.views > 0).sort((a, b) => b.views - a.views),
      heatmapPages: HEATMAP_PATHS,
      options: {
        countries: countries.rows.map((r) => ({ code: r.value || 'unknown', count: r.count })),
        browsers: browsers.rows.map((r) => ({ name: r.value, count: r.count })),
      },
    })
  } catch (error) {
    console.error('site insights read failed:', error.message)
    return res.status(500).json({ error: 'Could not load site insights.' })
  }
})

// GET /api/insights/admin/heatmap?path=&device=&days= — click counts per grid cell.
router.get('/admin/heatmap', adminLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const days = daysFrom(req.query.days)
  const path = normalizePath(req.query.path)
  const device = DEVICES.includes(req.query.device) ? req.query.device : 'desktop'
  try {
    const f = filterSql(req.query, 2)
    const { rows } = await query(
      `SELECT bucket, SUM(count)::int AS count FROM site_insights
        WHERE kind = 'click' AND path = $1 AND target = $2
          AND day >= ${sinceSql(days)}${f.sql}
        GROUP BY bucket`,
      [path, device, ...f.params],
    )
    const cells = rows.map((r) => {
      const [col, row] = r.bucket.split(',').map(Number)
      return { col, row, count: r.count }
    })
    return res.json({ path, device, days, cols: GRID_COLS, rows: GRID_ROWS, cells })
  } catch (error) {
    console.error('site insights heatmap failed:', error.message)
    return res.status(500).json({ error: 'Could not load the heat map.' })
  }
})

export default router
