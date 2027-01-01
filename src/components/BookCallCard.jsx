import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { bookingApi } from '@/lib/booking.js'
import { tr } from '@/lib/i18n.js'

// For schools and organizations: the admins whose booking page is on. Shows
// nothing while nobody's is.
export default function BookCallCard({ className = '' }) {
  const [pages, setPages] = useState([])
  useEffect(() => {
    let live = true
    bookingApi().then((d) => { if (live) setPages(d.pages || []) }).catch(() => {})
    return () => { live = false }
  }, [])
  if (!pages.length) return null
  return (
    <Card className={className} data-testid="book-call-card">
      <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><CalendarClock className="w-4 h-4 text-brand-600" /> {tr('Book a call with us')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400">{tr('Pick someone on the VolunTrack team and choose a time that works for you.')}</p>
      <ul className="mt-3 space-y-2">
        {pages.map((p) => (
          <li key={p.slug} className="flex items-center justify-between gap-3">
            <span className="text-sm min-w-0"><span className="font-semibold">{p.name}</span> · {tr('{n} min', { n: p.minutes })}</span>
            <Link to={`/book/${p.slug}`} className="btn-secondary btn-sm shrink-0">{tr('See open times')}</Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
