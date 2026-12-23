// Distances on the Opportunities page: miles in the US (and Liberia and
// Myanmar, the other two places that still use them), kilometres elsewhere.
// The server always works in kilometres; this only changes what people read.
const KM_PER_MILE = 1.609344

export function usesMiles(locale = (typeof navigator !== 'undefined' && navigator.language) || '') {
  return /-(US|LR|MM)$/i.test(String(locale))
}

// The radius choices, as { km, label } (km is what the server is sent).
export function radiusOptions(miles = usesMiles()) {
  return miles
    ? [3, 5, 10, 25, 50, 100].map((mi) => ({ km: Math.round(mi * KM_PER_MILE), label: `${mi} mi` }))
    : [5, 10, 25, 50, 100].map((km) => ({ km, label: `${km} km` }))
}

// "0.4 mi", "12.0 km", "300 m".
export function formatDistance(km, miles = usesMiles()) {
  if (km === null || km === undefined || km === '') return null
  const n = Number(km)
  if (!Number.isFinite(n)) return null
  if (miles) {
    const mi = n / KM_PER_MILE
    return mi < 0.1 ? `${Math.round(mi * 5280)} ft` : `${mi.toFixed(1)} mi`
  }
  return n < 1 ? `${Math.round(n * 1000)} m` : `${n.toFixed(1)} km`
}

// The label for a radius sent in km, in the reader's unit.
export function radiusLabel(km, miles = usesMiles()) {
  const hit = radiusOptions(miles).find((o) => o.km === km)
  if (hit) return hit.label
  return miles ? `${Math.round(km / KM_PER_MILE)} mi` : `${km} km`
}
