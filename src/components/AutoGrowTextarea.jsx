import { useLayoutEffect, useRef } from 'react'

// A textarea that grows to fit its text (up to maxVh of the screen, then it
// scrolls), and can still be dragged taller or shorter. Used for long drafts.
export default function AutoGrowTextarea({ value, minPx = 160, maxVh = 70, className = '', style, ...rest }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const max = Math.round(window.innerHeight * (maxVh / 100))
    el.style.height = `${Math.min(Math.max(el.scrollHeight + 2, minPx), max)}px`
  }, [value, minPx, maxVh])
  return <textarea ref={ref} value={value} className={`${className} resize-y`} style={{ minHeight: minPx, ...style }} {...rest} />
}
