import { Trophy, Star, Heart, Leaf, Flame, Medal, Sparkles, Award } from 'lucide-react'
import { cn } from '@/utils/cn.js'

const ICONS = { Trophy, Star, Heart, Leaf, Flame, Medal, Sparkles, Award }
const COLORS = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 ring-amber-500/30',
  green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 ring-emerald-500/30',
  blue: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300 ring-sky-500/30',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 ring-rose-500/30',
  purple: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 ring-violet-500/30',
}

// A school's custom badge (#1500): icon and colour from the fixed lists in
// src/lib/schoolBadges.js.
export default function SchoolBadgeIcon({ icon, color, earned = true, size = 'md' }) {
  const Icon = ICONS[icon] || Trophy
  return (
    <div className={cn('rounded-2xl grid place-items-center shrink-0', size === 'sm' ? 'w-9 h-9' : 'w-12 h-12', COLORS[color] || COLORS.amber, earned && 'ring-4', !earned && 'opacity-60')}>
      <Icon className={size === 'sm' ? 'w-4 h-4' : 'w-6 h-6'} />
    </div>
  )
}
