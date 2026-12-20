import { query } from './db.js'
import { TEST_OWNER_EMAIL, TEST_COADMIN_EMAIL } from './mainAdmin.js'
import { hashPassword } from './auth.js'
import { randomBytes } from 'crypto'

// The five test accounts for trying each kind of account on the live site
// (#888, #890). All @test.com, so they're never emailed and are left out of
// the admin's sign-up counts. Shared by scripts/seed-live-test-accounts.mjs
// and the admin's "Sign in as a test account" card.
export const LIVE_TEST_SCHOOL_ID = 'sch_live_test'
export const LIVE_TEST_ORG_ID = 'org_live_test'
export const LIVE_TEST_ACCOUNTS = [
  { id: 'usr_live_student', role: 'student', name: 'Live Test Student', email: 'live-student@test.com', schoolId: LIVE_TEST_SCHOOL_ID, grade: '10' },
  { id: 'usr_live_volunteer', role: 'volunteer', name: 'Live Test Task Maker', email: 'live-volunteer@test.com' },
  { id: 'usr_live_parent', role: 'parent', name: 'Live Test Parent', email: 'live-parent@test.com' },
  { id: 'usr_live_school', role: 'school', name: 'Live Test Adviser', email: 'live-school@test.com', schoolId: LIVE_TEST_SCHOOL_ID },
  { id: 'usr_live_org', role: 'org', name: 'Live Test Organization', email: 'live-organization@test.com', organizationId: LIVE_TEST_ORG_ID },
]

// Sample entries for the test student (#1504), so its dashboard, the parent's
// view, the club's Hours to check and the organization's totals aren't empty:
// [days ago, activity, category, hours, place, approved?]
const SAMPLE_LOGS = [
  [3, 'Food bank sorting', 'Community Service', 2, 'North Texas Food Bank', false],
  [6, 'Library reading buddies', 'Education & Tutoring', 1.5, 'Central Library', false],
  [10, 'Park cleanup', 'Environmental', 3, 'White Rock Lake Park', true],
  [17, 'Animal shelter dog walking', 'Animal Welfare', 2, 'City Animal Shelter', true],
  [24, 'Math tutoring', 'Education & Tutoring', 1.5, 'Live Test School', true],
  [31, 'Holiday toy drive', 'Community Service', 4, 'Community Center', true],
  [45, 'Hospital gift shop', 'Health & Wellness', 2.5, 'Medical City Hospital', true],
  [59, 'Tree planting', 'Environmental', 3.5, 'Trinity River Park', true],
  [73, 'Senior center game night', 'Community Service', 2, 'Sunrise Senior Center', true],
  [88, 'Youth soccer coaching', 'Sports & Coaching', 3, 'Rec Center Fields', true],
]

// Adds the sample entries and a goal, only while the student has no entries,
// so whatever someone changes while testing is never undone (deleting every
// entry brings the samples back on the next sign-in).
async function fillSampleHours() {
  const student = LIVE_TEST_ACCOUNTS.find((a) => a.role === 'student')
  const adviser = LIVE_TEST_ACCOUNTS.find((a) => a.role === 'school')
  const { rows } = await query('SELECT 1 FROM logs WHERE user_id = $1 LIMIT 1', [student.id])
  if (rows.length) return
  for (const [i, [daysAgo, activity, category, hours, place, approved]] of SAMPLE_LOGS.entries()) {
    await query(
      `INSERT INTO logs (id, user_id, date, activity, category, hours, location, org_name, supervisor_name, verification_status, verified_by)
       VALUES ($1, $2, CURRENT_DATE - $3::int, $4, $5, $6, $7, $7, 'Sample Supervisor', $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [`log_live_sample_${i + 1}`, student.id, daysAgo, activity, category, hours, place, approved ? 'approved' : 'pending', approved ? adviser.id : null],
    )
  }
  await query(
    `INSERT INTO goals (id, user_id, label, target, deadline, is_primary, category)
     VALUES ('goal_live_sample', $1, 'School year goal', 40, make_date(EXTRACT(YEAR FROM CURRENT_DATE + interval '5 months')::int, 5, 31), true, NULL)
     ON CONFLICT (id) DO NOTHING`,
    [student.id],
  )
}

// Two admin test accounts (#1702): a test owner, who counts as the main admin
// (server/mainAdmin.js), and a test co-admin with the Support areas. Only the
// real owner can open them, from Admin → Test accounts. Kept apart from the
// five above so the seed script never makes an admin, and never given a
// password anyone knows.
export const LIVE_TEST_ADMINS = [
  { id: 'usr_live_owner', key: 'owner', role: 'admin', name: 'Live Test Owner', email: TEST_OWNER_EMAIL, permissions: null },
  { id: 'usr_live_coadmin', key: 'coadmin', role: 'admin', name: 'Live Test Co-admin', email: TEST_COADMIN_EMAIL, permissions: ['inbox', 'users', 'reviews', 'reports'] },
]
export const LIVE_TEST_ADMIN_EMAILS = LIVE_TEST_ADMINS.map((a) => a.email)

export function liveTestAdminFor(key) {
  return LIVE_TEST_ADMINS.find((a) => a.key === key) || null
}

// Creates the admin test accounts if missing. Changes made to them later
// (permissions, pay rate) are kept.
export async function ensureLiveTestAdmins() {
  for (const a of LIVE_TEST_ADMINS) {
    const hash = await hashPassword(randomBytes(24).toString('base64url'))
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, admin_permissions)
       VALUES ($1, 'admin', $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING`,
      [a.id, a.name, a.email, hash, a.permissions],
    )
  }
}

export function liveTestAccountForRole(role) {
  return LIVE_TEST_ACCOUNTS.find((a) => a.role === role) || null
}

// Creates whatever is missing. With a password it also resets all five to it
// (the seed script); without one, new accounts get a random password nobody
// knows and existing ones keep theirs (the admin card signs in without one).
export async function ensureLiveTestAccounts({ password = null } = {}) {
  // A free club, so it's never payment-locked and needs no invoice.
  await query(
    `INSERT INTO schools (id, name, pin, contact_email, payment_status, plan)
     VALUES ($1, 'Live Test School', 'livetest-2026', 'live-school@test.com', 'unpaid', 'club')
     ON CONFLICT (id) DO NOTHING`,
    [LIVE_TEST_SCHOOL_ID],
  )
  await query(
    `INSERT INTO organizations (id, name, contact_email) VALUES ($1, 'Live Test Organization', 'live-organization@test.com')
     ON CONFLICT (id) DO NOTHING`,
    [LIVE_TEST_ORG_ID],
  )
  // The test school belongs to the test organization, so the organization's
  // features that span its schools (hours, compare, announcements, events,
  // partners) can be tried with real data. Only while it has no organization,
  // so a deliberate change is never undone.
  await query(
    `UPDATE schools SET organization_id = $2 WHERE id = $1 AND organization_id IS NULL`,
    [LIVE_TEST_SCHOOL_ID, LIVE_TEST_ORG_ID],
  )

  const hash = await hashPassword(password || randomBytes(24).toString('base64url'))
  for (const a of LIVE_TEST_ACCOUNTS) {
    const params = [a.id, a.role, a.name, a.email, hash, a.schoolId || null, a.grade || null, a.organizationId || null]
    await query(
      `INSERT INTO users (id, role, name, email, password_hash, school_id, grade, organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (email) DO UPDATE SET role = $2, name = $3, school_id = $6, grade = $7, organization_id = $8
         ${password ? ', password_hash = $5' : ''}`,
      params,
    )
  }

  // School and organization accounts must set up two-step sign-in; give these
  // test ones a long grace period so the password alone signs in.
  await query(
    `UPDATE users SET mfa_required_at = now() + interval '1 year'
      WHERE email = ANY($1) AND role IN ('school', 'school_staff', 'org') AND NOT totp_enabled`,
    [LIVE_TEST_ACCOUNTS.map((a) => a.email)],
  )

  await query(
    `INSERT INTO parent_child_links (parent_id, child_id)
     SELECT p.id, c.id FROM users p, users c WHERE p.email = 'live-parent@test.com' AND c.email = 'live-student@test.com'
     ON CONFLICT DO NOTHING`,
  )

  await fillSampleHours()
}
