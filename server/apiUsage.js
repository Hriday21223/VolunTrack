// API key usage (#1857): pure helpers behind Settings → API keys → usage.
// We keep, per key per day (America/Chicago), a request total and a count per
// status code, plus the busiest moment of the per-key rate-limit window; and
// the last few errors as time, method, a path with ids taken out, and status.
// Never paths with ids, query strings, bodies, addresses or anything personal.
// The database side is in server/apiKeys.js (recordKeyUsage, keyUsageFor).

export const USAGE_DAYS = 30 // shown
export const USAGE_KEEP_DAYS = 90 // kept
export const RECENT_ERRORS = 20 // per key
export const NEAR_LIMIT_SHARE = 0.8
export const USAGE_TZ = 'America/Chicago'

/** '2xx' | '3xx' | '4xx' | '5xx' for a status code (anything odd counts as 5xx). */
export function statusClass(code) {
  const n = Number(code)
  if (n >= 200 && n < 300) return '2xx'
  if (n >= 300 && n < 400) return '3xx'
  if (n >= 400 && n < 500) return '4xx'
  return '5xx'
}

// A segment is kept only when it is a plain lowercase word (or words joined by
// hyphens), like "students", "openapi.json" or the version "v1". Everything else (ids, emails,
// numbers, dates, anything with an underscore or a capital) becomes :id.
const WORD = /^(?:v[0-9]{1,2}|[a-z]+(?:-[a-z]+)*(?:\.json)?)$/

/** '/api/v1/students/stu_k3_ab12/hours?from=…' → '/api/v1/students/:id/hours'. */
export function pathPattern(url) {
  const path = String(url || '').split(/[?#]/)[0]
  const parts = path.split('/').filter(Boolean).slice(0, 8)
  const out = parts.map((p) => (p.length <= 24 && WORD.test(p) ? p : ':id'))
  return `/${out.join('/')}`.slice(0, 120)
}

/** Today's date (YYYY-MM-DD) in America/Chicago. */
export function usageDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: USAGE_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** { '200': 5, '404': 1, '429': 2 } → { ok, redirects, clientErrors, serverErrors, rateLimited }. */
export function summarizeCodes(codes) {
  const out = { ok: 0, redirects: 0, clientErrors: 0, serverErrors: 0, rateLimited: 0 }
  for (const [code, raw] of Object.entries(codes || {})) {
    const n = Number(raw) || 0
    const c = statusClass(code)
    if (c === '2xx') out.ok += n
    else if (c === '3xx') out.redirects += n
    else if (c === '4xx') out.clientErrors += n
    else out.serverErrors += n
    if (String(code) === '429') out.rateLimited += n
  }
  return out
}

/**
 * Rows { day: 'YYYY-MM-DD', total, codes } → one entry per day for the last
 * `n` days ending `today`, oldest first, missing days as zero.
 */
export function fillDays(rows, today, n = USAGE_DAYS) {
  const byDay = new Map((rows || []).map((r) => [String(r.day).slice(0, 10), r]))
  const out = []
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(today, -i)
    const r = byDay.get(date)
    const s = summarizeCodes(r?.codes)
    out.push({ date, total: Number(r?.total) || 0, errors: s.clientErrors + s.serverErrors, rateLimited: s.rateLimited })
  }
  return out
}

/**
 * Whether a key is near its rate limit: its busiest window today or
 * yesterday used at least 80% of `limit`, or it was turned away (429).
 */
export function limitStatus({ peak = 0, rateLimited = 0, limit, windowMinutes }) {
  const p = Number(peak) || 0
  return {
    limit,
    windowMinutes,
    peak: p,
    percent: limit ? Math.min(100, Math.round((p / limit) * 100)) : 0,
    rateLimited: Number(rateLimited) || 0,
    nearLimit: Boolean(limit) && (p >= limit * NEAR_LIMIT_SHARE || rateLimited > 0),
  }
}
