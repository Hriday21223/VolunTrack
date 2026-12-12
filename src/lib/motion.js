// Small helpers for the app's microinteractions (#1390): springy presses,
// a tab highlight that slides, numbers that count up and dialogs that grow
// from what was tapped. No library. Nothing moves for people who ask their
// device for reduced motion.

export const reducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const easeOutCubic = (t) => 1 - (1 - t) ** 3

/** The value shown at time t (0–1) of a count from `from` to `to`: whole numbers until the end, then the exact value. */
export function countFrame(from, to, t) {
  if (t >= 1) return to
  const v = from + (to - from) * easeOutCubic(Math.max(0, t))
  return Math.round(v)
}

// Where the last tap or click landed, so a dialog that opens because of it
// can grow from that spot. Kept for a second; older taps don't count.
let lastPointer = null
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY, at: Date.now() } }, { capture: true, passive: true })
}

/** The transform-origin (px, relative to `rect`) for a dialog opened by the last tap, or null. */
export function growOrigin(rect, pointer = lastPointer, now = Date.now()) {
  if (!pointer || now - pointer.at > 1000 || !rect || !rect.width || !rect.height) return null
  const x = Math.min(rect.width, Math.max(0, pointer.x - rect.left))
  const y = Math.min(rect.height, Math.max(0, pointer.y - rect.top))
  return `${Math.round(x)}px ${Math.round(y)}px`
}
