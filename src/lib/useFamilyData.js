import { useCallback, useEffect, useState } from 'react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// A parent's linked children with their entries and event sign-ups, shared by
// the family dashboard, calendar and reports (#1794). Read-only.
// `reload({ quiet: true })` refreshes without the loading state.
export function useFamilyData() {
  const [children, setChildren] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  const reload = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true)
    setError(false)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const headers = { Authorization: `Bearer ${token}` }
      const childRes = await fetch(`${apiUrl}/parent/children`, { headers })
      if (!childRes.ok) throw new Error(`Request failed: ${childRes.status}`)
      const { children: kids } = await childRes.json()

      const logsByChild = await Promise.all(
        (kids || []).map((c) =>
          fetch(`${apiUrl}/logs/${c.id}`, { headers })
            .then((r) => (r.ok ? r.json() : { logs: [] }))
            .catch(() => ({ logs: [] })),
        ),
      )
      // Tasks are a side panel: a failure leaves `tasks` null so a card can say
      // it couldn't load them, rather than claiming there are none.
      const tasksByChild = await Promise.all(
        (kids || []).map((c) =>
          fetch(`${apiUrl}/parent/children/${encodeURIComponent(c.id)}/tasks`, { headers })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ),
      )
      setChildren((kids || []).map((c, i) => ({ ...c, logs: logsByChild[i].logs || [], tasks: tasksByChild[i] })))
    } catch (err) {
      console.error('Could not load children:', err)
      setError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  return { children, loading, error, reload }
}
