import { useCallback, useEffect, useState } from 'react'
import { tr } from '@/lib/i18n.js'
import { cleanFreeTimes } from '@/lib/freeTimes.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const LOCAL_KEY = 'voluntrack:free-times'

function readLocal() {
  try { return cleanFreeTimes(JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}')) } catch { return {} }
}

// When the viewer is usually free (#672): saved with the account when signed
// in, else on this device. Only they see it.
export function useFreeTimes() {
  const token = localStorage.getItem('voluntrack:auth_token')
  const [freeTimes, setFreeTimes] = useState(() => (token ? {} : readLocal()))
  useEffect(() => {
    if (!token) return
    let stopped = false
    fetch(`${apiUrl}/interests/free-times`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!stopped && d) setFreeTimes(cleanFreeTimes(d.freeTimes)) })
      .catch(() => {})
    return () => { stopped = true }
  }, [token])
  const save = useCallback(async (next) => {
    const clean = cleanFreeTimes(next)
    if (!token) {
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(clean)) } catch { /* private mode */ }
      setFreeTimes(clean)
      return
    }
    const res = await fetch(`${apiUrl}/interests/free-times`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ freeTimes: clean }),
    })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || tr('Could not save when you are free.'))
    setFreeTimes(cleanFreeTimes(d.freeTimes))
  }, [token])
  return { freeTimes, save }
}
