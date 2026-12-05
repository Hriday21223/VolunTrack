import { useEffect, useState } from 'react'
import { Wrench } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { fmtDateTime } from '@/utils/date.js'
import { approvalMessage } from '@/lib/ownerApproval.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const MAX_MESSAGE = 300

// Admin → Site settings (#1164): turn maintenance mode on or off without
// touching Render. While it's on, nobody but admins can save anything (sign-in
// still works), everyone sees a notice with the message, and hours logged in
// the app wait on the device until it's off.
export default function MaintenanceSwitchCard() {
  const [state, setState] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    fetch(`${apiUrl}/settings/maintenance`).then((r) => r.json()).then((d) => { setState(d); setMessage(d.message || '') }).catch(() => setError('Could not load maintenance mode.'))
  }, [])

  const save = async (on) => {
    setBusy(true); setError(null)
    try {
      const res = await fetch(`${apiUrl}/settings/maintenance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ on, message }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not change it.')
      const waiting = approvalMessage(d)
      if (waiting) { setError(null); setConfirming(false); setNotice(waiting); return }
      setState(d); setConfirming(false); setNotice(null)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <Card>
      <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
        <Wrench className="w-4 h-4 text-brand-600" aria-hidden="true" /> Maintenance mode
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        While it’s on, people can still sign in and look around, but nothing can be saved except by admins. Everyone sees a notice with your message. Hours logged in the app wait on their device and send themselves once it’s off.
      </p>
      {!state ? (
        <p className="text-sm text-earth-400">{error || 'Loading…'}</p>
      ) : (
        <>
          <p className={`text-sm font-semibold mb-3 ${state.on ? 'text-red-600 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
            {state.on ? `On${state.since ? ` since ${fmtDateTime(state.since)}` : ''}` : 'Off: everything works normally'}
          </p>
          <label htmlFor="maintenance-message" className="text-xs font-medium text-earth-600 dark:text-earth-300">Message people see (optional)</label>
          <textarea
            id="maintenance-message"
            className="input w-full text-sm mt-1"
            rows={2}
            maxLength={MAX_MESSAGE}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="For example: We’re moving to a faster server. Back by 9 PM Central."
          />
          <p className="text-[0.6875rem] text-earth-500 dark:text-earth-400 mt-1">Left empty, people see a standard note in their own language.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            {state.on ? (
              <>
                <button type="button" onClick={() => save(false)} disabled={busy} className="btn-primary btn-sm">{busy ? 'Working…' : 'Turn it off'}</button>
                <button type="button" onClick={() => save(true)} disabled={busy} className="btn-ghost btn-sm">Update the message</button>
              </>
            ) : confirming ? (
              <div className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm w-full">
                <p>Turn maintenance mode on? Nobody but admins can save anything until you turn it off.</p>
                <div className="flex gap-2 mt-2">
                  <button type="button" onClick={() => save(true)} disabled={busy} className="btn-primary btn-sm bg-red-600 hover:bg-red-700">{busy ? 'Working…' : 'Turn it on'}</button>
                  <button type="button" onClick={() => setConfirming(false)} className="btn-ghost btn-sm">Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="btn-secondary btn-sm">Turn it on…</button>
            )}
          </div>
          {notice && <p className="text-sm text-brand-700 dark:text-brand-300 mt-2">{notice}</p>}
          {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2" role="alert">{error}</p>}
        </>
      )}
    </Card>
  )
}
