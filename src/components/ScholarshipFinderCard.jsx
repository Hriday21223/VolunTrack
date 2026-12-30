import { useMemo, useState } from 'react'
import { Award, ExternalLink } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { findScholarships, SCHOLARSHIP_STATES } from '@/lib/scholarships.js'
import { hourTotals } from '@/lib/hourTotals.js'
import { tr } from '@/lib/i18n.js'

// Reports → Scholarship finder (#1837, switch `scholarship_finder`): a
// hand-picked list in code, filtered on the device. Links out; nothing is
// scraped or sent.
export default function ScholarshipFinderCard({ logs, grade }) {
  const on = useFeature('scholarship_finder')
  const approved = useMemo(() => hourTotals(logs).approved, [logs])
  const startGrade = Number.parseInt(grade, 10)
  const [g, setG] = useState(Number.isFinite(startGrade) && startGrade >= 3 && startGrade <= 12 ? String(startGrade) : '')
  const [state, setState] = useState('')
  const list = useMemo(() => findScholarships({ hours: approved, grade: g ? Number(g) : null, state }), [approved, g, state])
  if (!on) return null

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Award className="w-4 h-4 text-brand-600" />{' '}{tr('Scholarship finder')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Scholarships and awards that value service. Rules change every year, so check each official page.')}</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        <label className="text-xs">{tr('Grade')}
          <select className="input mt-1" value={g} onChange={(e) => setG(e.target.value)}>
            <option value="">{tr('Any grade')}</option>
            {[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="text-xs">{tr('State')}
          <select className="input mt-1" value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">{tr('Nationwide only')}</option>
            {SCHOLARSHIP_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-earth-500 mt-2">{tr('Your approved hours: {n}', { n: approved })}</p>
      <ul className="mt-2 divide-y divide-earth-200 dark:divide-earth-700">
        {list.map((s) => (
          <li key={s.id} className="py-2 flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="block text-sm font-medium">{s.name}</span>
              <span className="block text-xs text-earth-500">
                {s.states === 'any' ? tr('Nationwide') : s.states.join(', ')}
                {s.hours > 0 && ` · ${s.enoughHours ? tr('You have the {n} hours it asks for', { n: s.hours }) : tr('Asks for about {n} hours', { n: s.hours })}`}
              </span>
            </span>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm shrink-0 inline-flex items-center gap-1"><ExternalLink className="w-4 h-4" />{' '}{tr('Open')}</a>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="text-sm mt-2">{tr('Nothing matches. Try another grade or state.')}</p>}
    </Card>
  )
}
