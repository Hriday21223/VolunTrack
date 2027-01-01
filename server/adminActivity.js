import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'

// Admin activity log (#909): every request an admin account makes to the API
// is written here once it finishes, so the main admin can see who opened what
// and changed what. Only the method, the path (no query string) and the
// status are kept: never a body, which can hold keys, notes or payment data.
// Rows older than KEEP_DAYS are pruned now and then.
const KEEP_DAYS = 365
let lastPrune = 0
const recent = new Map()

// Human words for the routes an admin uses. The first match wins.
// Old tab ids stay so older log rows still read well.
const TAB_NAMES = {
  inbox: 'Inbox', chat: 'Team chat', helpdesk: 'Help desk', 'help-desk': 'Help desk', feedback: 'Bugs & requests', reviews: 'Reviews',
  schools: 'Schools', invites: 'Invites', 'signup-codes': 'Invites & codes', organizations: 'Organizations', people: 'People', 'signup-stats': 'Sign-up stats',
  'join-offer': 'Join offer', money: 'Money', referrals: 'Referrals', 'payment-instructions': 'Payment instructions',
  events: 'Events', 'org-events': 'Org events', 'event-codes': 'Event codes', 'walk-ins': 'Walk-ins',
  incidents: 'Incidents', 'site-health': 'Site health', reports: 'Reports', settings: 'Settings', users: 'Users',
  'admin-team': 'Admin team', 'owner-ok': 'Owner’s OK', maintenance: 'Maintenance', email: 'Email', 'office-hours': 'Office hours', 'test-accounts': 'Test accounts',
  api: 'API', blueprint: 'Blueprint', launch: 'Launch checklist', today: 'Today', tasks: 'Tasks', pay: 'Pay', search: 'Search', calendar: 'Calendar', access: 'Your access',
}

const LABELS = [
  [null, /^\/api\/auth\/reauth/, 'Unlocked the screen'],
  [null, /^\/api\/auth\/me\/unlock-pin/, 'Changed the unlock PIN'],
  [null, /^\/api\/auth\/me\/legal/, 'Accepted the Terms and Privacy Policy'],
  [null, /^\/api\/auth\/me\/language/, 'Changed language'],
  [null, /^\/api\/auth\/me\/tour/, 'Finished the welcome tour'],
  [null, /^\/api\/auth\/me\/sign-out-everywhere/, 'Signed out of other devices'],
  [null, /^\/api\/auth\/passkey/, 'Used or changed a passkey'],
  [null, /^\/api\/auth\/totp/, 'Used or changed two-step sign-in'],
  [null, /^\/api\/auth\/profile/, 'Changed their profile'],
  ['GET', /^\/api\/contact\/admin/, 'Opened the Inbox'],
  ['POST', /^\/api\/contact\/admin\/saved-replies$/, 'Added a saved reply'],
  ['PUT', /^\/api\/contact\/admin\/saved-replies\//, 'Changed a saved reply'],
  ['DELETE', /^\/api\/contact\/admin\/saved-replies\//, 'Deleted a saved reply'],
  [null, /^\/api\/contact\//, 'Worked in the Inbox'],
  ['GET', /^\/api\/reviews\/admin/, 'Opened Reviews'],
  [null, /^\/api\/reviews\//, 'Changed a review'],
  ['POST', /^\/api\/(school|organization)\/admin\/notify-[^/]+(\/[^/]+)?\/preview$/, 'Previewed a payment notice'],
  ['POST', /^\/api\/announcements\/admin\/preview$/, 'Previewed an announcement'],
  ['DELETE', /^\/api\/school\/admin\/notices\//, 'Deleted a payment notice'],
  ['GET', /^\/api\/school\/admin\/list/, 'Opened Schools'],
  ['PATCH', /^\/api\/school\/admin\/[^/]+\/payment/, 'Changed a school’s payment status'],
  ['PATCH', /^\/api\/school\/admin\/[^/]+\/plan/, 'Changed a school’s plan'],
  ['PATCH', /^\/api\/school\/admin\/[^/]+\/price/, 'Set a school’s price'],
  ['DELETE', /^\/api\/school\/admin\/[^/]+$/, 'Deleted a school'],
  [null, /^\/api\/school\/admin\//, 'Worked on schools'],
  ['GET', /^\/api\/organization\/admin/, 'Opened Organizations'],
  [null, /^\/api\/organization\/admin\//, 'Worked on organizations'],
  ['POST', /^\/api\/invoices\/admin\/preview$/, 'Previewed an invoice'],
  ['POST', /^\/api\/invoices\/admin$/, 'Sent an invoice'],
  ['PUT', /^\/api\/invoices\/admin\/pay-ahead-discount$/, 'Changed the pay-ahead discount'],
  [null, /^\/api\/invoices\//, 'Worked on invoices'],
  ['POST', /^\/api\/coupons\/admin\/[^/]+\/void$/, 'Cancelled a coupon'],
  ['POST', /^\/api\/coupons\/admin$/, 'Made a coupon'],
  ['POST', /^\/api\/registration-codes\/admin\/event/, 'Made or changed an event code'],
  ['POST', /^\/api\/registration-codes\/admin\/upgrade/, 'Made or revoked a club upgrade code'],
  ['POST', /^\/api\/registration-codes\/admin/, 'Made or revoked a registration code'],
  ['GET', /^\/api\/registration-codes\//, 'Opened Invites & codes'],
  ['POST', /^\/api\/admin\/test-accounts\/sign-in/, 'Signed in as a test account'],
  [null, /^\/api\/admin\/test-accounts/, 'Opened test accounts'],
  ['DELETE', /^\/api\/admin\/team\/unlock-pin\//, 'Removed someone’s unlock PIN'],
  ['GET', /^\/api\/admin\/team\/unlock-pin/, 'Looked up an account’s unlock PIN'],
  ['POST', /^\/api\/admin\/team\/[^/]+\/temp-access$/, 'Lent an admin a part of the panel for a while'],
  ['DELETE', /^\/api\/admin\/team\/[^/]+\/temp-access\//, 'Ended an admin’s lent access'],
  [null, /^\/api\/admin\/team\/[^/]+\/permissions/, 'Changed an admin’s access'],
  [null, /^\/api\/admin\/team/, 'Admin team'],
  ['GET', /^\/api\/admin\/walk-ins/, 'Opened walk-in check-ins'],
  ['PUT', /^\/api\/admin\/desk\/away$/, 'Went away or came back'],
  ['PUT', /^\/api\/admin\/desk\/note$/, 'Changed the handover note'],
  ['POST', /^\/api\/admin\/desk\/leave$/, 'Asked for time off'],
  ['PUT', /^\/api\/admin\/today\/goals$/, 'Set this month’s goals'],
  ['POST', /^\/api\/admin\/pay\/checkin\/send$/, 'Asked for a check-in code'],
  ['POST', /^\/api\/admin\/roster$/, 'Added a help desk shift'],
  ['POST', /^\/api\/admin\/customers\/bulk-email$/, 'Emailed chosen schools and organizations'],
  ['DELETE', /^\/api\/admin\/roster\/[^/]+$/, 'Removed a help desk shift'],
  ['POST', /^\/api\/admin\/tasks$/, 'Added a task'],
  ['PUT', /^\/api\/admin\/tasks\/[^/]+$/, 'Changed a task'],
  ['POST', /^\/api\/admin\/tasks\/[^/]+\/done$/, 'Finished a task'],
  ['POST', /^\/api\/admin\/tasks\/[^/]+\/reopen$/, 'Opened a task again'],
  ['DELETE', /^\/api\/admin\/tasks\/[^/]+$/, 'Deleted a task'],
  ['PUT', /^\/api\/admin\/customers\/(school|organization)\//, 'Changed a customer’s stage or last contact'],
  ['POST', /^\/api\/admin\/customers\/(school|organization)\/[^/]+\/notes$/, 'Added a customer note'],
  ['DELETE', /^\/api\/admin\/customers\/notes\//, 'Deleted a customer note'],
  ['POST', /^\/api\/admin\/pay\/checkin$/, 'Checked in for work'],
  ['POST', /^\/api\/admin\/pay\/checkout$/, 'Checked out'],
  ['PUT', /^\/api\/admin\/pay\/rates\//, 'Set a co-admin’s pay'],
  ['POST', /^\/api\/admin\/pay\/team\/[^/]+\/shifts$/, 'Added a co-admin’s work time'],
  ['PUT', /^\/api\/admin\/pay\/shifts\//, 'Fixed a co-admin’s work time'],
  ['DELETE', /^\/api\/admin\/pay\/shifts\//, 'Deleted a co-admin’s work time'],
  ['POST', /^\/api\/admin\/pay\/team\/[^/]+\/pay$/, 'Recorded a payment to a co-admin'],
  ['DELETE', /^\/api\/admin\/pay\/payments\//, 'Undid a payment to a co-admin'],
  ['POST', /^\/api\/video\/rooms$/, 'Made a video link'],
  ['POST', /^\/api\/video\/[^/]+\/join$/, 'Joined a video call'],
  ['POST', /^\/api\/video\/[^/]+\/end$/, 'Ended a video call'],
  ['POST', /^\/api\/admin\/meetings$/, 'Booked a meeting'],
  ['PUT', /^\/api\/admin\/meetings\/emails$/, 'Changed meeting emails'],
  ['PUT', /^\/api\/admin\/meetings\/booking$/, 'Changed their booking page'],
  ['POST', /^\/api\/admin\/meetings\/[^/]+\/account$/, 'Made an account after a call'],
  ['PUT', /^\/api\/admin\/meetings\/[^/]+$/, 'Changed a meeting'],
  ['DELETE', /^\/api\/admin\/meetings\/[^/]+$/, 'Cancelled a meeting'],
  ['POST', /^\/api\/admin\/desk\/leave\/[^/]+\/approve$/, 'Approved time off'],
  ['POST', /^\/api\/admin\/desk\/leave\/[^/]+\/decline$/, 'Declined time off'],
  ['POST', /^\/api\/admin\/desk\/leave\/[^/]+\/cancel$/, 'Cancelled time off'],
  ['GET', /^\/api\/admin\/search/, 'Searched the admin panel'],
  ['GET', /^\/api\/stats\/admin/, 'Opened Users'],
  ['GET', /^\/api\/audit/, 'Read the audit trail'],
  ['POST', /^\/api\/admin\/users\/merges\/[^/]+\/undo$/, 'Undid an account merge'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/merge\/preview$/, 'Checked two accounts before merging'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/merge$/, 'Merged two accounts'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/reset-password/, 'Emailed someone a password-reset code'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/two-step-off/, 'Turned off someone’s two-step sign-in'],
  ['PUT', /^\/api\/admin\/users\/[^/]+\/email/, 'Changed someone’s email address'],
  ['POST', /^\/api\/(admin\/users\/[^/]+|help-desk\/admin\/chats\/[^/]+\/person)\/notes/, 'Added a note about someone'],
  ['DELETE', /^\/api\/(admin\/users\/[^/]+|help-desk\/admin\/chats\/[^/]+\/person)\/notes/, 'Deleted a note about someone'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/pause/, 'Paused someone’s account'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/unpause/, 'Un-paused someone’s account'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/reactivate\/send-pin/, 'Emailed someone a PIN to make their account active'],
  ['POST', /^\/api\/admin\/users\/[^/]+\/reactivate$/, 'Made someone’s inactive account active again'],
  ['GET', /^\/api\/admin\/users\/[^/]+/, 'Opened someone’s account'],
  ['GET', /^\/api\/admin\/users/, 'Searched for a user'],
  [null, /^\/api\/reports\//, 'Worked on reported tasks'],
  [null, /^\/api\/announcements/, 'Worked on announcements'],
  ['PUT', /^\/api\/settings\/maintenance$/, 'Turned maintenance mode on or off'],
  ['PUT', /^\/api\/admin\/approvals\/settings$/, 'Changed which actions need the owner’s OK'],
  ['POST', /^\/api\/admin\/approvals\/[^/]+\/decline$/, 'Declined a co-admin’s request'],
  ['POST', /^\/api\/admin\/approvals\/[^/]+\/cancel$/, 'Cancelled their request for the owner’s OK'],
  ['GET', /^\/api\/settings\//, 'Opened Settings'],
  [null, /^\/api\/settings\//, 'Changed site settings'],
  [null, /^\/api\/status\//, 'Worked on incidents / status'],
  [null, /^\/api\/referral\//, 'Worked on referrals'],
]

export function activityLabel(method, path) {
  const seen = path.match(/^\/api\/admin\/team\/seen\/([a-z-]+)$/)
  if (seen) return `Opened the ${TAB_NAMES[seen[1]] || seen[1]} tab`
  for (const [m, re, label] of LABELS) if ((!m || m === method) && re.test(path)) return label
  return null
}

// Express middleware, after authenticate(). Skips the quiet reads every page
// makes (who am I, bell, announcements) so the log stays readable.
const QUIET = /^\/api\/(auth\/me$|notifications|announcements\/mine|status\/(ping|health)|client-errors|admin\/chat|admin\/desk\/recent|video\/[^/]+\/here$)/
export function adminActivityLogger(req, res, next) {
  if (!hasDatabase() || req.auth?.role !== 'admin') return next()
  const path = String(req.originalUrl || '').split('?')[0].slice(0, 300)
  if (QUIET.test(path)) return next()
  const method = req.method
  // Reads aren't logged: the admin panel loads every tab's data in the
  // background, so a GET doesn't mean anyone looked. Tab visits come from
  // POST /api/admin/team/seen/:tab instead; every change is logged.
  if (method === 'GET' || method === 'OPTIONS' || method === 'HEAD') return next()
  const adminId = req.auth.sub
  // The same request twice within a few seconds (a double click, or React
  // running an effect twice in development) is one entry.
  const key = `${adminId} ${method} ${path}`
  const now = Date.now()
  if (now - (recent.get(key) || 0) < 3000) return next()
  recent.set(key, now)
  if (recent.size > 500) for (const [k, t] of recent) if (now - t > 3000) recent.delete(k)
  res.on('finish', () => {
    query(
      'INSERT INTO admin_activity (id, admin_id, method, path, status) VALUES ($1, $2, $3, $4, $5)',
      [uid('adm'), adminId, method, path, res.statusCode],
    ).catch((e) => console.error('admin activity write failed:', e.message))
    if (Date.now() - lastPrune > 24 * 60 * 60 * 1000) {
      lastPrune = Date.now()
      query(`DELETE FROM admin_activity WHERE created_at < now() - make_interval(days => $1)`, [KEEP_DAYS]).catch(() => {})
    }
  })
  next()
}
