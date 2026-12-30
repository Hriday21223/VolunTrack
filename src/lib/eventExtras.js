// Event extras (#1839): the API helper, the postponed/moved lookup and the
// weather link. Components are in src/components/EventExtras.jsx.
import { useEffect, useState } from 'react'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

export async function eventExtrasCall(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${apiUrl}/event-extras${path}`, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Something went wrong. Please try again.'))
  return data
}

export function useTaskStatuses(ids) {
  const [statuses, setStatuses] = useState({})
  const key = (ids || []).filter(Boolean).slice(0, 200).join(',')
  useEffect(() => {
    if (!key || !localStorage.getItem('voluntrack:auth_token')) return undefined
    let live = true
    eventExtrasCall(`/task-status?ids=${encodeURIComponent(key)}`).then((d) => { if (live) setStatuses(d.statuses || {}) }).catch(() => {})
    return () => { live = false }
  }, [key])
  return statuses
}

// A weather link only: no forecast service or key of our own here.
export function weatherLink(task) {
  if (!task || task.is_online || task.latitude == null || task.longitude == null) return null
  return `https://forecast.weather.gov/MapClick.php?lat=${Number(task.latitude).toFixed(4)}&lon=${Number(task.longitude).toFixed(4)}`
}
