import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Repeat, ChevronRight } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { recentRepeatable, logAgainLink } from '@/lib/logAgain.js'
import { fmtHours, todayLocal } from '@/utils/date.js'
import { tr } from '@/lib/i18n.js'

// One-tap logging (#1802): the student's last few regular activities. A tap
// logs it again for today on Log Hours (same times, place, organization and
// supervisor), which saves it at once or shows what's still needed. An
// activity already logged today is left out, so a second tap can't double it.
export default function LogAgainCard({ logs }) {
  const items = useMemo(() => {
    const today = todayLocal()
    const loggedToday = new Set((logs || []).filter((l) => l.date === today).map((l) => `${String(l.activity || '').trim().toLowerCase()}|${String(l.orgName || '').trim().toLowerCase()}`))
    return recentRepeatable(logs).filter((l) => !loggedToday.has(`${l.activity.trim().toLowerCase()}|${String(l.orgName || '').trim().toLowerCase()}`))
  }, [logs])
  if (items.length === 0) return null
  return (
    <Card className="p-5" data-testid="log-again-card">
      <div className="flex items-center gap-2 mb-1">
        <Repeat className="w-4 h-4 text-forest-500" />
        <h2 className="font-display text-lg text-earth-100">{tr('Log it again today')}</h2>
      </div>
      <p className="text-sm text-earth-400 mb-3">{tr('One tap logs the same activity for today, with the same times, place and supervisor.')}</p>
      <div className="grid gap-2">
        {items.map((l) => (
          <Link key={l.id} to={logAgainLink(l)} className="flex items-center justify-between gap-3 rounded-xl border border-earth-700 px-4 py-3 hover:border-forest-500 min-h-[44px]">
            <span className="min-w-0">
              <span className="block font-medium text-earth-100 truncate">{l.activity}</span>
              <span className="block text-xs text-earth-400 truncate">
                {[l.orgName, l.hours ? fmtHours(Number(l.hours)) : null].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="flex items-center gap-1 text-sm text-forest-400 shrink-0">{tr('Log for today')}<ChevronRight className="w-4 h-4" /></span>
          </Link>
        ))}
      </div>
    </Card>
  )
}
