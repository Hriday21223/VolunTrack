import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

function authHeaders() {
  try {
    const token = localStorage.getItem('voluntrack:auth_token')
    return token ? { Authorization: `Bearer ${token}` } : null
  } catch {
    return null
  }
}

// The switch for the Monday "Your week" note (#1561, server/yourWeek.js),
// for students and event hosts: a bell note (and push), not an email.
export default function YourWeekCard({ role }) {
  const [enabled, setEnabled] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const headers = authHeaders()
    if (!headers) return
    let cancelled = false
    fetch(`${apiUrl}/your-week/preference`, { headers })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (!cancelled && data) setEnabled(data.enabled) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  if (enabled === null) return null

  const toggle = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${apiUrl}/your-week/preference`, {
        method: 'PATCH',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !enabled }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not save your notification preference.'))
      setEnabled(data.enabled)
    } catch (e) {
      setError(e.message || tr('Could not save your notification preference.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold mb-1 flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-brand-600" /> {tr('"Your week" on Mondays')}
          </h3>
          <p className="text-sm text-earth-500 dark:text-earth-400">
            {enabled
              ? role === 'volunteer'
                ? tr('On. Every Monday you get one note with your events for the week and any sign-ups waiting for you.')
                : tr('On. Every Monday you get one note with last week\'s hours, your streak and how close you are to your goal.')
              : tr('Off. We won\'t send you the Monday note.')}
          </p>
        </div>
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          aria-pressed={enabled}
          className={`btn-sm shrink-0 ${enabled ? 'btn-ghost' : 'btn-primary'} disabled:opacity-50`}
        >
          {busy ? tr('Saving…') : enabled ? tr('Turn off') : tr('Turn on')}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  )
}
