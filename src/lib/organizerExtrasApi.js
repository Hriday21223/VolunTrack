// A Task Maker's page extras (#1840): goal bar, outside links and sponsors.
// Server: server/routes/organizerExtras.js at /api/organizer-extras.
const apiUrl = import.meta.env.VITE_API_URL || '/api'

function token() {
  try { return localStorage.getItem('voluntrack:auth_token') } catch { return null }
}

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${apiUrl}/organizer-extras${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Request failed')
  return data
}

export const getMyExtras = () => call('/me')
export const saveFundraising = (f) => call('/me/fundraising', { method: 'PUT', body: f })
export const saveSupportLinks = (links) => call('/me/support-links', { method: 'PUT', body: { links } })
export const addSponsor = (s) => call('/me/sponsors', { method: 'POST', body: s })
export const removeSponsor = (id) => call(`/me/sponsors/${encodeURIComponent(id)}`, { method: 'DELETE' })

export async function sponsorLogoUrl(logoId) {
  const t = token()
  if (!t || !logoId) return null
  const res = await fetch(`${apiUrl}/organizer-extras/sponsor-logo/${encodeURIComponent(logoId)}`, { headers: { Authorization: `Bearer ${t}` } })
  if (!res.ok) return null
  return URL.createObjectURL(await res.blob())
}

export const goalPercent = (f) => (!f || !(f.goal > 0) ? 0 : Math.max(0, Math.min(100, Math.round((Number(f.raised) / f.goal) * 100))))
export const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`
