import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Card from '@/components/Card.jsx'
import SlotPicker from '@/components/SlotPicker.jsx'
import { bookingApi } from '@/lib/booking.js'

// "Book a call" on /for-schools, for visitors: the open times of the admins
// who show their booking page there. Picking one opens /book/<name> with that
// time chosen. Shows nothing while nobody's page is on. English, like the page.
export default function ForSchoolsBooking() {
  const navigate = useNavigate()
  const [pages, setPages] = useState([])
  const [slug, setSlug] = useState('')
  const [open, setOpen] = useState(null) // { slug, slots }

  useEffect(() => {
    let live = true
    bookingApi('/for-schools').then((d) => {
      if (!live || !d.pages?.length) return
      setPages(d.pages); setSlug(d.pages[0].slug)
    }).catch(() => {})
    return () => { live = false }
  }, [])
  useEffect(() => {
    if (!slug) return undefined
    let live = true
    bookingApi(`/${encodeURIComponent(slug)}`).then((d) => { if (live) setOpen({ slug, slots: d.slots }) })
      .catch(() => { if (live) setOpen({ slug, slots: [] }) })
    return () => { live = false }
  }, [slug])

  const page = pages.find((p) => p.slug === slug)
  if (!page) return null
  return (
    <section className="mt-16 max-w-3xl mx-auto" aria-labelledby="book-a-call" data-testid="for-schools-booking">
      <h2 id="book-a-call" className="text-2xl font-bold text-center">Book a call</h2>
      <p className="mt-3 text-center text-earth-500 dark:text-earth-400">Talk to us for {page.minutes} minutes about your school or club. Pick a time that works for you.</p>
      <Card className="mt-8">
        {pages.length > 1 && (
          <label className="block mb-4 text-sm">Who would you like to talk to?
            <select className="input w-full mt-1" value={slug} onChange={(e) => setSlug(e.target.value)}>
              {pages.map((p) => <option key={p.slug} value={p.slug}>{p.name} ({p.minutes} min)</option>)}
            </select>
          </label>
        )}
        {open?.slug === slug
          ? <SlotPicker key={slug} slots={open.slots} onPick={(s) => navigate(`/book/${slug}?at=${encodeURIComponent(s.startsAt)}`)} />
          : <p className="text-sm text-earth-500">Loading…</p>}
      </Card>
    </section>
  )
}
