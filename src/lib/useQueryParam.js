import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

// One value kept in the address (#1298), so a reload or a shared link opens
// the same item or filter: `const [task, setTask] = useQueryParam('task')`.
// Setting '', null or the fallback removes it. Changes replace the history entry, so Back
// still leaves the page instead of stepping through every filter change.
export function useQueryParam(name, fallback = '') {
  const [params, setParams] = useSearchParams()
  const value = params.get(name) ?? fallback
  const setValue = useCallback((next) => {
    setParams((old) => {
      const p = new URLSearchParams(old)
      if (next === null || next === undefined || next === '' || next === false || next === fallback) p.delete(name)
      else p.set(name, String(next))
      return p
    }, { replace: true })
  }, [name, fallback, setParams])
  return [value, setValue]
}

// Scroll the element with this id into view once it exists (an item opened
// from a link), trying for a few seconds while the page loads its data.
export function scrollToWhenReady(id, { tries = 25, delay = 200 } = {}) {
  if (!id || typeof document === 'undefined') return () => {}
  let n = 0
  let timer = null
  const look = () => {
    const el = document.getElementById(id)
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    if (++n < tries) timer = setTimeout(look, delay)
  }
  timer = setTimeout(look, 50)
  return () => clearTimeout(timer)
}

// Set several values in one step (separate setters would overwrite each
// other): `setQuery({ child: id, from: '2026-09-01' })`. '' or null removes one.
export function useSetQuery() {
  const [, setParams] = useSearchParams()
  return useCallback((values) => {
    setParams((old) => {
      const p = new URLSearchParams(old)
      for (const [k, v] of Object.entries(values)) {
        if (v === null || v === undefined || v === '' || v === false) p.delete(k)
        else p.set(k, String(v))
      }
      return p
    }, { replace: true })
  }, [setParams])
}
