import { useCallback, useEffect, useRef, useState } from 'react'
import { MapPin, MapPinOff } from 'lucide-react'
import { tr } from '@/lib/i18n.js'
import { liveLocationApi, startSharing, seenAgo } from '@/lib/liveLocation.js'

// For a checked-in volunteer (#1629): share where they are with the event's
// organizer and their own parents until they check out. Off until they turn
// it on; the phone's location prompt comes only from that tap.
export default function ShareLocationCard({ taskId }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentAt, setSentAt] = useState(null)
  const [, tick] = useState(0)
  const stopRef = useRef(null)
  const [watching, setWatching] = useState(false)
  const path = `/mine/${encodeURIComponent(taskId)}`

  const stopWatching = () => { stopRef.current?.(); stopRef.current = null; setWatching(false) }

  const watch = useCallback(() => {
    if (stopRef.current) return
    setError('')
    stopRef.current = startSharing(taskId, {
      onSent: (d) => setSentAt(d),
      onStop: () => { stopRef.current = null; setWatching(false); setState((s) => (s ? { ...s, sharing: false, optedIn: false } : s)) },
      onError: (m) => setError(m),
    })
    setWatching(true)
  }, [taskId])

  useEffect(() => {
    let alive = true
    liveLocationApi(path).then(async (d) => {
      if (!alive) return
      setState(d)
      // Already on from earlier: carry on by itself only when the phone has
      // already allowed location, so no prompt appears on page load.
      if (d.sharing) {
        const p = await navigator.permissions?.query?.({ name: 'geolocation' }).catch(() => null)
        if (alive && p?.state === 'granted') watch()
      }
    }).catch(() => {})
    return () => { alive = false; stopWatching() }
  }, [path, watch])

  useEffect(() => {
    if (!sentAt) return undefined
    const t = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(t)
  }, [sentAt])

  if (!state) return null

  const turn = async (share) => {
    setBusy(true); setError('')
    try {
      const d = await liveLocationApi(path, { method: 'PUT', body: { share } })
      setState(d)
      if (share && d.sharing) watch()
      if (!share) { stopWatching(); setSentAt(null) }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 p-3 rounded-xl border border-earth-200 dark:border-white/10" data-testid="share-location">
      <p className="text-sm font-medium flex items-center gap-1.5">
        {state.sharing ? <MapPin className="w-4 h-4 text-brand-500" aria-hidden="true" /> : <MapPinOff className="w-4 h-4 text-earth-400" aria-hidden="true" />}
        {state.sharing ? tr('Sharing your location') : tr('Share your location')}
      </p>
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">
        {tr('So nobody gets lost, the Task Maker and your parents can see where you are while you’re checked in. It stops when you check out, and your location is never saved.')}
      </p>
      {state.reason === 'needs_parent' ? (
        <p className="text-xs text-amber-500 mt-2">
          {state.hasParent
            ? tr('Ask your parent to allow location sharing in their VolunTrack account first.')
            : tr('A parent needs to link their VolunTrack account to yours and allow it first.')}
        </p>
      ) : state.sharing ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!watching && (
            <button type="button" onClick={watch} className="btn-sm btn-primary" disabled={busy}>
              <MapPin className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {tr('Resume sharing')}
            </button>
          )}
          <button type="button" onClick={() => turn(false)} className="btn-sm btn-ghost" disabled={busy}>
            {tr('Stop sharing')}
          </button>
          {sentAt && <span className="text-xs text-earth-500">{tr('Last sent: {when}', { when: seenAgo(sentAt) })}</span>}
          <p className="w-full text-[0.6875rem] text-earth-500">{tr('Keep VolunTrack open and your phone on Wi-Fi or data.')}</p>
        </div>
      ) : (
        <button type="button" onClick={() => turn(true)} className="btn-sm btn-primary mt-2" disabled={busy}>
          <MapPin className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {tr('Share my location until I check out')}
        </button>
      )}
      {error && <p className="text-xs text-red-500 mt-2" role="alert">{error}</p>}
    </div>
  )
}
