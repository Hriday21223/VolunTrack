import { useEffect, useState } from 'react'
import { MapPin, ExternalLink } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import LiveLocationMap from '@/components/LiveLocationMap.jsx'
import { liveLocationApi, REFRESH_MS, seenAgo, mapsLink } from '@/lib/liveLocation.js'

// On the Family dashboard (#1629): where a child is while they're checked in
// to an event and sharing, and, for an under-13, the parent's OK to share.
export default function ChildLocation({ childId, childName }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    const load = () => liveLocationApi(`/child/${encodeURIComponent(childId)}`)
      .then((d) => { if (alive) setData(d) })
      .catch(() => {})
    load()
    const t = setInterval(() => { if (document.visibilityState === 'visible') load() }, REFRESH_MS)
    return () => { alive = false; clearInterval(t) }
  }, [childId])

  if (!data) return null

  const allow = async (on) => {
    setBusy(true); setError('')
    try {
      const d = await liveLocationApi(`/child/${encodeURIComponent(childId)}/allow`, { method: 'PUT', body: { allow: on } })
      setData((x) => ({ ...x, parentOk: d.parentOk, events: on ? x.events : [] }))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const live = data.events || []
  if (!data.under13 && live.length === 0) return null

  return (
    <div className="mb-4 p-3 rounded-xl border border-earth-100 dark:border-[#1f2e25]" data-testid="child-location">
      <h4 className="text-sm font-medium flex items-center gap-1.5 mb-1">
        <MapPin className="w-4 h-4 text-brand-600 shrink-0" aria-hidden="true" />{' '}{tr('Location at events')}
      </h4>
      {live.map((e) => (
        <div key={e.taskId} className="mt-2">
          <p className="text-sm">{tr('{name} is at {event}', { name: childName, event: e.title })}</p>
          {e.lat != null ? (
            <>
              <div className="mt-2"><LiveLocationMap points={[{ key: e.taskId, label: childName, lat: e.lat, lng: e.lng }]} height={200} /></div>
              <p className="text-xs text-earth-500 mt-1 flex items-center gap-2">
                {seenAgo(e.at)}
                <a href={mapsLink(e.lat, e.lng)} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline inline-flex items-center gap-0.5">
                  {tr('Open in Maps')} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </p>
            </>
          ) : (
            <p className="text-xs text-earth-500 mt-1">{tr('Waiting for their phone…')}</p>
          )}
        </div>
      ))}
      {data.under13 && (
        <div className="mt-2">
          <p className="text-xs text-earth-500 dark:text-earth-400">
            {data.parentOk
              ? tr('You allowed {name} to share their location with you and the event’s Task Maker while checked in to an event. They still turn it on for each event.', { name: childName })
              : tr('{name} is under 13, so they can share their location at events only if you allow it. Only you and the event’s Task Maker would see it, only while they’re checked in, and it’s never saved.', { name: childName })}
          </p>
          <button type="button" onClick={() => allow(!data.parentOk)} className={`btn-sm mt-2 ${data.parentOk ? 'btn-ghost' : 'btn-primary'}`} disabled={busy}>
            {data.parentOk ? tr('Stop allowing it') : tr('Allow location sharing at events')}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-red-500 mt-2" role="alert">{error}</p>}
    </div>
  )
}
