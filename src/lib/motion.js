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

// Where the last tap landed, for things that start from it (bursts, the
// display-setting reveal). Null when it's older than a second.
export function lastTap(now = Date.now()) {
  return lastPointer && now - lastPointer.at <= 1000 ? { x: lastPointer.x, y: lastPointer.y } : null
}

/**
 * A short burst of small dots from (x, y) in page coordinates, for a moment
 * worth celebrating (hours saved, entries approved). Draws plain elements that
 * remove themselves; nothing with reduced motion.
 */
export function burst(x, y, { count = 14, colors = ['#22c55e', '#4ade80', '#facc15', '#38bdf8'] } = {}) {
  if (typeof document === 'undefined' || reducedMotion()) return
  const layer = document.createElement('div')
  layer.className = 'particle-layer'
  layer.setAttribute('aria-hidden', 'true')
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span')
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4
    const dist = 40 + Math.random() * 50
    p.style.left = `${x}px`
    p.style.top = `${y}px`
    p.style.background = colors[i % colors.length]
    p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`)
    p.style.setProperty('--dy', `${Math.sin(angle) * dist}px`)
    layer.appendChild(p)
  }
  document.body.appendChild(layer)
  setTimeout(() => layer.remove(), 900)
}

/** Burst from the middle of an element (or the last tap, when there was one). */
export function burstFrom(el) {
  const tap = lastTap()
  if (tap) return burst(tap.x, tap.y)
  const r = el?.getBoundingClientRect?.()
  if (r) burst(r.left + r.width / 2, r.top + r.height / 2)
}

/**
 * Runs `change` (which switches a display setting) with a circle that grows
 * from the last tap over the page, when the browser can (View Transitions).
 */
export function revealChange(change) {
  const tap = lastTap()
  if (typeof document === 'undefined' || !document.startViewTransition || reducedMotion()) { change(); return }
  const x = tap?.x ?? window.innerWidth / 2
  const y = tap?.y ?? window.innerHeight / 2
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  document.documentElement.style.setProperty('--reveal-x', `${x}px`)
  document.documentElement.style.setProperty('--reveal-y', `${y}px`)
  document.documentElement.style.setProperty('--reveal-r', `${r}px`)
  document.startViewTransition(() => { change() })
}

/** Which way new content should slide in when moving from tab `from` to tab `to` in `order`. */
export function slideDirection(order, from, to) {
  const a = order.indexOf(from)
  const b = order.indexOf(to)
  if (a < 0 || b < 0 || a === b) return ''
  return b > a ? 'slide-from-right' : 'slide-from-left'
}
