import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Star } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Founding club (#1461): one of the first 50 clubs and schools. The badge
// shows to everyone on the dashboard; only the main account can choose to
// list the club's name on the public /founding-clubs page.
export default function FoundingClubCard({ number, listed, canChange }) {
  const [on, setOn] = useState(!!listed)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!number) return null

  const toggle = async (next) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/school/founding`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ listed: next }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      setOn(!!d.listed)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <Card className="border-amber-400/40">
      <div className="flex items-start gap-3">
        <span className="shrink-0 rounded-full bg-amber-400/15 p-2"><Star className="w-5 h-5 text-amber-400" aria-hidden="true" /></span>
        <div className="flex-1">
          <h3 className="font-semibold">{tr('Founding club #{n}', { n: number })}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">
            {tr('You’re one of the first 50 clubs and schools on VolunTrack. Thank you for helping us start!')}
          </p>
          {canChange ? (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={on} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
              <span>
                {tr('List our name and logo on the Founding clubs page')}{' '}
                <Link to="/founding-clubs" className="text-brand-400 hover:underline">{tr('See the page')}</Link>
              </span>
            </label>
          ) : (
            on && <p className="mt-2 text-xs text-earth-500 dark:text-earth-400">{tr('Your name and logo are on the Founding clubs page.')}</p>
          )}
          {error && <p className="mt-2 text-sm text-red-500" role="alert">{error}</p>}
        </div>
      </div>
    </Card>
  )
}
