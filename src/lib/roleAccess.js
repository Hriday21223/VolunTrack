// Which account types may open each signed-in page (App.jsx passes these to
// <Protected roles>). A blocked page sends the account to its own home. Admin
// is limited like everyone else (#1118): its home is the Admin panel, and to
// see a student's or school's pages it signs in as a test account
// (Admin → Users). Keep the menus in Sidebar.jsx and
// MobileTabBar.jsx in step with this. Help, Status and the public pages are
// open to everyone and aren't here.
const STUDENT = ['student']
const PERSONAL = ['student', 'volunteer']

export const ROUTE_ROLES = {
  '/': PERSONAL,
  '/welcome': PERSONAL,
  '/opportunities': STUDENT,
  // /organizers/:id — an organizer's profile, reached from Opportunities.
  '/organizers': STUDENT,
  '/log': STUDENT,
  '/calendar': STUDENT,
  '/achievements': STUDENT,
  '/year-in-review': STUDENT,
  '/reports': STUDENT,
  '/reminders': STUDENT,
  '/checkin': STUDENT,
  // Students run events too (Dashboard → Your events), and organizations post
  // events for all their schools (#565).
  '/my-tasks': [...PERSONAL, 'org'],
  '/kiosk': [...PERSONAL, 'org'],
  '/attendance': [...PERSONAL, 'org'],
  '/profile': ['student', 'volunteer', 'school', 'school_staff', 'org', 'parent'],
  '/settings': ['student', 'volunteer', 'school', 'school_staff', 'org', 'parent', 'admin'],
  // School staff only (#1786). A linked student uploads verification PDFs at
  // /my-documents (Settings → School), the same page showing only that card.
  '/school/dashboard': ['school', 'school_staff'],
  '/my-documents': STUDENT,
  // The starter kit's printable flyer (#491).
  '/school/flyer': ['school', 'school_staff'],
  '/organization/dashboard': ['org'],
  '/parent': ['parent'],
  // The family calendar and reports (#1794), read-only. A parent opening
  // /calendar or /reports is sent to these (App.jsx).
  '/parent/calendar': ['parent'],
  '/parent/reports': ['parent'],
  // Event group messages (#1625): organizers, volunteers and their parents.
  '/event-chat': ['student', 'volunteer', 'org', 'parent'],
}

export function canOpen(role, route) {
  const roles = ROUTE_ROLES[route]
  return !roles || roles.includes(role)
}
