import { useEffect, useRef, useState } from 'react'
import { countFrame, reducedMotion } from '@/lib/motion.js'

/**
 * A number that counts up to `value` when it first shows and whenever it
 * changes (#1390). `format` turns the number into text (e.g. fmtHours).
 * Screen readers get only the final value.
 */
export default function CountUp({ value, format = (n) => String(n), duration = 700, className }) {
  const target = Number(value) || 0
  const [shown, setShown] = useState(() => (reducedMotion() ? target : 0))
  // Interruptible (#1396): a new value mid-count carries on from the number
  // on screen instead of jumping.
  const shownRef = useRef(shown)
  useEffect(() => {
    const set = (n) => { shownRef.current = n; setShown(n) }
    if (reducedMotion() || shownRef.current === target) { set(target); return undefined }
    const start = performance.now()
    const begin = shownRef.current
    let raf = requestAnimationFrame(function step(now) {
      const t = (now - start) / duration
      set(countFrame(begin, target, t))
      if (t < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return (
    <span className={className}>
      <span className="sr-only">{format(target)}</span>
      <span aria-hidden="true" className="tabular-nums">{format(shown)}</span>
    </span>
  )
}
