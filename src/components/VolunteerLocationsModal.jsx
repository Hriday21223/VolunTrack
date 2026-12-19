import { useEffect, useState } from 'react'
import { X, MapPin, ExternalLink } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import useGrowIn from '@/hooks/useGrowIn.js'
import LiveLocationMap from '@/components/LiveLocationMap.jsx'
import { liveLocationApi, REFRESH_MS, seenAgo, mapsLink } from '@/lib/liveLocation.js'

// For the organizer and co-hosts (#1629): where the checked-in volunteers who
// chose to share are right now. Refreshes while open; nothing is kept.
export default function VolunteerLocationsModal({ task, onClose }) {
  const grow = useGrowIn()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const load = () => liveLocationApi(`/task/${encodeURIComponent(task.id)}`)
      .then((d) => { if (alive) { setData(d); setError('') } })
      .catch((e) => { if (alive) setError(e.message) })
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, REFRESH_MS)
    return () => { alive = false; clearInterval(t) }
  }, [task.id])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const people = data?.people || []
  const points = people.filter((p) => p.lat != null).map((p, i) => ({ key: `${p.name}-${i}`, label: p.name, lat: p.lat, lng: p.lng }))

  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="vol-loc-title">
      <div ref={grow} className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0f1813] p-5 text-white shadow-soft max-h-[95vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="vol-loc-title" className="font-display font-semibold text-lg flex items-center gap-2"><MapPin className="w-5 h-5 text-brand-400" aria-hidden="true" /> {tr('Where volunteers are')}</h2>
            <p className="text-sm text-earth-400">{task.title}</p>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-1" aria-label={tr('Close')}><X className="w-5 h-5" /></button>
        </div>
        <p className="text-xs text-earth-400 mt-2">
          {tr('Only volunteers who are checked in and chose to share show here. It stops when they check out, and locations are never saved.')}
        </p>
        {error && <p className="text-sm text-red-400 mt-3" role="alert">{error}</p>}
        {!data && !error && <p className="text-sm text-earth-400 mt-3">{tr('Loading…')}</p>}
        {data && (
          <>
            <div className="mt-3"><LiveLocationMap points={points} /></div>
            {people.length === 0 ? (
              <p className="text-sm text-earth-300 mt-3" data-testid="no-locations">
                {data.checkedIn === 0 ? tr('No one is checked in right now.') : tr('No one checked in is sharing their location.')}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-white/10">
                {people.map((p, i) => (
                  <li key={`${p.name}-${i}`} className="py-2 flex items-center justify-between gap-2 text-sm">
                    <span>{p.name}</span>
                    {p.lat != null ? (
                      <span className="flex items-center gap-2 text-xs text-earth-400">
                        {seenAgo(p.at)}
                        <a href={mapsLink(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" className="text-brand-400 hover:underline inline-flex items-center gap-0.5">
                          {tr('Open in Maps')} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </span>
                    ) : (
                      <span className="text-xs text-earth-500">{tr('Waiting for their phone…')}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {data.notSharing > 0 && <p className="text-xs text-earth-500 mt-2">{tr('{n} checked in and not sharing', { n: data.notSharing })}</p>}
          </>
        )}
      </div>
    </div>
  )
}
