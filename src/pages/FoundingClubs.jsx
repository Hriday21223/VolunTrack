import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Star } from 'lucide-react'
import Card from '@/components/Card.jsx'
import Footer from '@/components/Footer.jsx'
import PublicHeader from '@/components/PublicHeader.jsx'
import { useSeo } from '@/hooks/useSeo.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Up to two letters for a club with no logo: "Key Club of Plano" → "KC".
const initials = (name) => String(name || '').split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(of|the|and|at)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '★'

// /founding-clubs (#1461): thanks the first 50 clubs and schools, listing
// only those whose adviser turned the listing on. English only, like
// /for-schools.
export default function FoundingClubs() {
  useSeo({
    title: 'Founding Clubs',
    description: 'The first clubs and schools to track volunteer hours with VolunTrack. Thank you for helping us start.',
    path: '/founding-clubs',
  })
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    window.scrollTo(0, 0)
    fetch(`${apiUrl}/school/founding-clubs`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load'))))
      .then(setData)
      .catch(() => setFailed(true))
  }, [])

  return (
    <div className="min-h-screen page-shell">
      <PublicHeader>
        <Link to="/login" className="btn-ghost">Sign in</Link>
        <Link to="/school/register" className="btn-primary hidden sm:inline-flex">Start a free club</Link>
      </PublicHeader>
      <main className="max-w-3xl mx-auto px-4 md:px-8 pb-20">
        <section className="text-center pt-4">
          <p className="text-sm font-semibold uppercase tracking-wider text-amber-500">Thank you</p>
          <h1 className="mt-3 text-3xl md:text-5xl font-bold leading-tight">Founding clubs</h1>
          <p className="mt-4 text-lg text-earth-500 dark:text-earth-400">
            The first 50 clubs and schools on VolunTrack are our Founding clubs. They get a numbered badge on their dashboard, and the ones who choose to are listed here.
          </p>
        </section>

        <Card className="mt-10">
          {failed && <p className="text-sm text-earth-500 dark:text-earth-400">The list couldn’t load right now. Try again later.</p>}
          {!failed && !data && <p className="text-sm text-earth-500 dark:text-earth-400">Loading…</p>}
          {data && data.clubs.length === 0 && (
            <p className="text-sm text-earth-500 dark:text-earth-400">No clubs are listed yet.</p>
          )}
          {data && data.clubs.length > 0 && (
            <ol className="grid gap-3 sm:grid-cols-2">
              {data.clubs.map((c) => (
                <li key={c.number} className="flex items-center gap-4 rounded-xl border border-earth-200 dark:border-white/10 p-3" style={c.color ? { borderLeft: `4px solid ${c.color}` } : undefined}>
                  {c.logo ? (
                    <img src={c.logo} alt="" className="w-14 h-14 rounded-lg object-contain bg-white p-1 shrink-0" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="w-14 h-14 rounded-lg shrink-0 flex items-center justify-center text-lg font-bold text-white" style={{ background: c.color || '#3f8344' }} aria-hidden="true">{initials(c.name)}</span>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{c.name}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                      <Star className="w-3.5 h-3.5" aria-hidden="true" /> Founding club #{c.number}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>

        {data?.open && (
          <Card className="mt-8 text-center">
            <h2 className="text-xl font-bold">There’s still room</h2>
            <p className="mt-2 text-sm text-earth-500 dark:text-earth-400">Start a free club for up to 50 students and become a Founding club. Listing your name here is up to you, and you can change it any time.</p>
            <Link to="/school/register" className="btn-primary mt-4 inline-flex">Start a free club <ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
          </Card>
        )}
        <p className="mt-8 text-center text-sm">
          <Link to="/for-schools" className="text-brand-600 dark:text-brand-400 hover:underline">VolunTrack for schools</Link>
        </p>
      </main>
      <Footer />
    </div>
  )
}
