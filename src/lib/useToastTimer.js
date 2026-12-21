import { useCallback, useEffect, useRef } from 'react'

// A close-after timer that stops while the pointer or keyboard focus is on
// the notice and carries on with the time that was left. `ms` null = stays.
export function useToastTimer(active, ms, onDone) {
  const left = useRef(ms)
  const started = useRef(0)
  const timer = useRef(null)
  const done = useRef(onDone)
  done.current = onDone

  const stop = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null } }
  const run = useCallback(() => {
    stop()
    if (left.current == null) return
    started.current = Date.now()
    timer.current = setTimeout(() => done.current?.(), Math.max(0, left.current))
  }, [])

  useEffect(() => {
    left.current = ms
    if (active) run()
    return stop
  }, [active, ms, run])

  const pause = useCallback(() => {
    if (!timer.current) return
    stop()
    left.current = Math.max(800, left.current - (Date.now() - started.current))
  }, [])
  const resume = useCallback(() => { if (!timer.current) run() }, [run])

  return { pause, resume }
}
