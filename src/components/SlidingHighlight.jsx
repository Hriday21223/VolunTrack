import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/utils/cn.js'

/**
 * A highlight that slides to the active item instead of jumping (#1390).
 * Put it first inside a `relative` container whose active item has the
 * `is-active` class (or aria-current, or whatever `selector` names); give the items `relative z-[1]` and no
 * background of their own when active. `watch` is anything that changes when
 * the active item does (the path, the tab). Children are drawn inside the
 * highlight, e.g. a small bar.
 */
const ACTIVE = '.is-active, [aria-current="page"], [aria-current="true"]'

export default function SlidingHighlight({ watch, className, children, selector = ACTIVE }) {
  const ref = useRef(null)
  const [box, setBox] = useState(null)
  const moved = useRef(false)
  useLayoutEffect(() => {
    const parent = ref.current?.parentElement
    if (!parent) return undefined
    const measure = () => {
      const active = parent.querySelector(selector)
      if (!active) { setBox(null); return }
      const p = parent.getBoundingClientRect()
      const r = active.getBoundingClientRect()
      setBox({ left: r.left - p.left + parent.scrollLeft, top: r.top - p.top + parent.scrollTop, width: r.width, height: r.height })
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(parent)
    return () => ro?.disconnect()
  }, [watch, selector])
  // No slide on the first placement, only when it moves.
  const animate = moved.current
  if (box) moved.current = true
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn('slide-highlight pointer-events-none absolute z-0', animate && 'is-moving', !box && 'opacity-0', className)}
      style={box ? { transform: `translate(${box.left}px, ${box.top}px)`, width: box.width, height: box.height, left: 0, top: 0, margin: 0 } : { left: 0, top: 0, margin: 0 }}
    >
      {children}
    </span>
  )
}
