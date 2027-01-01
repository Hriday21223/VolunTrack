// Who counts as the main admin (the owner). The real one is ADMIN_EMAIL; the
// test owner account (#1702, LIVE_TEST_ADMINS in server/liveTestAccounts.js)
// acts as the main admin too, so the owner can try both sides of the admin
// panel. Only the real owner can open it (server/routes/testAccounts.js).
// Emails "to the main admin" always go to ADMIN_EMAIL, never the test one.
export const TEST_OWNER_EMAIL = 'live-owner@test.com'
export const TEST_COADMIN_EMAIL = 'live-coadmin@test.com'

export const realMainEmail = () => String(process.env.ADMIN_EMAIL || '').trim().toLowerCase()

/** The real owner only: for who may open the test admin accounts. */
export function isRealMainEmail(email) {
  const main = realMainEmail()
  return Boolean(main) && String(email || '').trim().toLowerCase() === main
}

/** The real owner, or the test owner account. */
export function isMainAdminEmail(email) {
  return isRealMainEmail(email) || (Boolean(realMainEmail()) && String(email || '').trim().toLowerCase() === TEST_OWNER_EMAIL)
}

const TEST_ADMINS_SQL = `('${TEST_OWNER_EMAIL}', '${TEST_COADMIN_EMAIL}')`
/**
 * SQL: the admin in `alias` (a users row) is on the same side as the viewer.
 * Team chat and every list of admins (calendar, tasks, roster, Inbox, help desk,
 * pay) keep the two test admins apart from the real team: real admins see real
 * admins, a test admin sees the other test admin.
 * `viewer` is the placeholder holding the viewer's user id, like '$1'.
 */
export const sameSideSql = (alias, viewer) => `((lower(COALESCE(${alias}.email, '')) IN ${TEST_ADMINS_SQL})
  = EXISTS (SELECT 1 FROM users side WHERE side.id = ${viewer} AND lower(side.email) IN ${TEST_ADMINS_SQL}))`
