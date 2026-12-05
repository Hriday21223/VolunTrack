import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Admin → Site settings (#1168): which co-admin actions wait for the main
// admin's OK. The main admin ticks them; other admins see the list read-only,
// so they know what will wait. The main admin's own actions never wait.
export default function OwnerOkSettingsCard() {
  const [data, setData] = useState(null)
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)

  const take = (d) => { setData(d); setDraft(Object.fromEntries(d.actions.map((a) => [a.kind, a.on]))) }
  useEffect(() => {
    fetch(`${apiUrl}/admin/approvals/settings`, { headers: auth() })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load it.'); take(d) })
      .catch((e) => setError(e.message))
  }, [])

  const save = async () => {
    setBusy(true); setError(null); setSaved(false)
    try {
      const res = await fetch(`${apiUrl}/admin/approvals/settings`, {
        method: 'PUT',
        headers: { ...auth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ choices: draft }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not save it.')
      take(d); setSaved(true)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const groups = data ? [...new Set(data.actions.map((a) => a.group))] : []
  const changed = data && data.actions.some((a) => draft[a.kind] !== a.on)
  return (
    <Card>
      <h3 className="font-display font-semibold text-base mb-1 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-brand-600" aria-hidden="true" /> Actions that need the owner’s OK
      </h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {data?.isMain === false
          ? 'When you do one of the ticked actions, it waits until the main admin approves it.'
          : 'When a co-admin does a ticked action, it waits until you approve it. Your own actions always happen right away.'}
      </p>
      {!data ? (
        <p className="text-sm text-earth-400">{error || 'Loading…'}</p>
      ) : (
        <>
          <div className="space-y-3">
            {groups.map((g) => (
              <fieldset key={g}>
                <legend className="text-xs font-semibold uppercase tracking-wide text-earth-500 dark:text-earth-400 mb-1">{g}</legend>
                <ul className="space-y-1">
                  {data.actions.filter((a) => a.group === g).map((a) => (
                    <li key={a.kind}>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={!!draft[a.kind]}
                          disabled={!data.isMain || busy}
                          onChange={(e) => { setSaved(false); setDraft((d) => ({ ...d, [a.kind]: e.target.checked })) }}
                        />
                        {a.label}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
          {data.isMain && (
            <div className="flex items-center gap-3 mt-4">
              <button type="button" onClick={save} disabled={busy || !changed} className="btn-primary btn-sm">{busy ? 'Saving…' : 'Save'}</button>
              {saved && !changed && <span className="text-sm text-emerald-700 dark:text-emerald-300" role="status">Saved</span>}
            </div>
          )}
          {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2" role="alert">{error}</p>}
        </>
      )}
    </Card>
  )
}
