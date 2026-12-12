import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { reducedMotion, slideDirection } from '@/lib/motion.js'

const finePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/**
 * Animated sorting (#1396): when the items inside `ref` move (a sort, or one
 * removed), each slides from where it was to where it is (FLIP). Items need a
 * stable `data-flip` key. `deps` changes whenever the list does.
 */
export function useFlip(deps) {
  const ref = useRef(null)
  const last = useRef(new Map())
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const now = new Map()
    for (const child of el.querySelectorAll(':scope > [data-flip]')) now.set(child.dataset.flip, child)
    if (!reducedMotion()) {
      for (const [key, child] of now) {
        const before = last.current.get(key)
        if (!before) continue
        const after = child.getBoundingClientRect()
        const dx = before.left - after.left
        const dy = before.top - after.top
        if (!dx && !dy) continue
        child.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
    }
    last.current = new Map([...now].map(([k, c]) => [k, c.getBoundingClientRect()]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps is the caller's list signature
  }, deps)
  return ref
}

/**
 * Slide direction (#1396): put the returned ref on the element holding a
 * tab's content; when `current` changes, it slides in from the side the new
 * tab is on (`order` lists the tabs left to right). Nothing remounts.
 */
export function useSlideDirection(order, current) {
  const ref = useRef(null)
  const prev = useRef(current)
  useLayoutEffect(() => {
    const from = prev.current
    prev.current = current
    const el = ref.current
    if (!el || from === current || reducedMotion() || typeof el.animate !== 'function') return
    const dir = slideDirection(order, from, current)
    if (!dir) return
    const dx = dir === 'slide-from-right' ? 24 : -24
    el.animate([{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- order is a constant list
  }, [current])
  return ref
}

/**
 * Magnetic button (#1396): leans a few pixels toward the mouse while it's
 * near, and springs back. Computers with a mouse only.
 */
export function useMagnetic(strength = 0.25, max = 8) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion() || !finePointer()) return undefined
    const move = (e) => {
      const r = el.getBoundingClientRect()
      const dx = Math.max(-max, Math.min(max, (e.clientX - (r.left + r.width / 2)) * strength))
      const dy = Math.max(-max, Math.min(max, (e.clientY - (r.top + r.height / 2)) * strength))
      el.style.transform = `translate(${dx}px, ${dy}px)`
    }
    const leave = () => { el.style.transform = '' }
    el.classList.add('magnetic')
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [strength, max])
  return ref
}

/**
 * Mouse spotlight (#1396): a soft glow that follows the mouse across the
 * cards inside `ref` (each card with the `spotlight-card` class).
 */
export function useSpotlight() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion() || !finePointer()) return undefined
    const move = (e) => {
      for (const card of el.querySelectorAll('.spotlight-card')) {
        const r = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${e.clientX - r.left}px`)
        card.style.setProperty('--my', `${e.clientY - r.top}px`)
      }
    }
    el.addEventListener('pointermove', move)
    return () => el.removeEventListener('pointermove', move)
  }, [])
  return ref
}

/**
 * Swipe actions (#1396): on a touch screen, drag an item sideways past
 * `threshold` px to run onRight / onLeft. Returns the handlers to spread on
 * the item and its current offset (for the reveal behind it).
 */
export function useSwipe({ onLeft, onRight, threshold = 90, disabled = false }) {
  const start = useRef(null)
  const [dx, setDx] = useState(0)
  const reset = () => { start.current = null; setDx(0) }
  if (disabled) return { handlers: {}, dx: 0 }
  return {
    dx,
    handlers: {
      onPointerDown: (e) => { if (e.pointerType === 'touch') start.current = { x: e.clientX, y: e.clientY, locked: null } },
      onPointerMove: (e) => {
        const s = start.current
        if (!s) return
        const mx = e.clientX - s.x
        const my = e.clientY - s.y
        if (s.locked === null && (Math.abs(mx) > 8 || Math.abs(my) > 8)) s.locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'
        if (s.locked === 'x') setDx(Math.max(onLeft ? -160 : 0, Math.min(onRight ? 160 : 0, mx)))
        if (s.locked === 'y') reset()
      },
      onPointerUp: () => {
        if (dx >= threshold) onRight?.()
        else if (dx <= -threshold) onLeft?.()
        reset()
      },
      onPointerCancel: reset,
    },
  }
}
