import { useState } from 'react'
import { Car } from 'lucide-react'
import { useFeature } from '@/lib/useFeature.js'
import { tr } from '@/lib/i18n.js'

// Travel time (#1837, switch `travel_time`): type where you'd start and open
// the drive in a maps app, which shows the time. Nothing is saved or sent to
// VolunTrack; the place lives only in this box.
function directionsUrls(from, task) {
  const to = task?.latitude != null && task?.longitude != null ? `${task.latitude},${task.longitude}` : String(task?.location || '')
  const o = encodeURIComponent(String(from || '').trim().slice(0, 200))
  const d = encodeURIComponent(to)
  return {
    google: `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${d}&travelmode=driving`,
    apple: `https://maps.apple.com/?saddr=${o}&daddr=${d}&dirflg=d`,
  }
}

export default function TravelTimeLink({ task }) {
  const on = useFeature('travel_time')
  const [from, setFrom] = useState('')
  if (!on || !task || task.is_online || !task.location) return null
  const urls = directionsUrls(from, task)
  const ready = from.trim().length > 2
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" onClick={(e) => e.stopPropagation()}>
      <Car className="w-3.5 h-3.5 text-earth-500" aria-hidden="true" />
      <input className="input py-1 text-xs max-w-[14rem]" maxLength={200} aria-label={tr('Starting from')} placeholder={tr('Starting from (not saved)')} value={from} onChange={(e) => setFrom(e.target.value)} />
      {ready && (
        <>
          <a className="text-brand-500 hover:underline" href={urls.google} target="_blank" rel="noopener noreferrer">{tr('Drive time in Google Maps')}</a>
          <a className="text-brand-500 hover:underline" href={urls.apple} target="_blank" rel="noopener noreferrer">{tr('Apple Maps')}</a>
        </>
      )}
    </div>
  )
}
