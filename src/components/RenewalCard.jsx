import { useEffect, useState } from 'react'
import { CalendarX2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })

// "Stop renewing" (Dec 22, 2026): leaving is as easy as joining. One tap
// tells VolunTrack, stops reminders for later periods, and can be undone.
// School main account (Setup → Billing) and organizations.
export default function RenewalCard({ className = '' }) {
  const [info, setInfo] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    fetch(`${apiUrl}/invoices/renewal`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null)).then(setInfo).catch(() => {})
  }, [])
  if (!info?.applies) return null

  const change = async (stop) => {
    setBusy(true); setErr('')
    try {
      const res = await fetch(`${apiUrl}/invoices/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ stop }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not change your plan.'))
      setInfo((i) => ({ ...i, stoppedAt: data.stoppedAt }))
      setConfirming(false)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const until = info.paidThrough ? day(info.paidThrough) : null
  return (
    <Card className={className} data-testid="renewal-card">
      <h3 className="font-semibold mb-1 flex items-center gap-2"><CalendarX2 className="w-4 h-4 text-brand-600" /> {info.stoppedAt ? tr('Your plan won’t renew') : tr('Stop renewing')}</h3>
      {info.stoppedAt ? (
        <>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
            {until ? tr('Your plan stays on until {date}. You won’t get new invoices after that, and your students keep their hours.', { date: until }) : tr('Your plan stays on until the end of the period you’ve paid for. You won’t get new invoices after that, and your students keep their hours.')}
          </p>
          <button type="button" disabled={busy} onClick={() => change(false)} className="btn-secondary">{busy ? tr('Saving…') : tr('Keep my plan')}</button>
        </>
      ) : (
        <>
          <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
            {tr('Don’t want to renew? Nothing is ever charged automatically. Tell us here and you won’t get invoices after the period you’ve paid for. You can change your mind any time before then.')}
          </p>
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} className="btn-ghost text-red-400">{tr('Stop renewing')}</button>
          ) : (
            <div className="space-y-2">
              <p className="text-sm">{until ? tr('Your plan stays on until {date}. You won’t get new invoices after that, and your students keep their hours.', { date: until }) : tr('Your plan stays on until the end of the period you’ve paid for. You won’t get new invoices after that, and your students keep their hours.')}</p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => change(true)} className="btn-primary">{busy ? tr('Saving…') : tr('Stop renewing')}</button>
                <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">{tr('Cancel')}</button>
              </div>
            </div>
          )}
        </>
      )}
      {err && <p role="alert" className="text-sm text-red-500 dark:text-red-400 mt-2">{err}</p>}
    </Card>
  )
}
