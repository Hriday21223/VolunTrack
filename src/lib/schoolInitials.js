// A school's initials for the apps (#1651): "Demo High School" → "DHS",
// "St. Mary's Academy of the Arts" → "SMAA". Small words are skipped; a
// one-word name is shown as it is when short, else its first three letters.
const SMALL_WORDS = new Set(['of', 'the', 'and', 'for', 'at', 'in', 'on', 'a', 'an', 'de', 'la', 'el', 'los', 'las', 'del', 'y'])
export function schoolInitials(name) {
  const words = String(name || '').split(/[\s\-–—/]+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean)
  const big = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()))
  if (big.length === 0) return ''
  if (big.length === 1) return big[0].length <= 10 ? big[0] : big[0].slice(0, 3).toUpperCase()
  return big.map((w) => w[0].toUpperCase()).join('').slice(0, 5)
}

// "DHS · VolunTrack"
export const schoolAppName = (name) => {
  const i = schoolInitials(name)
  return i ? `${i} · VolunTrack` : 'VolunTrack'
}
