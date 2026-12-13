import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import { cn } from '@/utils/cn.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// The founding club offer (#1461) on /for-schools: shown only while spots are
// open (the server answers yes/no, never how many are left). English only,
// like the page.
export default function FoundingOffer({ className }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let live = true
    fetch(`${apiUrl}/school/founding-clubs`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d?.open) setOpen(true) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  if (!open) return null
  return (
    <p className={cn('inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-4 py-1.5 text-sm', className)}>
      <Star className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
      <span>The first 50 clubs and schools become <Link to="/founding-clubs" className="font-semibold underline">Founding clubs</Link>: a badge on your dashboard, and your name on our thank-you page if you’d like.</span>
    </p>
  )
}
