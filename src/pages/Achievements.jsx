import {
  Sprout, Flame, Award, Medal, Trophy, Crown, Compass, Sparkles, CalendarCheck, Sun, TrendingUp, UserPlus, Users, Rocket, Star, Gem,
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { useData } from '@/hooks/useData.jsx'
import { visibleBadges, deriveAchievementState } from '@/lib/achievements.js'
import PersonalChallengeCard from '@/components/PersonalChallengeCard.jsx'
import SchoolBadgesCard from '@/components/SchoolBadgesCard.jsx'
import AppLayout from '@/components/AppLayout.jsx'
import Card from '@/components/Card.jsx'
import { cn } from '@/utils/cn.js'
import { tr } from '@/lib/i18n.js'
import { useState } from 'react'
import { X } from 'lucide-react'
import { isNativeApp } from '@/lib/platform.js'

const ICONS = { Sprout, Flame, Award, Medal, Trophy, Crown, Compass, Sparkles, CalendarCheck, Sun, TrendingUp, UserPlus, Users, Rocket, Star, Gem }

const COLOR_CLASS = {
  brand:   { ring: 'ring-brand-500/30',   text: 'text-brand-700',   bg: 'bg-brand-100',   dark: 'dark:bg-brand-900/30 dark:text-brand-300' },
  amber:   { ring: 'ring-amber-500/30',   text: 'text-amber-700',   bg: 'bg-amber-100',   dark: 'dark:bg-amber-900/30 dark:text-amber-300' },
  orange:  { ring: 'ring-orange-500/30',  text: 'text-orange-700',  bg: 'bg-orange-100',  dark: 'dark:bg-orange-900/30 dark:text-orange-300' },
  sky:     { ring: 'ring-sky-500/30',     text: 'text-sky-700',     bg: 'bg-sky-100',     dark: 'dark:bg-sky-900/30 dark:text-sky-300' },
  violet:  { ring: 'ring-violet-500/30',  text: 'text-violet-700',  bg: 'bg-violet-100',  dark: 'dark:bg-violet-900/30 dark:text-violet-300' },
  emerald: { ring: 'ring-emerald-500/30', text: 'text-emerald-700', bg: 'bg-emerald-100', dark: 'dark:bg-emerald-900/30 dark:text-emerald-300' },
  fuchsia: { ring: 'ring-fuchsia-500/30', text: 'text-fuchsia-700', bg: 'bg-fuchsia-100', dark: 'dark:bg-fuchsia-900/30 dark:text-fuchsia-300' },
  indigo:  { ring: 'ring-indigo-500/30',  text: 'text-indigo-700',  bg: 'bg-indigo-100',  dark: 'dark:bg-indigo-900/30 dark:text-indigo-300' },
  rose:    { ring: 'ring-rose-500/30',    text: 'text-rose-700',    bg: 'bg-rose-100',    dark: 'dark:bg-rose-900/30 dark:text-rose-300' },
  teal:    { ring: 'ring-teal-500/30',    text: 'text-teal-700',    bg: 'bg-teal-100',    dark: 'dark:bg-teal-900/30 dark:text-teal-300' },
}

export default function Achievements() {
  const { logs, goals, earned, friendsInvited } = useData()
  const { user } = useAuth()
  const state = deriveAchievementState(logs, goals, { friendsInvited })
  // Earned badges plus the next one on each ladder, so it never runs out (#1516).
  const badges = visibleBadges(user, state, earned)
  const earnedCount = badges.filter((b) => earned.includes(b.id)).length

  return (
    <AppLayout
      title={tr('Achievements')}
      subtitle={tr('{earned} earned · there’s always another badge to go for', { earned: earnedCount })}
    >
      {user?.role === 'student' && user?.id && <PersonalChallengeCard userId={user.id} place="achievements" className="mb-4" />}
      {user?.role === 'student' && <SchoolBadgesCard className="mb-4" />}
      {isNativeApp ? <NativeBadgeGrid badges={badges} earned={earned} /> : (
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {badges.map((b) => {
          const isEarned = earned.includes(b.id)
          const Icon = ICONS[b.icon] || Trophy
          const palette = COLOR_CLASS[b.color] || COLOR_CLASS.brand
          return (
            <Card key={b.id} className={cn('relative overflow-hidden', !isEarned && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <div className={cn(
                  'w-12 h-12 rounded-2xl grid place-items-center shrink-0',
                  palette.bg, palette.dark,
                  isEarned && `ring-4 ${palette.ring}`,
                )}>
                  <Icon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-display font-semibold">{b.title}</div>
                  <div className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{b.description}</div>
                </div>
              </div>
              <div className="mt-4 text-xs">
                {isEarned ? (
                  <span className="chip-brand">{tr('Earned')}</span>
                ) : (
                  <span className="chip-earth">{b.ladder ? tr('Next up') : tr('Locked')}</span>
                )}
              </div>
              {isEarned && (
                <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-brand-500/10" />
              )}
            </Card>
          )
        })}
      </div>
      )}

      <Card className="mt-6">
        <h3 className="font-display font-semibold mb-2">{tr('Your progress')}</h3>
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <Stat label={tr('Total hours')}      value={state.totalHours.toFixed(1)} />
          <Stat label={tr('Distinct days')}    value={state.distinctDays} />
          <Stat label={tr('Categories used')}  value={state.distinctCategories} />
          <Stat label={tr('Best month')}       value={state.bestMonthHours.toFixed(1)} />
        </div>
      </Card>
    </AppLayout>
  )
}

// In the app (#1551): a grid of badge tiles, like a phone's awards screen.
// Tapping one opens its details in a bottom sheet.
function NativeBadgeGrid({ badges, earned }) {
  const [open, setOpen] = useState(null)
  const shown = open && badges.find((b) => b.id === open)
  return (
    <>
      <div className="grid grid-cols-3 gap-x-2 gap-y-5">
        {badges.map((b) => {
          const isEarned = earned.includes(b.id)
          const Icon = ICONS[b.icon] || Trophy
          const palette = COLOR_CLASS[b.color] || COLOR_CLASS.brand
          return (
            <button key={b.id} type="button" onClick={() => setOpen(b.id)} className="native-badge flex flex-col items-center gap-2 text-center">
              <span className={cn('grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full', isEarned ? cn(palette.bg, palette.dark, 'ring-4', palette.ring) : 'bg-white/[0.05] text-earth-500')}>
                <Icon className="h-8 w-8" />
              </span>
              <span className={cn('text-xs font-medium leading-tight', !isEarned && 'text-earth-500')}>{b.title}</span>
            </button>
          )
        })}
      </div>
      {shown && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={shown.title} onClick={(e) => { if (e.target === e.currentTarget) setOpen(null) }}>
          <div className="w-full max-w-md bg-[#0f1c22] p-6 text-center">
            <button type="button" onClick={() => setOpen(null)} className="absolute right-4 top-4 rounded-full bg-white/10 p-1.5" aria-label={tr('Close')}><X className="h-4 w-4" /></button>
            {(() => {
              const isEarned = earned.includes(shown.id)
              const Icon = ICONS[shown.icon] || Trophy
              const palette = COLOR_CLASS[shown.color] || COLOR_CLASS.brand
              return (
                <>
                  <span className={cn('mx-auto grid h-24 w-24 place-items-center rounded-full', isEarned ? cn(palette.bg, palette.dark, 'ring-4', palette.ring) : 'bg-white/[0.05] text-earth-500')}>
                    <Icon className="h-11 w-11" />
                  </span>
                  <h2 className="mt-4 font-display text-xl font-bold">{shown.title}</h2>
                  <p className="mt-1 text-sm text-earth-400">{shown.description}</p>
                  <p className="mt-4">{isEarned ? <span className="chip-brand">{tr('Earned')}</span> : <span className="chip-earth">{shown.ladder ? tr('Next up') : tr('Locked')}</span>}</p>
                </>
              )
            })()}
          </div>
        </div>
      )}
    </>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-earth-50 dark:bg-[#0f1a14] p-3">
      <div className="text-xs text-earth-500 dark:text-earth-400">{label}</div>
      <div className="font-bold text-xl mt-0.5">{value}</div>
    </div>
  )
}
