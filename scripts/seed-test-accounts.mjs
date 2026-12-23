// Dev-only: creates the test accounts (one per role) in a local database, so
// they exist on this machine and never on the live site. Safe to re-run: it
// resets each account's password and links, and leaves everything else alone.
//
// Refuses to run unless DATABASE_URL points at this machine (localhost) —
// the test accounts share one well-known password.
//
// Usage: npm run seed:test-accounts
import dotenv from 'dotenv'
import { initSchema, query, getPool } from '../server/db.js'
import { hashPassword } from '../server/auth.js'
import { isLocalDatabaseUrl } from '../server/localDb.js'

dotenv.config()

if (!isLocalDatabaseUrl()) {
  console.error('Refusing to seed test accounts: DATABASE_URL is not a database on this machine.')
  console.error('Point DATABASE_URL at a local Postgres (see .env.example) and try again.')
  process.exit(1)
}

const PASSWORD = process.env.TEST_ACCOUNT_PASSWORD || 'Test1234!'
const SCHOOL_ID = 'sch_test_demo'
const ORG_ID = 'org_test_demo'
const CLUB_ID = 'sch_test_full_club'
// A supervisor never has an account: they approve from a one-time link.
// This one is fixed so it can be opened straight away.
const SUPERVISOR_TOKEN = 'test-supervisor-link-0001'

const ACCOUNTS = [
  { id: 'usr_test_student', role: 'student', name: 'Test Student', email: 'student@test.com', schoolId: SCHOOL_ID, grade: '10' },
  { id: 'usr_test_volunteer', role: 'volunteer', name: 'Test Volunteer', email: 'volunteer@test.com' },
  { id: 'usr_test_parent', role: 'parent', name: 'Test Parent', email: 'parent@test.com' },
  { id: 'usr_test_school', role: 'school', name: 'Test School', email: 'school@test.com', schoolId: SCHOOL_ID },
  { id: 'usr_test_org', role: 'org', name: 'Test Organization', email: 'organization@test.com', organizationId: ORG_ID },
  { id: 'usr_test_admin', role: 'admin', name: 'Admin', email: 'admin@test.com' },
  // A co-admin (school helper) inside Demo High School.
  { id: 'usr_test_coadmin', role: 'school_staff', name: 'Test Co-admin', email: 'coadmin@test.com', schoolId: SCHOOL_ID },
  // A student under 13 whose parent approved the account (linked to parent@test.com below).
  { id: 'usr_test_under13', role: 'student', name: 'Test Young Student', email: 'under13@test.com', schoolId: SCHOOL_ID, grade: '7' },
  // The adviser of a free club that is exactly at its 50-student limit.
  { id: 'usr_test_club', role: 'school', name: 'Test Club Adviser', email: 'club@test.com', schoolId: CLUB_ID },
]

await initSchema()

await query(
  // A real school code is lowercase letters then 3–5 digits (PATCH
  // /school/code), and join looks codes up lowercased, so the old 'TEST01'
  // could never be joined. Older local databases are moved over to the new one.
  `INSERT INTO schools (id, name, pin, contact_email, payment_status) VALUES ($1, 'Demo High School', 'demo-1234', 'school@test.com', 'paid')
   ON CONFLICT (id) DO UPDATE SET pin = EXCLUDED.pin WHERE schools.pin = 'TEST01'`,
  [SCHOOL_ID],
)
await query(
  `INSERT INTO schools (id, name, pin, contact_email, payment_status, plan) VALUES ($1, 'Full Test Club', 'fullclub-5050', 'club@test.com', 'unpaid', 'club')
   ON CONFLICT (id) DO UPDATE SET plan = 'club'`,
  [CLUB_ID],
)
await query(
  `INSERT INTO organizations (id, name, contact_email) VALUES ($1, 'Test Organization', 'organization@test.com')
   ON CONFLICT (id) DO NOTHING`,
  [ORG_ID],
)

const hash = await hashPassword(PASSWORD)
for (const a of ACCOUNTS) {
  await query(
    `INSERT INTO users (id, role, name, email, password_hash, school_id, grade, organization_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (email) DO UPDATE SET role = $2, name = $3, password_hash = $5, school_id = $6, grade = $7, organization_id = $8`,
    [a.id, a.role, a.name, a.email, hash, a.schoolId || null, a.grade || null, a.organizationId || null],
  )
}

// Roles that must use two-factor get a far-off enrolment deadline, so they
// sign in locally with the password alone (the app still offers setup).
await query(
  `UPDATE users SET mfa_required_at = now() + interval '10 years'
    WHERE email = ANY($1) AND role IN ('admin', 'school', 'school_staff', 'org') AND NOT totp_enabled`,
  [ACCOUNTS.map((a) => a.email)],
)

// Link the parent to the student. Looked up by email, since an account that
// already existed keeps its original id.
await query(
  `INSERT INTO parent_child_links (parent_id, child_id)
   SELECT p.id, c.id FROM users p, users c WHERE p.email = 'parent@test.com' AND c.email = 'student@test.com'
   ON CONFLICT DO NOTHING`,
)

// Under 13, approved by the parent: what an approved sign-up looks like.
const turns13 = new Date()
turns13.setFullYear(turns13.getFullYear() + 1)
await query(
  `UPDATE users SET under_13 = true, turns_13_on = $2, parental_consent_status = 'approved', parental_consent_at = now(),
          parent_consent_email = 'parent@test.com', parent_consent_token = NULL
    WHERE email = $1`,
  ['under13@test.com', turns13.toISOString().slice(0, 10)],
)
await query(
  `INSERT INTO parent_child_links (parent_id, child_id)
   SELECT p.id, c.id FROM users p, users c WHERE p.email = 'parent@test.com' AND c.email = 'under13@test.com'
   ON CONFLICT DO NOTHING`,
)

// The full club: exactly 50 students (club-student-01@test.com …), no password
// needed for them. Extra ones from an older seed are moved out.
const CLUB_LIMIT = 50
for (let i = 1; i <= CLUB_LIMIT; i += 1) {
  const n = String(i).padStart(2, '0')
  await query(
    `INSERT INTO users (id, role, name, email, school_id, grade) VALUES ($1, 'student', $2, $3, $4, '9')
     ON CONFLICT (email) DO UPDATE SET role = 'student', school_id = $4`,
    [`usr_test_club_s${n}`, `Club Student ${n}`, `club-student-${n}@test.com`, CLUB_ID],
  )
}
await query(
  `UPDATE users SET school_id = NULL WHERE school_id = $1 AND role = 'student' AND email NOT LIKE 'club-student-%@test.com'`,
  [CLUB_ID],
)

// A pending entry for the test student, waiting on a supervisor with no account.
const { rows: [student] } = await query(`SELECT id, name FROM users WHERE email = 'student@test.com'`)
await query(
  `INSERT INTO logs (id, user_id, date, activity, category, hours, location, supervisor_name, supervisor_email, verification_status, verification_token)
   VALUES ('log_test_supervisor', $1, CURRENT_DATE - 1, 'Food bank sorting', 'Community Service', 2, 'Central Food Bank', 'Test Supervisor', 'supervisor@test.com', 'pending', $2)
   ON CONFLICT (id) DO UPDATE SET verification_status = 'pending', verification_token = $2`,
  [student.id, SUPERVISOR_TOKEN],
)
await query(
  `INSERT INTO supervisor_verifications (id, token, status_token, student_user_id, student_name, supervisor_name, supervisor_email, activity, hours, delivery, log_id)
   VALUES ('sv_test_supervisor', $1, $2, $3, $4, 'Test Supervisor', 'supervisor@test.com', 'Food bank sorting', 2, 'voluntrack', 'log_test_supervisor')
   ON CONFLICT (id) DO UPDATE SET status = 'pending', responded_at = NULL, supervisor_signature = NULL`,
  [SUPERVISOR_TOKEN, `${SUPERVISOR_TOKEN}-status`, student.id, student.name],
)

console.log(`Seeded ${ACCOUNTS.length} test accounts (password from TEST_ACCOUNT_PASSWORD, or the default in this file):`)
for (const a of ACCOUNTS) console.log(`  ${a.role.padEnd(12)} ${a.email}`)
console.log(`  full club    Full Test Club (code fullclub-5050), ${CLUB_LIMIT} students: club-student-01…${CLUB_LIMIT}@test.com`)
console.log(`  supervisor   no account: http://localhost:5173/verify-hours?token=${SUPERVISOR_TOKEN}`)
console.log('               (approve or reject it; re-run this script to make it pending again)')
await getPool().end()
