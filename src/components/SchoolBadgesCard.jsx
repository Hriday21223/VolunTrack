import { useEffect, useState } from 'react'
import Card from '@/components/Card.jsx'
import SchoolBadgeIcon from '@/components/SchoolBadgeIcon.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Badges a student earned in their school's challenges (#1500), on
// Achievements. Server accounts only; hidden when there are none.
export default function SchoolBadgesCard({ className = '' }) {
  const [badges, setBadges] = useState([])
  useEffect(() => {
    const token = localStorage.getItem('voluntrack:auth_token')
    if (!token) return
    fetch(`${apiUrl}/school/my-badges`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { badges: [] }))
      .then((d) => setBadges(d.badges || []))
      .catch(() => {})
  }, [])
  if (!badges.length) return null
  return (
    <Card className={className}>
      <h3 className="font-display font-semibold">{tr('Badges from your school')}</h3>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
        {badges.map((b) => (
          <div key={b.id} className="flex items-center gap-3">
            <SchoolBadgeIcon icon={b.icon} color={b.color} />
            <div className="min-w-0">
              <div className="font-semibold truncate">{b.name}</div>
              <div className="text-xs text-earth-500 dark:text-earth-400 truncate">{[b.schoolName, b.challenge].filter(Boolean).join(' · ')}</div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
