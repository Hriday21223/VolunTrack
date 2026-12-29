// What the browser tab says on each signed-in page, so several open tabs
// can be told apart ("Log hours · VolunTrack" rather than the site's name).
// Pages that set their own title with useSeo() still win: their effect runs
// after RouteTitle's. Pure, tested in tests/pageTitles.test.js.

const PAGES = {
  '/': 'Dashboard',
  '/welcome': 'Welcome',
  '/opportunities': 'Opportunities',
  '/organizers': 'Organizer',
  '/log': 'Log hours',
  '/calendar': 'Calendar',
  '/achievements': 'Achievements',
  '/year-in-review': 'Year in review',
  '/reports': 'Reports',
  '/reminders': 'Reminders',
  '/checkin': 'Check in',
  '/my-tasks': 'My Tasks',
  '/kiosk': 'Kiosk',
  '/attendance': 'Attendance',
  '/profile': 'Profile',
  '/settings': 'Settings',
  '/my-documents': 'My documents',
  '/school/flyer': 'Flyer',
  '/parent': 'Family',
  '/parent/calendar': 'Family calendar',
  '/parent/reports': 'Family reports',
  '/event-chat': 'Event messages',
  '/notifications': 'Notifications',
  '/help': 'Help',
  '/school/dashboard': 'School',
  '/organization/dashboard': 'District',
  '/admin': 'Admin',
}

// Dashboards whose next path parts name the open tab.
const TABBED = ['/school/dashboard', '/organization/dashboard', '/admin']

export function humanize(slug) {
  const words = String(slug || '').replace(/[-_]+/g, ' ').trim()
  return words ? words[0].toUpperCase() + words.slice(1) : ''
}

/** Parts of the title, most specific first, untranslated; [] = leave as is. */
export function pageTitleParts(pathname) {
  const path = (pathname || '/').replace(/\/+$/, '') || '/'
  if (PAGES[path]) return [PAGES[path]]
  const base = TABBED.find(b => path.startsWith(b + '/'))
  if (base) {
    const tabs = path.slice(base.length + 1).split('/').filter(Boolean).slice(0, 2).map(humanize)
    return [...tabs.reverse(), PAGES[base]]
  }
  const parent = Object.keys(PAGES).filter(p => p !== '/' && path.startsWith(p + '/')).sort((a, b) => b.length - a.length)[0]
  return parent ? [PAGES[parent]] : []
}
