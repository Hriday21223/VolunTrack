import { useEffect, useRef, useState } from 'react'
import { isNativeApp } from '@/lib/platform.js'

// Pull to refresh in the phone apps (#1549, #1822). NativeAppLayout notices
// the pull; a page that loads its own data registers with usePullRefresh()
// so the pull reloads it. The returned number goes up on each pull: put it in
// the dependencies of the effects that fetch, and/or pass a function that
// reloads (it may return a promise; the spinner waits for it). On the
// website it never changes.

const handlers = new Set()

export function usePullRefresh(onRefresh) {
  const [tick, setTick] = useState(0)
  const ref = useRef(onRefresh)
  ref.current = onRefresh
  useEffect(() => {
    if (!isNativeApp) return undefined
    const handler = () => {
      setTick((t) => t + 1)
      return ref.current?.()
    }
    handlers.add(handler)
    return () => { handlers.delete(handler) }
  }, [])
  return tick
}

/** Runs every registered page reload. Resolves when all have finished (or failed). */
export function runPullRefresh() {
  return Promise.allSettled([...handlers].map((h) => Promise.resolve().then(h)))
}
