import { useEffect, useState } from 'react'
import { ToggleRight, AlertTriangle } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { cn } from '@/utils/cn.js'
import { forgetFeatures } from '@/lib/useFeature.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const PATHS = { school: '/features/school', org: '/features/org', organizer: '/features/organizer', admin: '/admin/features' }

function intro(tenant) {
  if (tenant === 'school') return tr('Turn optional features on or off for your school.')
  if (tenant === 'org') return tr('Turn optional features on or off for your schools. Each school can still change its own.')
  if (tenant === 'organizer') return tr('Turn optional features on or off for your events.')
  return tr('Turn a feature off everywhere. While it is on, each school, organization or Task Maker decides.')
}

// Optional features (#1832): one switch per feature in the registry
// (server/featureSwitches.js) that this kind of account may change.
// `tenant` = 'school' | 'org' | 'organizer' | 'admin'. Hidden when there is
// nothing to switch, except for the admin.
export default function FeatureSwitchesCard({ tenant }) {
  const [data, setData] = useState(null)
  const [busyKey, setBusyKey] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    fetch(`${apiUrl}${PATHS[tenant]}`, { headers: auth() })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || tr('Could not load features.'))
        if (live) setData(d)
      })
      .catch((e) => { if (live) setErr(e.message) })
    return () => { live = false }
  }, [tenant])

  const save = async (key, value) => {
    setBusyKey(key); setErr('')
    try {
      const res = await fetch(`${apiUrl}${PATHS[tenant]}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ switches: { [key]: value } }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save features.'))
      setData(d)
      forgetFeatures()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusyKey('')
    }
  }

  if (!data && !err) return null
  const features = data?.features || []
  if (tenant !== 'admin' && features.length === 0 && !err) return null

  return (
    <Card data-testid={`feature-switches-${tenant}`}>
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><ToggleRight className="w-4 h-4 text-brand-600" /> {tr('Optional features')}</h2>
      <p className="text-sm text-slate-500 mb-4">{intro(tenant)}</p>
      {data && !data.canEdit && <p className="text-sm text-slate-500 mb-3">{tr('Only your school’s main account can change these.')}</p>}
      {data && features.length === 0 && <p className="text-sm text-slate-500">{tr('No optional features yet.')}</p>}
      <ul className="divide-y divide-slate-200 dark:divide-white/10">
        {features.map((f) => {
          const killed = tenant !== 'admin' && data.adminOff?.[f.key] === true
          const on = data.resolved?.[f.key] === true
          const own = tenant !== 'admin' && typeof data.own?.[f.key] === 'boolean'
          const disabled = !data.canEdit || killed || busyKey === f.key
          return (
            <li key={f.key} className="py-3 flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium">{tr(f.label)}</p>
                <p className="text-sm text-slate-500">{tr(f.description)}</p>
                {f.risky && (
                  <p className="text-sm text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {tr('Be careful: this feature can change records or what people see.')}
                  </p>
                )}
                {killed && <p className="text-sm text-slate-500 mt-1">{tr('Turned off by VolunTrack')}</p>}
                {own && !killed && data.canEdit && (
                  <button type="button" className="text-sm text-brand-600 dark:text-brand-400 underline mt-1" onClick={() => save(f.key, null)} disabled={busyKey === f.key}>
                    {tr('Use the default')}
                  </button>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={tr(f.label)}
                disabled={disabled}
                onClick={() => save(f.key, !on)}
                className={cn(
                  'relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 transition-colors disabled:opacity-50',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                  on ? 'bg-brand-500 border-brand-500' : 'bg-earth-700/40 border-earth-400',
                )}
              >
                <span aria-hidden="true" className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', on ? 'translate-x-5' : 'translate-x-0.5')} />
              </button>
            </li>
          )
        })}
      </ul>
      {err && <p role="alert" className="text-sm text-red-500 dark:text-red-400 mt-2">{err}</p>}
    </Card>
  )
}
