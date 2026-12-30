// Calls for the optional extras (#1838, server/routes/engagement.js). Each one
// is behind a feature switch; callers render nothing while it's off.
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const token = () => { try { return localStorage.getItem('voluntrack:auth_token') || '' } catch { return '' } }

export async function extrasApi(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${apiUrl}/engagement${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Something went wrong. Please try again.'))
  return data
}

// An image behind sign-in, as an object URL for <img> (freed by the caller).
export async function galleryImageUrl(id) {
  const res = await fetch(`${apiUrl}/engagement/gallery/${encodeURIComponent(id)}/image`, { headers: { Authorization: `Bearer ${token()}` } })
  if (!res.ok) throw new Error('photo')
  return URL.createObjectURL(await res.blob())
}

// The carbon estimate (#1838): a rough rule of thumb, shown with its formula.
// Environmental volunteering (planting, cleanups, recycling drives) is
// counted at KG_PER_HOUR kilograms of CO2 avoided or absorbed per hour.
export const KG_PER_HOUR = 2
export function carbonKg(hours) {
  const h = Math.max(0, Number(hours) || 0)
  return Math.round(h * KG_PER_HOUR * 10) / 10
}
