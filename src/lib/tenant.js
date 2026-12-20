// Resolves which school/organization the current hostname belongs to, so the
// app can brand itself and offer that tenant's SSO buttons before anyone has
// signed in. An unknown host resolves to null and the app behaves exactly as
// it always has — that is the common case (the canonical domain), so this must
// stay cheap and must never block rendering.

const apiUrl = import.meta.env?.VITE_API_URL || '/api'

const CACHE_KEY = 'voluntrack:tenant'
// Short: branding and SSO buttons change rarely, but a stale cache showing a
// removed SSO button is worse than one extra request per session.
const CACHE_TTL_MS = 10 * 60 * 1000

let inflight = null

function readCache(host) {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return undefined
    const entry = JSON.parse(raw)
    if (entry.host !== host) return undefined
    if (Date.now() - entry.at > CACHE_TTL_MS) return undefined
    return entry.tenant
  } catch {
    // Private mode / disabled storage — just skip the cache.
    return undefined
  }
}

function writeCache(host, tenant) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ host, tenant, at: Date.now() }))
  } catch { /* storage unavailable — caching is optional */ }
}

/**
 * @returns {Promise<null | {
 *   kind: 'vanity'|'custom', scope: 'school'|'organization',
 *   schoolId: string|null, organizationId: string|null, name: string,
 *   branding: { logoUrl: string|null, color: string|null },
 *   sso: Array<{ connectionId: string, displayName: string }>,
 * }>}
 */
// A school's own page on the shared site (#930): /s/<school code>, or the
// school of whoever last signed in here, is remembered on this device (#934)
// so every sign-in page shows that school, until "Not from <school>?".
const CODE_KEY = 'voluntrack:tenant-code'
export function setTenantCode(code) {
  try { localStorage.setItem(CODE_KEY, String(code || '').toLowerCase()) } catch { /* optional */ }
  clearTenantCache()
}
function tenantCode() {
  try { return localStorage.getItem(CODE_KEY) || '' } catch { return '' }
}
// The remembered school code, to fill in the school step after sign-up.
export const rememberedTenantCode = tenantCode

// Looks a typed school code up (the app's "Have a school code?", #1635).
// Resolves to the school (as resolveTenant does) or null when no school has
// that code; throws when the server can't be reached.
export async function lookUpSchoolCode(typed) {
  const code = String(typed || '').trim().toLowerCase().replace(/\s+/g, '')
  if (!/^[a-z]+-?\d{3,5}$/.test(code)) return null
  const res = await fetch(`${apiUrl}/tenant/by-code/${encodeURIComponent(code)}`)
  if (!res.ok) throw new Error('lookup failed')
  const data = await res.json()
  if (!data?.tenant) return null
  setTenantCode(code)
  return data.tenant
}

export function resolveTenant() {
  if (typeof window === 'undefined') return Promise.resolve(null)
  const code = tenantCode()
  const host = code ? `${window.location.host}#${code}` : window.location.host

  const cached = readCache(host)
  if (cached !== undefined) return Promise.resolve(cached)

  // Several components may ask at once on first paint; only one request goes out.
  if (inflight) return inflight

  inflight = fetch(`${apiUrl}/tenant/by-host?host=${encodeURIComponent(window.location.host)}`)
    .then((res) => (res.ok ? res.json() : { tenant: null }))
    // No school on this hostname: a school page's code, if one was opened.
    .then((data) => (data?.tenant || !code ? data : fetch(`${apiUrl}/tenant/by-code/${encodeURIComponent(code)}`)
      .then((r) => (r.ok ? r.json() : { tenant: undefined }))
      // The school is gone or its code changed: stop asking.
      .then((d) => { if (d && d.tenant === null) { try { localStorage.removeItem(CODE_KEY) } catch { /* */ } } return d })))
    .then((data) => {
      const tenant = data?.tenant ?? null
      writeCache(host, tenant)
      return tenant
    })
    // Backend unreachable (client-only demo mode, offline) — untenanted.
    .catch(() => null)
    .finally(() => { inflight = null })

  return inflight
}

export function clearTenantCache() {
  try { sessionStorage.removeItem(CACHE_KEY) } catch { /* nothing to clear */ }
}

// Forget the remembered school: "Not from <school>?" on the sign-in page, or
// a code that no longer finds a school.
export function forgetTenantCode() {
  try { localStorage.removeItem(CODE_KEY) } catch { /* optional */ }
  forgetAppCode()
  clearTenantCache()
}

// A one-time app code the school made for one student (#1645): XXXX-XXXX, no
// 0/O/1/I/L (server/studentAppCodes.js). Typed in the same box as a school
// code; it shows that school and is spent at the school step after sign-up.
const APP_CODE_KEY = 'voluntrack:student-app-code'
const APP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function appCodeFrom(typed) {
  const s = String(typed || '').toUpperCase().replace(/[\s-]/g, '')
  return s.length === 8 && [...s].every((ch) => APP_CODE_ALPHABET.includes(ch)) ? s : null
}
export function rememberedAppCode() {
  try { return localStorage.getItem(APP_CODE_KEY) || '' } catch { return '' }
}
export function forgetAppCode() {
  try { localStorage.removeItem(APP_CODE_KEY) } catch { /* optional */ }
}

// Looks a typed school code or app code up. Resolves to the school (as
// resolveTenant does) or null; throws when the server can't be reached.
export async function lookUpAnyCode(typed) {
  const school = await lookUpSchoolCode(typed)
  if (school) { forgetAppCode(); return school }
  const code = appCodeFrom(typed)
  if (!code) return null
  const res = await fetch(`${apiUrl}/school/app-codes/look/${encodeURIComponent(code)}`)
  if (!res.ok) throw new Error('lookup failed')
  const { schoolCode } = await res.json()
  if (!schoolCode) return null
  const tenant = await lookUpSchoolCode(schoolCode)
  if (tenant) {
    try { localStorage.setItem(APP_CODE_KEY, code) } catch { /* optional */ }
  }
  return tenant
}
