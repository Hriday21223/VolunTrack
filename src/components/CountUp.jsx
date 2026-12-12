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
  const from = useRef(reducedMotion() ? target : 0)
  useEffect(() => {
    if (reducedMotion() || from.current === target) { from.current = target; setShown(target); return undefined }
    const start = performance.now()
    const begin = from.current
    let raf = requestAnimationFrame(function step(now) {
      const t = (now - start) / duration
      setShown(countFrame(begin, target, t))
      if (t < 1) raf = requestAnimationFrame(step)
      else from.current = target
    })
    return () => { cancelAnimationFrame(raf); from.current = target }
  }, [target, duration])
  return (
    <span className={className}>
      <span className="sr-only">{format(target)}</span>
      <span aria-hidden="true" className="tabular-nums">{format(shown)}</span>
    </span>
  )
}
