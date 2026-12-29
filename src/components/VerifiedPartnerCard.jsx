import { useEffect, useState } from 'react'
import { BadgeCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Verified partner nonprofit (#1801), Task Makers only: ask our team to verify
// you. We keep only the decision, who made it and when, no documents. The
// badge shows on your tasks and your organizer page.
export default function VerifiedPartnerCard() {
  const [me, setMe] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`${apiUrl}/partner-verification/me`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setMe(d) })
      .catch(() => {})
  }, [])

  const send = async (method) => {
    setBusy(true); setError('')
    try {
      const r = await fetch(`${apiUrl}/partner-verification/me`, { method, headers: auth(), body: method === 'POST' ? JSON.stringify({ note }) : undefined })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || tr('Something went wrong.'))
      setMe(d)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  if (!me) return null
  return (
    <Card className="mt-4">
      <h3 className="font-semibold flex items-center gap-2"><BadgeCheck className="w-5 h-5 text-sky-500" aria-hidden="true" /> {tr('Verified partner')}</h3>
      {me.state === 'verified' ? (
        <p className="text-sm mt-1">{tr('Our team verified you. The badge shows on your tasks and your organizer page.')}</p>
      ) : me.state === 'requested' ? (
        <>
          <p className="text-sm mt-1">{tr('Thanks! Our team will look at your organization and decide. We keep only the decision, who made it and when.')}</p>
          <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => send('DELETE')} disabled={busy}>{tr('Withdraw my request')}</button>
        </>
      ) : (
        <>
          <p className="text-sm mt-1 text-earth-500 dark:text-earth-400">{tr('A nonprofit can ask our team to verify it. A verified badge shows on its tasks and organizer page. You don’t upload any documents.')}</p>
          <label className="label mt-3" htmlFor="partner-note">{tr('About your organization (optional)')}</label>
          <textarea id="partner-note" className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="btn-primary mt-2" onClick={() => send('POST')} disabled={busy}>{busy ? tr('Sending…') : tr('Ask to be verified')}</button>
        </>
      )}
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  )
}
