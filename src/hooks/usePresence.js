import { useEffect, useState } from 'react'

// Menus, dropdown panels and sheets open in about 250 ms and close in about
// 150 ms (#1822). Opening is a CSS animation on mount (.menu-pop, .sheet-up);
// closing needs the element kept on the page for its exit animation, which is
// what this does: `mounted` stays true for EXIT_MS after `open` turns false,
// with `closing` true meanwhile (add `is-closing` to the element). With
// reduced motion it unmounts at once.
export const EXIT_MS = 150

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function usePresence(open, ms = EXIT_MS) {
  const [mounted, setMounted] = useState(open)
  useEffect(() => {
    if (open) { setMounted(true); return undefined }
    if (!mounted) return undefined
    if (reducedMotion()) { setMounted(false); return undefined }
    const t = setTimeout(() => setMounted(false), ms)
    return () => clearTimeout(t)
  }, [open, mounted, ms])
  return { mounted: open || mounted, closing: !open && mounted }
}
