import { useLayoutEffect, useRef } from 'react'
import { growOrigin, reducedMotion } from '@/lib/motion.js'

/**
 * Put the returned ref on a dialog's panel and it grows out of the spot that
 * was just tapped to open it (#1390), with a spring. Opened some other way
 * (a keyboard, a timer), it grows from its middle.
 */
export default function useGrowIn() {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    el.style.transformOrigin = growOrigin(el.getBoundingClientRect()) || 'center'
    el.classList.add('grow-in')
    const done = () => el.classList.remove('grow-in')
    el.addEventListener('animationend', done, { once: true })
  }, [])
  return ref
}
