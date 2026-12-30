import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Globe } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// /impact/<school code> (#1838): a school's public impact page, only while
// the school has it turned on. Totals for this school year; never names.
export default function PublicImpact() {
  const { code } = useParams()
  const [data, setData] = useState(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    fetch(`${apiUrl}/engagement/impact-page/${encodeURIComponent(code || '')}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('missing'))))
      .then(setData)
      .catch(() => setMissing(true))
  }, [code])
  if (missing) {
    return (
      <div className="max-w-xl mx-auto p-6">
        <Card><p>{tr('This page isn’t available.')}</p><Link to="/" className="text-brand-600 underline text-sm">{tr('Go to VolunTrack')}</Link></Card>
      </div>
    )
  }
  if (!data) return <div className="max-w-xl mx-auto p-6"><Card><p className="text-slate-500">{tr('Loading…')}</p></Card></div>
  const max = Math.max(1, ...data.byCategory.map((c) => c.hours))
  return (
    <div className="max-w-2xl mx-auto p-6">
      <Card>
        <p className="text-xs text-slate-500 flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> {tr('Impact this school year')}</p>
        <h1 className="text-2xl font-bold mb-4">{data.school.name}</h1>
        <div className="grid grid-cols-3 gap-3 text-center mb-6">
          <div><p className="text-3xl font-bold text-brand-600">{data.hours}</p><p className="text-xs text-slate-500">{tr('Hours volunteered')}</p></div>
          <div><p className="text-3xl font-bold text-brand-600">{data.entries}</p><p className="text-xs text-slate-500">{tr('Times they helped')}</p></div>
          <div>
            <p className="text-3xl font-bold text-brand-600">{data.activeStudents ?? tr('Under {n}', { n: data.fewerThan })}</p>
            <p className="text-xs text-slate-500">{tr('Students who volunteered')}</p>
          </div>
        </div>
        {data.byCategory.length > 0 && (
          <>
            <h2 className="font-semibold mb-2">{tr('Causes')}</h2>
            <ul className="space-y-2">
              {data.byCategory.map((c) => (
                <li key={c.name} className="text-sm">
                  <div className="flex justify-between"><span>{tr(c.name)}</span><span>{tr('{t} hours', { t: c.hours })}</span></div>
                  <div className="h-2 rounded bg-black/10 dark:bg-white/10"><div className="h-2 rounded bg-brand-600" style={{ width: `${(c.hours / max) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="text-xs text-slate-500 mt-6">{tr('Totals only, from hours logged on VolunTrack. No student names or details are ever shown here.')}</p>
      </Card>
    </div>
  )
}
