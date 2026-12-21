// How long a pop-up notice stays on screen (Dec 21, 2026): long enough to
// read. About 300 ms a word on top of a short floor, capped so a long one
// doesn't hang around forever. Errors stay until closed (null).
export const TOAST_MIN_MS = 4000
export const TOAST_MAX_MS = 12000
const PER_WORD_MS = 300

export function wordCount(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length
}

export function readingMs(text, { min = TOAST_MIN_MS, max = TOAST_MAX_MS } = {}) {
  return Math.min(max, Math.max(min, 1500 + wordCount(text) * PER_WORD_MS))
}

export function toastMs(text, variant = 'info', opts) {
  if (variant === 'error') return null
  return readingMs(text, opts)
}

// The same notice several times shows once with a count. Keeps the order of
// first appearance.
export function groupSame(list, keyOf = (n) => `${n.kind || ''}|${n.title || ''}|${n.body || ''}`) {
  const groups = []
  const byKey = new Map()
  for (const item of list || []) {
    const k = keyOf(item)
    const g = byKey.get(k)
    if (g) g.count += 1
    else { const ng = { item, count: 1 }; byKey.set(k, ng); groups.push(ng) }
  }
  return groups
}
