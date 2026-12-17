import { useNavigate } from 'react-router-dom'
import { LogOut, Menu } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { inTestSession } from '@/lib/testSession.js'
import { okToSignOut } from '@/lib/signOutGuard.js'
import { cn } from '@/utils/cn.js'
import { isNativeApp } from '@/lib/platform.js'
import Sidebar from './Sidebar.jsx'
import ReviewPopup from './ReviewPopup.jsx'
import ReviewConsentPrompt from './ReviewConsentPrompt.jsx'
import NotificationBell from './NotificationBell.jsx'
import QuickSearch from './QuickSearch.jsx'
import OfflineBanner from '@/components/OfflineBanner.jsx'
import { tr } from '@/lib/i18n.js'

export default function AppLayout({ children, title, subtitle, action, actionWide = false }) {
  const { user, logout } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const navigate = useNavigate()

  // Inside the apps: a large-title header only. Navigation is the bottom tab
  // bar and its More sheet, and sign-out lives in Settings, so the website's
  // hamburger drawer, user chip and logout icon are left out.
  if (isNativeApp) {
    return (
      <div className="relative min-h-screen bg-[#071117] text-earth-100">
        <header className="sticky top-[calc(env(safe-area-inset-top)+var(--test-banner,0px))] z-20 bg-[#071117]/95 backdrop-blur">
          <div className="flex items-end gap-3 px-5 pb-3 pt-4">
            <div className="min-w-0 flex-1">
              {title && <h1 className="font-display text-3xl font-bold tracking-tight truncate">{title}</h1>}
              {subtitle && <p className="mt-0.5 text-sm text-earth-400 line-clamp-2">{subtitle}</p>}
            </div>
            {action}
            <QuickSearch className="self-center" />
            <NotificationBell className="self-center" />
          </div>
        </header>
        <main id="main" key={title} className="app-page-enter px-4 pt-2 pb-32 w-full">
          <OfflineBanner />
          {children}
        </main>
        <ReviewPopup />
        <ReviewConsentPrompt />
      </div>
    )
  }

  return (
    <div className="relative min-h-screen bg-[#071117] text-earth-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-10%] top-0 h-[420px] w-[420px] rounded-full bg-brand-500/20 blur-3xl" />
        <div className="absolute right-0 top-20 h-[360px] w-[360px] rounded-full bg-sky-500/10 blur-3xl" />
      </div>

      <div className="relative flex min-h-screen">
        <Sidebar />

        {/* mobile drawer */}
        <div
          className={cn(
            'md:hidden fixed inset-0 z-40 transition',
            drawerOpen ? 'pointer-events-auto' : 'pointer-events-none',
          )}
          aria-hidden={!drawerOpen}
        >
          <div
            className={cn('absolute inset-0 bg-black/30 transition-opacity', drawerOpen ? 'opacity-100' : 'opacity-0')}
            onClick={() => setDrawerOpen(false)}
          />
          <div
            className={cn(
              'absolute left-0 top-0 bottom-0 w-72 bg-[#071117] shadow-soft transition-transform',
              drawerOpen ? 'translate-x-0' : '-translate-x-full',
            )}
          >
            <div onClick={() => setDrawerOpen(false)}><Sidebar /></div>
          </div>
        </div>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-[calc(env(safe-area-inset-top)+var(--test-banner,0px))] z-20 border-b border-earth-900/80 bg-[#071117]/90 backdrop-blur md:px-8">
            <div className="px-4 md:px-8 py-4 flex flex-wrap items-center gap-3">
              <button
                className="md:hidden p-2 -ml-2 rounded-lg text-earth-200 hover:bg-white/10"
                onClick={() => setDrawerOpen(true)}
                aria-label={tr('Open menu')}
              >
                <Menu className="w-5 h-5" />
              </button>
              {/* A real basis, not 0: with flex-1 alone a wide `action` squeezed
                  the title down to a single letter instead of wrapping. */}
              <div className="min-w-0 flex-1 basis-40">
                {title && <h1 className="text-xl md:text-2xl font-bold truncate">{title}</h1>}
                {subtitle && <p className="text-sm text-earth-400 line-clamp-2">{subtitle}</p>}
              </div>
              {/* Scrolls sideways when it is wider than the screen, so every
                  tab stays reachable on a phone. */}
              {/* `actionWide` is for a tab strip too long to share the title row:
                  it takes a row of its own under the title and account. */}
              {action && <div className={`min-w-0 max-w-full overflow-x-auto py-1.5 -my-1.5 ${actionWide ? 'order-last w-full' : ''}`}>{action}</div>}
              <QuickSearch />
              <NotificationBell />
              <div className="hidden sm:flex items-center gap-3 pl-2 border-l border-earth-900/80">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 grid place-items-center text-white text-sm font-bold">
                  {user?.name?.[0]?.toUpperCase() || 'V'}
                </div>
                <div className="text-sm">
                  <div className="font-medium leading-tight">{user?.name || tr('Volunteer')}</div>
                  <div className="text-xs text-earth-400 leading-tight">{user?.school || '—'}</div>
                </div>
              </div>
              <button
                onClick={async () => { if (inTestSession(user)) { logout(); navigate('/login') } else if (await okToSignOut()) { logout(); navigate('/login') } }}
                className="p-2 rounded-lg text-earth-200 hover:text-red-400 hover:bg-red-500/10"
                title={tr('Log out')}
                aria-label={tr('Log out')}
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </header>

          <main id="main" className="app-page-enter app-shell-bg flex-1 px-4 md:px-8 py-8 pb-24 w-full mx-auto">
            <OfflineBanner />
            {children}
          </main>
        </div>
      </div>

      <ReviewPopup />
      <ReviewConsentPrompt />
    </div>
  )
}
