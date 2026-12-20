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
