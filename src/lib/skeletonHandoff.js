// Skeleton handoff: when loading shapes (Skeleton.jsx, data-skeleton) leave
// the page, whatever takes their place fades in from a soft blur instead of
// popping in. Installed once in main.jsx; works for every Skeleton without
// changing where it's used. Nothing happens with reduced motion (CSS).
const RECENT_MS = 120

export function installSkeletonHandoff() {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return
  const lastRemoved = new WeakMap() // parent element -> time a skeleton left it
  const isSkeleton = (n) => n.nodeType === 1 && (n.matches?.('[data-skeleton]') || n.querySelector?.('[data-skeleton]'))
  new MutationObserver((records) => {
    const now = performance.now()
    for (const r of records) {
      for (const n of r.removedNodes) if (isSkeleton(n)) lastRemoved.set(r.target, now)
    }
    for (const r of records) {
      const at = lastRemoved.get(r.target)
      if (at == null || now - at > RECENT_MS) continue
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1 || isSkeleton(n)) continue
        n.classList.add('skeleton-handoff')
        n.addEventListener('animationend', () => n.classList.remove('skeleton-handoff'), { once: true })
      }
    }
  }).observe(document.body, { childList: true, subtree: true })
}
