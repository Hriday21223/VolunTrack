import { useEffect, useState } from 'react'
import { Award } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Ambassadors (#1805, optional feature ambassadors): the school's students
// whose invite link brought friends, for a shout-out. Names of the school's
// own students only; nothing about the friends.
export default function SchoolAmbassadorsCard() {
  const on = useFeature('ambassadors')
  const [list, setList] = useState(null)

  useEffect(() => {
    if (!on) return
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    let live = true
    fetch(`${apiUrl}/growth/ambassadors/school`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && Array.isArray(d?.students)) setList(d.students) })
      .catch(() => {})
    return () => { live = false }
  }, [on])

  if (!on || !list) return null
  return (
    <Card data-testid="school-ambassadors">
      <h3 className="font-display font-semibold flex items-center gap-2"><Award className="w-4 h-4 text-amber-500" aria-hidden="true" /> {tr('Student ambassadors')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">{tr('Students whose invite link brought friends to VolunTrack. A shout-out goes a long way.')}</p>
      {list.length === 0 ? (
        <p className="text-sm text-earth-500 mt-3">{tr('No one yet. Students find their invite link on their dashboard.')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-white/5">
          {list.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2 text-sm">
              <span>{s.name}</span>
              <span className="text-earth-400">{tr('{n} friends', { n: s.friends })}{s.friends >= 10 ? ` · ${tr('VolunTrack Ambassador')}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
