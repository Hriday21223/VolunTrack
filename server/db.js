import pg from 'pg'
import { generateAccountCode, generateReferralCode, uid } from './ids.js'
import { noteDatabaseResult } from './dbDown.js'

const { Pool } = pg

// Single shared pool. DATABASE_URL is required for the server-backed features
// (accounts, school dashboards). When it is unset the server still boots and
// the email-only endpoints keep working, but the data API returns 503.
let pool = null

export function hasDatabase() {
  return Boolean(process.env.DATABASE_URL)
}

// pg already treats sslmode=prefer/require/verify-ca as verify-full, and
// prints a SECURITY WARNING on every start when it sees them (Neon's URLs say
// require). Say verify-full, which is what happens anyway, so the log stays
// quiet. A URL with no sslmode, or sslmode=disable / no-verify, is left alone.
export function pgConnectionString(url) {
  if (!url) return url
  return String(url).replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/i, '$1verify-full')
}

export function getPool() {
  if (!hasDatabase()) return null
  if (!pool) {
    pool = new Pool({
      connectionString: pgConnectionString(process.env.DATABASE_URL),
      // Managed Postgres (Render/Neon/etc.) requires TLS; local dev does not.
      // The certificate is verified so nothing in between can pose as the
      // database. PGSSL=no-verify is an escape hatch for a host with a
      // self-signed certificate. A `sslmode` in DATABASE_URL overrides this
      // (pg treats require as verify-full).
      ssl: process.env.PGSSL === 'disable'
        ? false
        : { rejectUnauthorized: process.env.PGSSL !== 'no-verify' },
    })
    // Managed Postgres (e.g. Neon) closes idle connections; without this
    // listener that surfaces as an unhandled 'error' event that crashes the
    // whole process. A dropped idle client is not fatal — pg-pool discards
    // it and opens a new one on the next query.
    pool.on('error', (err) => {
      console.error('Postgres pool idle client error:', err.message)
    })
    // Transactions take a client straight from the pool; note those too.
    const connect = pool.connect.bind(pool)
    pool.connect = (...args) => {
      if (args.length) return connect(...args)
      return connect().then(
        (client) => { noteDatabaseResult(null); return client },
        (err) => { noteDatabaseResult(err); throw err },
      )
    }
  }
  return pool
}

export async function query(text, params) {
  const p = getPool()
  if (!p) throw new Error('DATABASE_URL is not configured.')
  // Noted for dbDown.js: a connection failure makes 5xx answers a clear 503.
  try {
    const result = await p.query(text, params)
    noteDatabaseResult(null)
    return result
  } catch (err) {
    noteDatabaseResult(err)
    throw err
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schools (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  pin             TEXT UNIQUE NOT NULL,
  contact_email   TEXT,
  payment_status  TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid','unpaid','pending','rejected')),
  payment_notes   TEXT,
  paid_at         TIMESTAMPTZ,
  payment_confirmation_ref TEXT,
  admin_notes     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  role          TEXT NOT NULL CHECK (role IN ('admin','school','school_staff','student','volunteer','parent','org')),
  name          TEXT NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  school_id     TEXT REFERENCES schools(id) ON DELETE SET NULL,
  grade         TEXT,
  sync_pin      TEXT UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS logs (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  activity    TEXT,
  category    TEXT,
  hours       NUMERIC NOT NULL DEFAULT 0,
  notes       TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS goals (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label      TEXT,
  target     NUMERIC NOT NULL DEFAULT 0,
  period     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pdf_uploads (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  school_id     TEXT REFERENCES schools(id) ON DELETE SET NULL,
  filename      TEXT NOT NULL,
  file_data     TEXT NOT NULL,
  file_type     TEXT NOT NULL DEFAULT 'application/pdf',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  notes         TEXT,
  reviewed_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_school_id ON users(school_id);
CREATE INDEX IF NOT EXISTS idx_logs_user_id    ON logs(user_id);
CREATE INDEX IF NOT EXISTS idx_goals_user_id   ON goals(user_id);
CREATE TABLE IF NOT EXISTS public_tasks (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  location        TEXT NOT NULL,
  date            DATE NOT NULL,
  time            TEXT,
  slots_total     INTEGER NOT NULL DEFAULT 1,
  created_by      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  creator_name    TEXT,
  creator_email   TEXT,
   phone           TEXT,
   important_info  TEXT,
   latitude        DECIMAL(10,7),
  longitude       DECIMAL(10,7),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public_task_signups (
  id              TEXT PRIMARY KEY,
  task_id         TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','waitlisted')),
  signed_up_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(task_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_public_tasks_status ON public_tasks(status);
CREATE INDEX IF NOT EXISTS idx_public_signups_task ON public_task_signups(task_id);
CREATE INDEX IF NOT EXISTS idx_public_signups_user ON public_task_signups(user_id);

CREATE TABLE IF NOT EXISTS school_messages (
  id          TEXT PRIMARY KEY,
  school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  sender_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_name TEXT,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_messages_school ON school_messages(school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_notifications (
  id          TEXT PRIMARY KEY,
  school_id   TEXT REFERENCES schools(id) ON DELETE CASCADE,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supervisor_verifications (
  id               TEXT PRIMARY KEY,
  token            TEXT UNIQUE NOT NULL,
  status_token     TEXT UNIQUE,
  student_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  student_name     TEXT NOT NULL,
  supervisor_name  TEXT,
  supervisor_email TEXT NOT NULL,
  activity         TEXT NOT NULL,
  hours            NUMERIC NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_supervisor_verifications_token ON supervisor_verifications(token);

CREATE TABLE IF NOT EXISTS parent_child_links (
  parent_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  child_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (parent_id, child_id)
);

CREATE INDEX IF NOT EXISTS idx_parent_child_links_child ON parent_child_links(child_id);

-- A parent's "Proud of you" on one of their child's entries (#514): one per
-- parent per entry, so a cheer can't be repeated to spam the child.
CREATE TABLE IF NOT EXISTS log_cheers (
  log_id     TEXT NOT NULL REFERENCES logs(id) ON DELETE CASCADE,
  parent_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (log_id, parent_id)
);

CREATE TABLE IF NOT EXISTS school_invites (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  token         TEXT UNIQUE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','expired','completed')),
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_school_invites_token ON school_invites(token);

CREATE TABLE IF NOT EXISTS organizations (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  contact_email TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS organization_invites (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  token         TEXT UNIQUE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','expired','completed')),
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organization_invites_token ON organization_invites(token);

-- A contact-form submission and every reply in its thread (admin outbound,
-- visitor inbound via the Resend webhook) share one thread_id, so the whole
-- conversation can be displayed and matched against incoming replies.
CREATE TABLE IF NOT EXISTS contact_messages (
  id          TEXT PRIMARY KEY,
  thread_id   TEXT NOT NULL,
  direction   TEXT NOT NULL CHECK (direction IN ('inbound','outbound')),
  name        TEXT,
  email       TEXT NOT NULL,
  subject     TEXT,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_thread ON contact_messages(thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_contact_messages_email ON contact_messages(email);

-- One row per run of the live-site test robot (#315,
-- scripts/live-check.mjs). Admin-only: never served on the public /status.
CREATE TABLE IF NOT EXISTS live_check_runs (
  id        TEXT PRIMARY KEY,
  ran_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ok        BOOLEAN NOT NULL,
  results   JSONB NOT NULL,
  run_url   TEXT
);
CREATE INDEX IF NOT EXISTS idx_live_check_runs_ran_at ON live_check_runs(ran_at DESC);

-- App reviews (rating + optional comment), prompted after a user's first
-- logged hour. Submitted by both server-backed and client-only (no
-- account) users, so name/email are nullable.
CREATE TABLE IF NOT EXISTS reviews (
  id                        TEXT PRIMARY KEY,
  rating                    INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment                   TEXT,
  name                      TEXT,
  email                     TEXT,
  role                      TEXT,
  user_id                   TEXT,
  approved                  BOOLEAN NOT NULL DEFAULT false,
  pending_consent_choice    TEXT CHECK (pending_consent_choice IN ('yes','no')),
  consent_choice            TEXT CHECK (consent_choice IN ('yes','no')),
  consent_pin_hash          TEXT,
  consent_pin_expires_at    TIMESTAMPTZ,
  consent_pin_attempts      INTEGER NOT NULL DEFAULT 0,
  publish_at                TIMESTAMPTZ,
  expires_at                TIMESTAMPTZ,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The 6-digit code emailed to prove a sign-up owns its address (#310). One
-- row per address; a new code replaces the old one, and the row is deleted
-- when the account is created.
CREATE TABLE IF NOT EXISTS signup_codes (
  email       TEXT PRIMARY KEY,
  code_hash   TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
`

// Idempotent: safe to run on every boot. Creates tables if missing.
// The two tables that carry a customer account_code, and the tag that goes in
// the middle of the code so an admin can tell from a bank reference alone what
// kind of account paid. Used to build SQL below — a fixed map, never user input.
const ACCOUNT_CODE_TABLES = { schools: 'SCH', organizations: 'ORG' }

// An unused account code for `table`. Pre-checks for a collision the same way
// server/routes/school.js pre-checks a school pin; the UNIQUE index on the
// column is the actual guarantee.
export async function nextAccountCode(table) {
  const kind = ACCOUNT_CODE_TABLES[table]
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateAccountCode(kind)
    const { rows } = await query(`SELECT 1 FROM ${table} WHERE account_code = $1`, [code])
    if (rows.length === 0) return code
  }
  return generateAccountCode(kind)
}

// Give every pre-existing row a code. Runs on boot and is idempotent — once a
// row has a code the WHERE clause skips it, so a restart is a no-op.
async function backfillAccountCodes(table) {
  const { rows } = await query(`SELECT id FROM ${table} WHERE account_code IS NULL`)
  for (const row of rows) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const code = await nextAccountCode(table)
        await query(`UPDATE ${table} SET account_code = $1 WHERE id = $2 AND account_code IS NULL`, [code, row.id])
        break
      } catch (error) {
        if (error?.code !== '23505') throw error
      }
    }
  }
}

// A school's shareable referral code. Same shape as backfillAccountCodes: runs
// on boot, skips rows that already have one, and leans on the UNIQUE index
// rather than the pre-check for correctness.
async function backfillReferralCodes(table) {
  const { rows } = await query(`SELECT id, name FROM ${table} WHERE referral_code IS NULL`)
  for (const row of rows) await assignReferralCode(table, row.id, row.name)
}

// Also called at registration: the boot backfill alone left every account
// created since the last restart with no code, so it could not refer anyone
// and "Invite existing customers" skipped it.
export async function assignReferralCode(table, id, name) {
  if (table !== 'schools' && table !== 'organizations') throw new Error('unknown referral table')
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await query(
        `UPDATE ${table} SET referral_code = $1 WHERE id = $2 AND referral_code IS NULL`,
        [generateReferralCode(name), id],
      )
      return
    } catch (error) {
      if (error?.code !== '23505') throw error
    }
  }
}

// Marking an account paid by hand used to leave its invoice open, so the admin
// had to mark the same payment twice. Only settles when exactly one invoice is
// outstanding — with several, which one the money was for is not ours to guess.
export async function settleSingleOpenInvoice(entityType, entityId) {
  const { rows } = await query(
    // Pay-ahead invoices (#1273) are for later periods, each paid on its own.
    `SELECT id, amount FROM invoices WHERE entity_type = $1 AND entity_id = $2 AND status = 'sent' AND NOT pay_ahead`,
    [entityType, entityId],
  )
  if (rows.length !== 1) return null
  const { rowCount } = await query(
    `UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1 AND status = 'sent'`,
    [rows[0].id],
  )
  if (rowCount === 0) return null
  await query(
    `INSERT INTO payment_events (id, entity_type, entity_id, event_type, amount, invoice_id)
     VALUES ($1, $2, $3, 'invoice_paid', $4, $5)`,
    [uid('pev'), entityType, entityId, rows[0].amount, rows[0].id],
  )
  return rows[0].id
}

export async function initSchema() {
  if (!hasDatabase()) return false
  await query(SCHEMA)
  // Migration: add columns that may not exist on older databases
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS phone TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS important_info TEXT`) } catch {}
  // Tokens issued before this moment are refused, so a password change or
  // reset signs every other device out. NULL means no cutoff.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ`) } catch {}
  // The live-check robot's AI-written summary of a failing run (#318).
  try { await query(`ALTER TABLE live_check_runs ADD COLUMN IF NOT EXISTS summary TEXT`) } catch {}
  // Which robot sent the run (#1581): 'site' (scripts/live-check.mjs) or
  // 'app' (the phone-app robot, .github/workflows/app-check.yml). Streaks and
  // alerts are counted per kind, so the two never break each other's.
  try { await query(`ALTER TABLE live_check_runs ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'site'`) } catch {}
  // A sync PIN stops working 15 minutes after it is set (#313).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS sync_pin_expires_at TIMESTAMPTZ`) } catch {}
  // The last TOTP time step accepted, so a code cannot be used twice.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step BIGINT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected'))`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS latitude DECIMAL(10,7)`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS longitude DECIMAL(10,7)`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS payment_notes TEXT`) } catch {}
  // "What did you learn?" (#510). Private to the student: never sent to a parent or school.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS reflection TEXT`) } catch {}
  // Skills a student tagged on an entry (#605, server/skills.js). Private like
  // the reflection; only the portfolio shows totals, and only if they choose.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS skills TEXT[]`) } catch {}
  // Skills a supervisor saw and vouched for when signing off (#1526).
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS endorsed_skills TEXT[]`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS endorsed_skills TEXT[]`) } catch {}
  // What came of it (#1528): { count, unit }, the student's own count.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS impact JSONB`) } catch {}
  // Kind words (#1530): a supervisor's optional note when signing off, and the
  // notes a student chose to show on their portfolio.
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS note TEXT`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS kind_words_shown (
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind      TEXT NOT NULL CHECK (kind IN ('thanks', 'signoff')),
        source_id TEXT NOT NULL,
        shown_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, kind, source_id)
      )
    `)
  } catch (error) { console.error('kind words migration failed:', error.message) }
  // Why the school sent an entry back, or a note with its approval (#591).
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS review_note TEXT`) } catch {}
  // 'club' = free, up to 50 students, never payment-locked; 'school' = paid (#506).
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'school'`) } catch {}
  try { await query(`ALTER TABLE schools ADD CONSTRAINT schools_plan_check CHECK (plan IN ('club','school'))`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS payment_due_date DATE`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS payment_confirmation_ref TEXT`) } catch {}
  // Internal-only note for admins — never exposed to the school (see /info and /admin/list column lists).
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS admin_notes TEXT`) } catch {}
  try { await query(`ALTER TABLE schools DROP CONSTRAINT IF EXISTS schools_payment_status_check`) } catch {}
  try { await query(`ALTER TABLE schools ADD CONSTRAINT schools_payment_status_check CHECK (payment_status IN ('paid','unpaid','pending','rejected'))`) } catch {}
  // Custom per-school price (e.g. "$200" billed "monthly" or "yearly") — set by admin, shown on payment notices.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS price_amount TEXT`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS price_period TEXT`) } catch {}
  try { await query(`ALTER TABLE schools DROP CONSTRAINT IF EXISTS schools_price_period_check`) } catch {}
  try { await query(`ALTER TABLE schools ADD CONSTRAINT schools_price_period_check CHECK (price_period IS NULL OR price_period IN ('monthly','yearly','one_time'))`) } catch {}
  try { await query(`ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS school_id TEXT REFERENCES schools(id) ON DELETE CASCADE`) } catch {}
  // 2FA columns
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // Two-step sign-in by emailed code (#470): the easy option for students,
  // volunteers and parents. Never a second factor for MFA_REQUIRED_ROLES.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_otp_enabled BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // One live emailed code per account. purpose 'login' answers a sign-in;
  // 'enable' proves the inbox works before the option is turned on.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS email_otp_codes (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        purpose    TEXT NOT NULL CHECK (purpose IN ('login', 'enable')),
        code_hash  TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts   INTEGER NOT NULL DEFAULT 0,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS backup_codes TEXT`) } catch {}
  // Picture key (server/pictureKey.js): a bcrypt hash of the picked pictures' order, and its own wrong-try lock.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS picture_key_hash TEXT, ADD COLUMN IF NOT EXISTS picture_key_failed INTEGER NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS picture_key_locked_until TIMESTAMPTZ`) } catch {}
  // The pictures each of the 4 picture key steps shows (server/pictureKey.js); NULL = the old 3 × 3 kind.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS picture_key_sets JSONB`) } catch {}
  // Resetting the picture key with our team's help (server/pictureKeyReset.js).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS picture_reset_pin_hash TEXT, ADD COLUMN IF NOT EXISTS picture_reset_pin_expires_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS picture_reset_pin_tries INTEGER NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS picture_reset_pin_sent_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS picture_reset_token_hash TEXT, ADD COLUMN IF NOT EXISTS picture_reset_token_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS student_email TEXT`) } catch {}
  // When the student was told their waiting link expired (#1512).
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS expired_notified_at TIMESTAMPTZ`) } catch {}
  // `token` approves or rejects and must never leave the supervisor's email.
  // `status_token` is the read-only handle the student's own browser polls,
  // so handing it back to the log's author can't forge an approval.
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS status_token TEXT UNIQUE`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS student_user_id TEXT REFERENCES users(id) ON DELETE SET NULL`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_supervisor_verifications_status_token ON supervisor_verifications(status_token)`) } catch {}

  // Parent portal
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS child_link_code TEXT UNIQUE`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS supervisor_name TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS supervisor_email TEXT`) } catch {}
  try {
    await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'none' CHECK (verification_status IN ('none','pending','approved','rejected'))`)
  } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS verification_token TEXT UNIQUE`) } catch {}

  // Organization details schools require on a verification form, separate
  // from the free-text "location" (where the service happened) — the org's
  // own name/address/phone for their records.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS location TEXT`) } catch {}
  // Hours an organizer logged used to be filed under 'volunteer', which isn't
  // one of the app's categories. Corrected in place; cheap once there are none.
  try { await query(`UPDATE logs SET category = 'Community Service' WHERE category = 'volunteer'`) } catch {}
  // Report and block (App Store guideline 1.2): tasks posted by Volunteer Task
  // Makers are seen by minors, so anyone can report one, block its organizer,
  // and the admin can remove it or stop the organizer posting.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS content_reports (
        id           TEXT PRIMARY KEY,
        reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        task_id      TEXT REFERENCES public_tasks(id) ON DELETE CASCADE,
        reported_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        reason       TEXT NOT NULL,
        details      TEXT,
        status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dismissed','task_removed','poster_suspended')),
        resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        resolved_at  TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_content_reports_open ON content_reports(reporter_id, task_id) WHERE status = 'pending'`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS user_blocks (
        blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (blocker_id, blocked_id)
      )
    `)
  } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS posting_suspended_at TIMESTAMPTZ`) } catch {}
  // Looked up on every supervisor decision and every new verification request;
  // without these each was a scan of the whole table.
  try { await query(`CREATE INDEX IF NOT EXISTS idx_logs_verification_token ON logs(verification_token) WHERE verification_token IS NOT NULL`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_supervisor_verifications_log ON supervisor_verifications(log_id) WHERE log_id IS NOT NULL`) } catch {}
  // Errors from people's browsers and the apps (src/lib/errorReporting.js),
  // grouped by fingerprint so one bug hitting many people is one row with a
  // count. No user identity is stored; see server/routes/clientErrors.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS client_errors (
        fingerprint TEXT PRIMARY KEY,
        message     TEXT NOT NULL,
        stack       TEXT,
        path        TEXT,
        user_agent  TEXT,
        app_version TEXT,
        count       INTEGER NOT NULL DEFAULT 1,
        first_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  // Site insights (#1406, server/routes/siteInsights.js): daily counts of
  // rage/dead clicks, scroll depth, click heat-map cells and AI visitors.
  // No person, address or device is stored; rows go after 90 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS site_insights (
        day    DATE NOT NULL,
        kind   TEXT NOT NULL,
        path   TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        bucket TEXT NOT NULL DEFAULT '',
        count  INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, kind, path, target, bucket)
      )
    `)
  } catch {}
  // Country and browser family for the card's filters (#1406). The key gains
  // both, so rows split by them; existing rows keep '' / 'Other'.
  try {
    await query(`ALTER TABLE site_insights ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT ''`)
    await query(`ALTER TABLE site_insights ADD COLUMN IF NOT EXISTS browser TEXT NOT NULL DEFAULT 'Other'`)
    const { rows } = await query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'site_insights_pkey'`)
    if (!rows[0]?.def?.includes('country')) {
      await query(`ALTER TABLE site_insights DROP CONSTRAINT IF EXISTS site_insights_pkey`)
      await query(`ALTER TABLE site_insights ADD PRIMARY KEY (day, kind, path, target, bucket, country, browser)`)
    }
  } catch (error) { console.error('site_insights columns:', error.message) }
  // "Was this helpful?" on Help answers (server/routes/helpFeedback.js):
  // daily yes/no counts per FAQ answer. No person, address or device.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS help_feedback (
        day       DATE NOT NULL,
        answer_id TEXT NOT NULL,
        helpful   INTEGER NOT NULL DEFAULT 0,
        unhelpful INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, answer_id)
      )
    `)
  } catch {}
  // Waitlist for full tasks (server/routes/school.js, promoteFromWaitlist):
  // 'waitlisted' holds no slot; the earliest one moves to 'pending' when a
  // slot frees up. Re-adding the check is skipped once it allows the value.
  try {
    const { rows } = await query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'public_task_signups_status_check'`)
    if (!rows[0]?.def?.includes('waitlisted')) {
      await query(`ALTER TABLE public_task_signups DROP CONSTRAINT IF EXISTS public_task_signups_status_check`)
      await query(`ALTER TABLE public_task_signups ADD CONSTRAINT public_task_signups_status_check CHECK (status IN ('pending','approved','rejected','waitlisted'))`)
    }
  } catch (error) { console.error('waitlist status migration failed:', error.message) }
  // A volunteer task's category, so Opportunities can be filtered by it.
  // NULL for tasks posted before categories existed.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS category TEXT`) } catch {}
  // QR check-in (server/routes/school.js): a per-task secret the rotating
  // code is derived from, and when each volunteer scanned in and out.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkin_secret TEXT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ`) } catch {}
  // When a school last emailed a student that they're behind on hours
  // (POST /api/school/students/remind), so a student gets at most one a week.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS hours_reminded_at TIMESTAMPTZ`) } catch {}
  // A pending email change (server/routes/auth.js, /email-change/*): one per
  // account, holding a hashed code sent to the new address. Separate from
  // signup_codes so a sign-up and a change for the same address can't collide.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS email_change_codes (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        new_email  TEXT NOT NULL,
        code_hash  TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts   INTEGER NOT NULL DEFAULT 0,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  // A student following an organizer (server/routes/school.js, notifyFollowers):
  // they're emailed when that organizer posts a new task. last_notified_at
  // throttles it to one email per follower per organizer per hour, so a burst
  // of postings (or a repeating task) is one email, not many.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS organizer_follows (
        user_id          TEXT REFERENCES users(id) ON DELETE CASCADE,
        organizer_id     TEXT REFERENCES users(id) ON DELETE CASCADE,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_notified_at TIMESTAMPTZ,
        PRIMARY KEY (user_id, organizer_id)
      )
    `)
  } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_organizer_follows_organizer ON organizer_follows(organizer_id)`) } catch {}
  // Inviting friends to a task (server/routes/school.js, POST
  // /public-tasks/:id/invite). Only a one-way hash of each address is kept —
  // enough to cap invites per task per student and to check, when a friend
  // signs up with invitedBy, that this student really invited them.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_invites (
        task_id    TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        inviter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (task_id, inviter_id, email_hash)
      )
    `)
  } catch {}
  // Who brought this volunteer (shown to the organizer as "came with").
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS invited_by TEXT REFERENCES users(id) ON DELETE SET NULL`) } catch {}
  // A student's rating of a task they volunteered at (PUT /public-tasks/:id/rating
  // in server/routes/school.js): one per student per task, editable. The
  // comment is shown only to the task's organizer, never with the student's
  // name; Opportunities shows the organizer's average once it has 3+ ratings.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_ratings (
        task_id    TEXT REFERENCES public_tasks(id) ON DELETE CASCADE,
        user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
        stars      SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
        comment    TEXT CHECK (comment IS NULL OR char_length(comment) <= 500),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (task_id, user_id)
      )
    `)
  } catch (error) { console.error('task_ratings migration failed:', error.message) }

  // In-app notifications: the bell in the app header (server/notifications.js,
  // server/routes/notifications.js). Kept 90 days, pruned on insert.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind       TEXT NOT NULL,
        title      TEXT NOT NULL,
        body       TEXT,
        link       TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        read_at    TIMESTAMPTZ
      )
    `)
  } catch (error) { console.error('notifications table failed:', error.message) }
  try { await query(`CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC)`) } catch {}

  // Calendar feed: the secret in a user's subscribe-to-my-tasks .ics link
  // (GET /api/school/calendar/:token.ics). Made on first request, replaced by
  // a reset, which kills the old link.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS calendar_token TEXT`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_calendar_token ON users(calendar_token) WHERE calendar_token IS NOT NULL`) } catch {}

  // Volunteer portfolio: an opt-in public page (/p/<slug>) a student can put
  // on a college application. Off by default; the slug is the only key to it
  // and "Get a new link" replaces it. `options` says which parts are shown.
  // See server/routes/portfolio.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS portfolios (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        slug       TEXT NOT NULL UNIQUE,
        enabled    BOOLEAN NOT NULL DEFAULT false,
        options    JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch (error) { console.error('portfolios table failed:', error.message) }
  // Year in review share links (#1005, server/routes/yearShare.js): one per
  // student per year, working for 30 days. Deleting the row (or expires_at
  // passing) turns the public /y/<slug> page off.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS year_shares (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        year       INTEGER NOT NULL,
        slug       TEXT NOT NULL UNIQUE,
        show_name  BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
        PRIMARY KEY (user_id, year)
      )
    `)
  } catch (error) { console.error('year_shares table failed:', error.message) }
  // A parent's OK before an under-13 joins a task (server/routes/school.js,
  // requestParentOk/decideParentOk): the sign-up waits as 'parent_pending'
  // (holds no slot, hidden from the organizer) until a linked parent decides
  // on the Family dashboard or, with no linked parent, the address given for
  // parental consent decides from an emailed link whose 64-hex token is the
  // credential. 'parent_declined' is the parent's no. The token is cleared on
  // the decision, so a link works once. Re-adding the check is skipped once it
  // allows the value, like the waitlist one above.
  try {
    const { rows } = await query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'public_task_signups_status_check'`)
    if (!rows[0]?.def?.includes('parent_pending')) {
      await query(`ALTER TABLE public_task_signups DROP CONSTRAINT IF EXISTS public_task_signups_status_check`)
      await query(`ALTER TABLE public_task_signups ADD CONSTRAINT public_task_signups_status_check CHECK (status IN ('pending','approved','rejected','waitlisted','parent_pending','parent_declined'))`)
    }
  } catch (error) { console.error('parent OK status migration failed:', error.message) }
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_ok_token TEXT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_ok_decided_at TIMESTAMPTZ`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_public_signups_parent_ok_token ON public_task_signups(parent_ok_token) WHERE parent_ok_token IS NOT NULL`) } catch {}

  // "Come back" nudge (server/comeback.js): a student's opt-out, and when they
  // were last nudged — at most one nudge per month-long quiet spell.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS comeback_opt_out BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS comeback_nudged_at TIMESTAMPTZ`) } catch {}
  // VolunTrack's own tips, welcome steps and come-back notices (#1694,
  // server/appNudges.js): which welcome step is next, when the last tip went
  // and which tips they've had, and the last come-back notice.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS nudge_welcome_step INT NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS nudge_tip_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS nudge_tips_seen TEXT[] NOT NULL DEFAULT '{}'`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS nudge_comeback_at TIMESTAMPTZ`) } catch {}
  // Save a task for later (PUT|DELETE /api/school/public-tasks/:id/save,
  // GET /public-tasks/saved). reminded_at stamps the one bell nudge the daily
  // run-reminders job gives a saved task the student hasn't signed up for.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS saved_tasks (
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        task_id     TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        reminded_at TIMESTAMPTZ,
        PRIMARY KEY (user_id, task_id)
      )
    `)
  } catch (error) { console.error('saved_tasks migration failed:', error.message) }
  try { await query(`CREATE INDEX IF NOT EXISTS idx_saved_tasks_task ON saved_tasks(task_id)`) } catch {}
  // Thank-you notes (POST /api/school/public-tasks/:id/thanks): one per task,
  // from its organizer to the volunteers who showed up. task_id is the key, so
  // a second send can't happen even if two clicks race.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_thanks (
        task_id   TEXT PRIMARY KEY REFERENCES public_tasks(id) ON DELETE CASCADE,
        sender_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        message   TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
        sent_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch (error) { console.error('task_thanks migration failed:', error.message) }

  // The language the account picked in the app ('en' | 'es'), sent by
  // PUT /api/auth/me/language so emails (server/emailStrings.js) can follow
  // it. NULL = never told us, which gets English.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS language TEXT`) } catch {}
  // The app's languages: English and Spanish, then Vietnamese and Chinese
  // (#637), then seven more (#834). One step that replaces the check only
  // when it isn't already the full list: the older narrower steps failed on
  // every start once accounts used the newer languages (#1579).
  try {
    const { rows } = await query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'users_language_check' AND conrelid = 'users'::regclass`,
    )
    if (!rows[0] || !rows[0].def.includes("'ja'")) {
      await query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_language_check`)
      await query(`ALTER TABLE users ADD CONSTRAINT users_language_check CHECK (language IS NULL OR language IN ('en','es','vi','zh','hi','ar','pt','fr','bn','ru','ja'))`)
    }
  } catch (error) { console.error('language check migration failed:', error.message) }

  // A student's chosen causes (activity categories) for the "For you" row on
  // Opportunities (server/routes/interests.js).
  // A parent confirmed a K–5 child's entry (#677): recorded beside it, never
  // in place of a school or supervisor approval.
  try { await query('ALTER TABLE logs ADD COLUMN IF NOT EXISTS parent_confirmed_name TEXT') } catch {}
  try { await query('ALTER TABLE logs ADD COLUMN IF NOT EXISTS parent_confirmed_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE logs ADD COLUMN IF NOT EXISTS parent_confirmed_by TEXT') } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS interests TEXT[]`) } catch {}
  // When a student or volunteer is usually free (#672), for Opportunities' filter.
  try { await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS free_times JSONB NOT NULL DEFAULT '{}'::jsonb") } catch {}

  // Task details (#426): an optional minimum age, online tasks (no address,
  // no map, never dropped by the distance radius), and wheelchair access
  // ('yes' | 'no' | 'unknown') with a short note. Validated in routes/school.js.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS min_age SMALLINT`) } catch {}
  // Event kiosk (#668): a one-time 6-digit PIN per approved sign-up (hashed),
  // wrong tries, and how the volunteer checked in.
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS kiosk_pin_hash TEXT`) } catch {}
  // Kiosk on other devices (#1197): the organizer's QR opens the kiosk on a
  // tablet without signing in there. Raising this number closes all of them.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS kiosk_device_version INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS kiosk_pin_fails SMALLINT NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS checkin_method TEXT`) } catch {}
  // The PIN itself, shown only to its volunteer in the app (encrypted when APP_ENCRYPTION_KEY is set).
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS kiosk_pin_enc TEXT`) } catch {}
  // Phone check-in (#668): a 4-digit code shown on the organizer's screen under
  // the volunteer's name for 2 minutes, typed back on the phone.
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS screen_code TEXT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS screen_code_expires_at TIMESTAMPTZ`) } catch {}
  // Minimum stay (#668): leaving earlier sends the hours to the organizer to decide.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS min_stay_minutes SMALLINT`) } catch {}
  // The weeks of one weekly series share an id (#692), so a volunteer can join them all.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS series_id TEXT') } catch {}
  // When the organizer invited their past volunteers to this event (#705); once per event.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS past_invited_at TIMESTAMPTZ') } catch {}
  try { await query('CREATE INDEX IF NOT EXISTS idx_public_tasks_series ON public_tasks(series_id) WHERE series_id IS NOT NULL') } catch {}
  // A check-out PIN the organizer makes for phones (#681): hashed, short-lived.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkout_pin_hash TEXT') } catch {}
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkout_pin_expires_at TIMESTAMPTZ') } catch {}
  // Check-in code (#1597): the same, for checking in without a scan.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkin_pin_hash TEXT') } catch {}
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkin_pin_expires_at TIMESTAMPTZ') } catch {}
  // Shown in the app to the event's approved volunteers on the day (#1607);
  // checking in still needs the code from the organizer's screen.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS checkin_pin TEXT') } catch {}
  // A parent must come with volunteers in 5th grade or younger (#649), and
  // who that parent is, from the sign-up.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS young_need_parent BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_coming_name TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // Online tasks (#1075): the organizer's private meeting link (never in a
  // list; approved volunteers get it from their join page) and the time zone
  // the task's date and time are in, for the join page's countdown.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS meeting_url TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS time_zone TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS wheelchair_accessible TEXT NOT NULL DEFAULT 'unknown'`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS accessibility_note TEXT`) } catch {}

  // Outdoor tasks get a forecast chip (server/routes/weather.js, #435).
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS is_outdoor BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // Ask the organizer (#436, routes/school.js): public Q&A on a task. Only
  // answered, unhidden rows are shown beyond the asker and the organizer.
  try {
    await query(`CREATE TABLE IF NOT EXISTS task_questions (
      id          TEXT PRIMARY KEY,
      task_id     TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
      asker_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question    TEXT NOT NULL,
      answer      TEXT,
      answered_at TIMESTAMPTZ,
      hidden      BOOLEAN NOT NULL DEFAULT false,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
    await query('CREATE INDEX IF NOT EXISTS idx_task_questions_task ON task_questions(task_id, created_at)')
    await query('CREATE INDEX IF NOT EXISTS idx_task_questions_asker ON task_questions(asker_id)')
  } catch (error) { console.error('task_questions migration failed:', error.message) }
  // Day-of details (#438): where to meet and who to call on the day. Only the
  // organizer and approved volunteers ever read them (routes/school.js).
  // late_eta_minutes / late_at: an approved volunteer's "Running late" on the
  // task's day — one per signup, the ETA can be changed.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS meeting_point TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS day_of_contact TEXT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS late_eta_minutes SMALLINT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS late_at TIMESTAMPTZ`) } catch {}
  // Organizer profiles (server/routes/organizerProfile.js, /organizers/:id):
  // a short "About", an optional https website and causes (activity
  // categories), shown to signed-in students on the organizer's page.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_about TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_website TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_causes TEXT[]`) } catch {}
  try { await query(`ALTER TABLE users ADD CONSTRAINT users_organizer_about_len CHECK (organizer_about IS NULL OR char_length(organizer_about) <= 500)`) } catch {}
  // Fuller profile (#1796): a one-line mission, how volunteers should get in
  // touch (server/organizerProfileRules.js CONTACT_PREFS) and a small logo,
  // kept in Postgres like task cover photos. organizer_logo_id is random and
  // changes on every replace, so it doubles as the cache key.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_mission TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_contact_prefs TEXT[]`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_logo BYTEA`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_logo_type TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_logo_id TEXT`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_users_organizer_logo_id ON users(organizer_logo_id) WHERE organizer_logo_id IS NOT NULL`) } catch {}
  // Page extras (#1840, part of #1805; server/organizerExtras.js): a goal bar
  // the Task Maker fills in by hand ({ goal, raised, label }), outside https
  // links for donations / merch / tickets ([{ kind, url }]) and sponsors.
  // VolunTrack never handles money.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_fundraising JSONB`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organizer_support_links JSONB`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS organizer_sponsors (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL CHECK (char_length(name) <= 80),
        url TEXT,
        logo BYTEA,
        logo_type TEXT,
        logo_id TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_organizer_sponsors_user ON organizer_sponsors(user_id, created_at)`)
  } catch (error) { console.error('organizer_sponsors table failed:', error.message) }
  // Co-hosts (#440): up to 3 other Task Makers who help run one task —
  // approve sign-ups, take attendance, verify hours — without being able to
  // edit, cancel or hand it on. canManageTask() in routes/school.js decides.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_cohosts (
        task_id    TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        added_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (task_id, user_id)
      )
    `)
  } catch (error) { console.error('task_cohosts migration failed:', error.message) }
  try { await query(`CREATE INDEX IF NOT EXISTS idx_task_cohosts_user ON task_cohosts(user_id)`) } catch {}
  // Optional extras from #1805 (#1838, server/routes/extras.js), each behind
  // its own feature switch: school quests, daily check-ins, a student's
  // private journal, shoutouts, and adviser-approved event photos.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_quests (
        id           TEXT PRIMARY KEY,
        school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        title        TEXT NOT NULL,
        category     TEXT,
        target_hours NUMERIC(6,1) NOT NULL,
        starts_on    DATE NOT NULL,
        ends_on      DATE NOT NULL,
        created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_school_quests_school ON school_quests(school_id, ends_on)`)
    await query(`
      CREATE TABLE IF NOT EXISTS daily_checkins (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day        DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, day)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS journal_entries (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_journal_entries_user ON journal_entries(user_id, created_at DESC)`)
    await query(`
      CREATE TABLE IF NOT EXISTS shoutouts (
        id         TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sender_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        message    TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_shoutouts_student ON shoutouts(student_id, created_at DESC)`)
    await query(`
      CREATE TABLE IF NOT EXISTS gallery_photos (
        id                   TEXT PRIMARY KEY,
        school_id            TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        task_id              TEXT REFERENCES public_tasks(id) ON DELETE CASCADE,
        uploaded_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
        caption              TEXT,
        image_type           TEXT NOT NULL,
        image_data           BYTEA NOT NULL,
        status               TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
        approved_by          TEXT REFERENCES users(id) ON DELETE SET NULL,
        approved_at          TIMESTAMPTZ,
        removal_requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        removal_note         TEXT,
        removal_requested_at TIMESTAMPTZ,
        created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_gallery_photos_school ON gallery_photos(school_id, status, created_at DESC)`)
  } catch (error) { console.error('extras migration failed:', error.message) }
  // Task cover photos (server/routes/taskPhotos.js): one per task, bytes kept
  // in Postgres like the branding logo — tenant buckets are private, per-school
  // and for proof documents, and organizers often have no school. The id is
  // random and changes on every replace, so it doubles as the cache key in
  // GET /api/task-photos/file/:id. Deleting a task (or its organizer) deletes
  // the photo with it.
  try {
    await query(`CREATE TABLE IF NOT EXISTS public_task_photos (
      id          TEXT PRIMARY KEY,
      task_id     TEXT NOT NULL UNIQUE REFERENCES public_tasks(id) ON DELETE CASCADE,
      mime        TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
      bytes       INTEGER NOT NULL,
      data        BYTEA NOT NULL,
      uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
  } catch (error) { console.error('public_task_photos migration failed:', error.message) }
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS cover_photo_id TEXT`) } catch {}
  // Group sign-ups (#439, server/spots.js): the organizer allows guests per
  // task, and a sign-up then brings 0–3 guests (optional first names), taking
  // 1 + guest_count spots. Guests have no accounts and no hours.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS allow_guests BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // An event an organization posted for its schools (#565): their students
  // are told and see it marked "For your school". Still public like any task.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS guest_count SMALLINT NOT NULL DEFAULT 0`) } catch {}
  // Shifts within an event (#589, server/taskShifts.js): a task's time slots or
  // roles, each with its own spots. A sign-up names one; NULL on a task
  // without shifts.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public_task_shifts (
        id          TEXT PRIMARY KEY,
        task_id     TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        label       TEXT NOT NULL DEFAULT '',
        start_time  TEXT NOT NULL,
        end_time    TEXT NOT NULL,
        slots_total INTEGER NOT NULL CHECK (slots_total BETWEEN 1 AND 1000),
        position    SMALLINT NOT NULL DEFAULT 0
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_public_task_shifts_task ON public_task_shifts(task_id)')
  } catch (error) { console.error('task shifts table migration failed:', error) }
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS shift_id TEXT REFERENCES public_task_shifts(id) ON DELETE SET NULL`) } catch {}
  try { await query('CREATE INDEX IF NOT EXISTS idx_public_signups_shift ON public_task_signups(shift_id)') } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS guest_names TEXT[]`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD CONSTRAINT public_task_signups_guest_count_check CHECK (guest_count BETWEEN 0 AND 3)`) } catch {}

  // Personal goals sync across a student's devices (src/lib/goalSync.js).
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS deadline DATE`) } catch {}
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS is_primary BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // Letter to future you (#1532): sealed until the goal is reached.
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS letter TEXT`) } catch {}
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS letter_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS letter_opened_at TIMESTAMPTZ`) } catch {}
  // Optional cause for a goal (one of src/lib/categories.js); NULL counts every hour.
  try { await query(`ALTER TABLE goals ADD COLUMN IF NOT EXISTS category TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS org_name TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS org_address TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS org_phone TEXT`) } catch {}
  // Drawn signature (base64 PNG data URL from a canvas) — supersedes the
  // typed-name version, which was never anything more than a text string.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS supervisor_signature TEXT`) } catch {}

  // Links a log to the public task it was earned under, when applicable —
  // lets a task's host review/verify a student's self-logged hours by actual
  // task ownership instead of matching free-text activity against task title.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS task_id TEXT REFERENCES public_tasks(id) ON DELETE SET NULL`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_logs_task_id ON logs(task_id)`) } catch {}

  // A school-issued ID card number — distinct from `school_id`, which is an
  // internal FK linking the account to a school record, not something a
  // student would write on a paper verification form.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS student_id_number TEXT`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS log_id TEXT REFERENCES logs(id) ON DELETE SET NULL`) } catch {}
  // Captured on the supervisor's own device when they approve, not by the
  // student beforehand — kept alongside the token so it's available even
  // when the log was never synced (client-only student).
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS supervisor_signature TEXT`) } catch {}

  // 'superseded' = the task organizer resolved this log through the school
  // dashboard while the emailed supervisor link was still pending. The
  // supervisor never answered, so recording their outcome as approved or
  // rejected would be a lie; this marks the link spent so a late click can't
  // silently flip the organizer's decision. See the verify routes in
  // server/routes/school.js and server.js.
  try { await query(`ALTER TABLE supervisor_verifications DROP CONSTRAINT IF EXISTS supervisor_verifications_status_check`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD CONSTRAINT supervisor_verifications_status_check CHECK (status IN ('pending','approved','rejected','superseded','wrong_person','withdrawn'))`) } catch {}
  // Sign-off checks (#1780, server/signoffChecks.js): the signer's typed name,
  // scrambled network fingerprints (request and signing), browser type, what
  // a school may want to look at, the emailed code for links the student
  // sent, a decline reason, and the receipt's withdraw link (hash only).
  for (const col of [
    'request_ip_hash TEXT', 'signer_name TEXT', 'signer_ip_hash TEXT', 'signer_agent TEXT', 'signoff_flags TEXT[]',
    'email_code_hash TEXT', 'email_code_sent_at TIMESTAMPTZ', 'email_code_tries INT NOT NULL DEFAULT 0', 'email_confirmed_at TIMESTAMPTZ',
    'decline_reason TEXT', 'withdraw_token_hash TEXT', 'withdrawn_at TIMESTAMPTZ', 'withdraw_reason TEXT',
  ]) {
    try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS ${col}`) } catch {}
  }
  try { await query(`CREATE INDEX IF NOT EXISTS idx_supervisor_verifications_withdraw ON supervisor_verifications(withdraw_token_hash) WHERE withdraw_token_hash IS NOT NULL`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS signoff_flags TEXT[]`) } catch {}
  // 'wrong_person' (#1514): whoever got the email said it isn't them, or they
  // didn't supervise this. Reminders stop; the entry stays waiting so the
  // student can fix the address and send a new link.

  // Organizations — an entity above schools (e.g. a district or nonprofit
  // running multiple schools/chapters) that can add schools under itself
  // without going through the platform admin. See server/routes/organization.js.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE school_invites ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL`) } catch {}

  // Custom per-organization price and payment due date — same shape as the
  // per-school columns above, set independently by admins.
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS price_amount TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS price_period TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payment_due_date DATE`) } catch {}
  // price_amount is per school when set (#964): the invoice is it times the
  // organization's schools.
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS price_per_school BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // The organization's own profile (#1799, Profile tab): about, website,
  // phone and address, edited by the org account.
  for (const col of ['profile_about TEXT', 'profile_website TEXT', 'profile_phone TEXT', 'profile_address TEXT']) {
    try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS ${col}`) } catch {}
  }
  try { await query(`ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_price_period_check`) } catch {}
  try { await query(`ALTER TABLE organizations ADD CONSTRAINT organizations_price_period_check CHECK (price_period IS NULL OR price_period IN ('monthly','yearly','one_time'))`) } catch {}

  // Internal admin note + manual payment tracking for organizations —
  // same shape as the per-school columns above. Organizations have no
  // self-service payment-confirmation flow (only schools submit a
  // confirmation ref), so there's no 'pending'/'rejected' status here —
  // just a manual paid/unpaid toggle for the admin's own bookkeeping.
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS admin_notes TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS payment_notes TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE organizations DROP CONSTRAINT IF EXISTS organizations_payment_status_check`) } catch {}
  try { await query(`ALTER TABLE organizations ADD CONSTRAINT organizations_payment_status_check CHECK (payment_status IN ('paid','unpaid'))`) } catch {}
  // Permanent billing identifier per customer ("VT-SCH-4F2K9A"/"VT-ORG-…"),
  // quoted on invoices and bank transfers. Deliberately NOT schools.pin — that
  // is the student join code, user-chosen and shared publicly. Existing rows
  // are backfilled below, so the column stays nullable.
  // Optional account code a partnership enquiry can quote on the public
  // contact form. Free text from an unauthenticated form — a hint for the
  // admin, never proof of identity, so nothing is gated on it.
  try { await query(`ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS account_code TEXT`) } catch {}

  // A coupon code the sender says they have. Like account_code it is free text
  // from an unauthenticated form — a hint for the admin, never a claim on a
  // discount. Deliberately NOT validated against the running offer: refusing to
  // accept somebody's message because they mistyped a promo code would be a
  // strange way to treat an incoming partnership enquiry.
  try { await query(`ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS coupon_code TEXT`) } catch {}

  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS account_code TEXT UNIQUE`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS account_code TEXT UNIQUE`) } catch {}
  // A username students and parents may pick to sign in with (#1619), stored
  // lowercase. Parent-made child accounts keep theirs in the email (#1372).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users (username) WHERE username IS NOT NULL`) } catch {}
  try { await backfillAccountCodes('schools') } catch (error) { console.error('school account_code backfill failed:', error) }
  try { await backfillAccountCodes('organizations') } catch (error) { console.error('organization account_code backfill failed:', error) }

  // An account code is printed on invoices and quoted on bank transfers, so it
  // must never change or be cleared once issued — a renamed code would orphan
  // every payment reference already in the wild. Enforced in the database
  // rather than by convention, so no future route (or a hand-run UPDATE) can
  // break it. Assigning a code to a row that has none is still allowed, which
  // is what the backfill above does.
  try {
    await query(`
      CREATE OR REPLACE FUNCTION account_code_is_immutable() RETURNS trigger AS $$
      BEGIN
        IF OLD.account_code IS NOT NULL AND NEW.account_code IS DISTINCT FROM OLD.account_code THEN
          RAISE EXCEPTION 'account_code is immutable (% cannot become %)', OLD.account_code, NEW.account_code;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `)
  } catch (error) { console.error('account_code trigger function failed:', error) }
  for (const table of Object.keys(ACCOUNT_CODE_TABLES)) {
    try { await query(`DROP TRIGGER IF EXISTS ${table}_account_code_immutable ON ${table}`) } catch {}
    try {
      await query(`
        CREATE TRIGGER ${table}_account_code_immutable
        BEFORE UPDATE ON ${table}
        FOR EACH ROW EXECUTE FUNCTION account_code_is_immutable()
      `)
    } catch (error) { console.error(`account_code trigger on ${table} failed:`, error) }
  }

  // Lets notify-organization broadcast a single org (mirrors admin_notifications.school_id).
  try { await query(`ALTER TABLE admin_notifications ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE`) } catch {}

  // Reconcile the role CHECK constraint to the full current role set. This is
  // the single source of truth for widening it — earlier incremental versions
  // ('parent', then 'school_staff') were removed because, once 'org' accounts
  // existed, each older step re-added a narrower list that ADD CONSTRAINT then
  // rejected against those rows, failing every boot with nothing gained. The
  // constraint name is looked up dynamically rather than assumed, then dropped
  // and recreated inside a DO block (atomic — a failed ADD rolls the DROP back
  // too), so this is idempotent across boots.
  try {
    await query(`
      DO $$
      DECLARE cname text;
      BEGIN
        -- Found by the column the constraint actually covers, not by
        -- pattern-matching its text. The old pattern looked for "IN", which
        -- Postgres never stores — it rewrites an IN list as
        -- "role = ANY (ARRAY[...])" — and matched here only because 'admin'
        -- happens to contain those two letters. Rename that role and the
        -- lookup finds nothing, skips the DROP, and the ADD below collides
        -- with the existing name. The identical pattern on public_tasks
        -- ('open'/'closed', no "in" anywhere) did exactly that.
        SELECT c.conname INTO cname
          FROM pg_constraint c
          WHERE c.conrelid = 'users'::regclass AND c.contype = 'c'
            AND EXISTS (
              SELECT 1 FROM unnest(c.conkey) k
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k
               WHERE a.attname = 'role'
            )
          LIMIT 1;
        IF cname IS NOT NULL THEN EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', cname); END IF;
        ALTER TABLE users ADD CONSTRAINT users_role_check
          CHECK (role IN ('admin','school','school_staff','student','volunteer','parent','org'));
      END $$;
    `)
  } catch (error) { console.error('role constraint migration failed:', error) }

  // A posted task used to be immutable: no edit, no close, no cancel. The
  // 'closed' state existed in the original CHECK and nothing could ever set
  // it. Widening to 'cancelled' the same way the role constraint is widened —
  // look the name up, drop and re-add inside one DO block, idempotent across
  // boots. A cancelled task keeps its signups and attendance: people did turn
  // up to the ones that ran, and an organizer cancelling next week's event
  // must not erase last month's record.
  try {
    await query(`
      DO $$
      DECLARE cname text;
      BEGIN
        -- Found by the column it covers, for the reason spelled out on the
        -- users constraint below: the text of a CHECK is not what you think
        -- it is once Postgres has rewritten it.
        SELECT c.conname INTO cname
          FROM pg_constraint c
          WHERE c.conrelid = 'public_tasks'::regclass AND c.contype = 'c'
            AND EXISTS (
              SELECT 1 FROM unnest(c.conkey) k
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k
               WHERE a.attname = 'status'
            )
          LIMIT 1;
        IF cname IS NOT NULL THEN EXECUTE format('ALTER TABLE public_tasks DROP CONSTRAINT %I', cname); END IF;
        ALTER TABLE public_tasks ADD CONSTRAINT public_tasks_status_check
          CHECK (status IN ('open','closed','cancelled'));
      END $$;
    `)
  } catch (error) { console.error('public task status constraint migration failed:', error) }

  // Why it was cancelled, and when — the volunteers are told, so the reason is
  // part of the record rather than something the organizer says once.
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS cancelled_reason TEXT`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ`) } catch {}

  // One row per task whose day-before reminder has gone out, so a cron run
  // that fires twice — or a replay after a failure — cannot mail everyone
  // again. Same shape as parent_digest_sends.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public_task_reminder_sends (
        task_id    TEXT PRIMARY KEY REFERENCES public_tasks(id) ON DELETE CASCADE,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        recipients INTEGER NOT NULL DEFAULT 0
      )
    `)
  } catch (error) { console.error('public task reminder table migration failed:', error) }

  // School leaderboard (#485): a student's opt-in (off until they join), and
  // the school's switch (on unless the school turns it off).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS leaderboard_opt_in BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS leaderboard_enabled BOOLEAN NOT NULL DEFAULT true`) } catch {}

  // Invite a friend (#493, server/routes/invites.js): a student's or
  // volunteer's personal invite code, made the first time they open the card,
  // and who invited an account. Deleting the inviter just forgets the link.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by TEXT REFERENCES users(id) ON DELETE SET NULL`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS users_invited_by_idx ON users (invited_by) WHERE invited_by IS NOT NULL`) } catch {}

  // Monthly progress email (#483, server/monthlyProgress.js): the student's
  // opt-out, and one row per student per month sent so a re-run mails no one twice.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS monthly_progress_opt_out BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS monthly_progress_sends (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        month   TEXT NOT NULL,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, month)
      )
    `)
  } catch (error) { console.error('monthly progress table migration failed:', error) }

  // Invite a whole class (#532): one row per address a school has emailed a
  // join link, so the same student isn't emailed again within a week.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_email_invites (
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        email      TEXT NOT NULL,
        invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (school_id, email)
      )
    `)
  } catch (error) { console.error('school email invites table migration failed:', error) }
  // Volunteer badge (#597): a random code per sign-up, behind the badge's QR.
  try { await query('ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS badge_code TEXT') } catch {}
  try { await query('CREATE UNIQUE INDEX IF NOT EXISTS idx_signups_badge_code ON public_task_signups(badge_code) WHERE badge_code IS NOT NULL') } catch {}
  // Event waivers (#595, server/taskWaivers.js): the organizer's text, and
  // each sign-up's agreement (typed name, version, and a parent's for minors).
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS waiver_text TEXT') } catch {}
  for (const col of [
    'waiver_name TEXT', 'waiver_at TIMESTAMPTZ', 'waiver_version TEXT', 'waiver_minor BOOLEAN NOT NULL DEFAULT false',
    'waiver_parent_name TEXT', 'waiver_parent_email TEXT', 'waiver_parent_token TEXT', 'waiver_parent_at TIMESTAMPTZ',
  ]) {
    try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS ${col}`) } catch {}
  }
  try { await query('CREATE UNIQUE INDEX IF NOT EXISTS idx_signups_waiver_token ON public_task_signups(waiver_parent_token) WHERE waiver_parent_token IS NOT NULL') } catch {}
  // References (#593, server/routes/references.js): a student's request for a
  // written reference, then the reference itself. Only the link token's hash.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS reference_requests (
        id            TEXT PRIMARY KEY,
        user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash    TEXT NOT NULL UNIQUE,
        referee_name  TEXT NOT NULL,
        referee_email TEXT NOT NULL,
        organization  TEXT,
        message       TEXT,
        status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'written', 'declined')),
        text          TEXT,
        referee_title TEXT,
        relationship  TEXT,
        public_ok     BOOLEAN NOT NULL DEFAULT false,
        on_portfolio  BOOLEAN NOT NULL DEFAULT false,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at    TIMESTAMPTZ NOT NULL,
        written_at    TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_reference_requests_user ON reference_requests(user_id)')
  } catch (error) { console.error('reference requests table migration failed:', error) }
  // Goal reached (#607, server/goalReached.js): the first time a student's
  // counted hours met their school's requirement. One row per student per
  // school, so editing an entry down and back up never celebrates twice.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS requirement_completions (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        target     NUMERIC NOT NULL,
        hours      NUMERIC NOT NULL,
        reached_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, school_id)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_requirement_completions_school ON requirement_completions(school_id, reached_at)')
  } catch (error) { console.error('requirement completions table migration failed:', error) }
  // Class roster (#584, server/roster.js): the name and grade a school's
  // roster CSV gave for an address, until that student joins.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_roster_entries (
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        email      TEXT NOT NULL,
        name       TEXT,
        grade      TEXT,
        added_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (school_id, email)
      )
    `)
  } catch (error) { console.error('school roster table migration failed:', error) }
  // Deadline reminders (#533, server/deadlineReminders.js): each stage
  // (30, 14, 3 days before) once per student per deadline.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS deadline_reminder_sends (
        user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        deadline DATE NOT NULL,
        stage    INT  NOT NULL,
        sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, deadline, stage)
      )
    `)
  } catch (error) { console.error('deadline reminder table migration failed:', error) }
  // Group challenge (#531): a shared hour goal for one school, at most one
  // running at a time (ended_at NULL).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_challenges (
        id         TEXT PRIMARY KEY,
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        title      TEXT NOT NULL,
        goal_hours NUMERIC NOT NULL CHECK (goal_hours > 0),
        starts_on  DATE NOT NULL,
        ends_on    DATE NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ended_at   TIMESTAMPTZ
      )
    `)
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS school_challenges_one_running ON school_challenges (school_id) WHERE ended_at IS NULL`)
  } catch (error) { console.error('school challenges table migration failed:', error) }

  // Joining a group challenge, its leaderboard and custom badges (#1500).
  // A student joins each challenge (opt-in) and chooses per challenge whether
  // to be on its leaderboard; an earned badge is copied into school_badges so
  // it stays after the challenge ends.
  try {
    await query(`ALTER TABLE school_challenges ADD COLUMN IF NOT EXISTS badge_name TEXT`)
    await query(`ALTER TABLE school_challenges ADD COLUMN IF NOT EXISTS badge_icon TEXT`)
    await query(`ALTER TABLE school_challenges ADD COLUMN IF NOT EXISTS badge_color TEXT`)
    await query(`ALTER TABLE school_challenges ADD COLUMN IF NOT EXISTS badge_hours NUMERIC`)
    await query(`ALTER TABLE school_challenges ADD COLUMN IF NOT EXISTS leaderboard BOOLEAN NOT NULL DEFAULT false`)
    await query(`
      CREATE TABLE IF NOT EXISTS school_challenge_members (
        challenge_id TEXT NOT NULL REFERENCES school_challenges(id) ON DELETE CASCADE,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        on_board     BOOLEAN NOT NULL DEFAULT false,
        joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (challenge_id, user_id)
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS school_challenge_members_user ON school_challenge_members (user_id)`)
    // The student's personal challenge choice (#1522): { joined, n, start, at }
    // or { off, n, at }, so it is the same on every device.
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS personal_challenge JSONB')
    // Each finished personal challenge's own badge (#1520), saved so the
    // public portfolio can show it and it follows the student to other devices.
    await query(`
      CREATE TABLE IF NOT EXISTS challenge_badges (
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        badge_id  TEXT NOT NULL,
        earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, badge_id)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS school_badges (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        school_id    TEXT REFERENCES schools(id) ON DELETE SET NULL,
        challenge_id TEXT NOT NULL,
        school_name  TEXT,
        title        TEXT NOT NULL,
        name         TEXT NOT NULL,
        icon         TEXT NOT NULL,
        color        TEXT NOT NULL,
        earned_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (user_id, challenge_id)
      )
    `)
  } catch (error) { console.error('school challenge badges migration failed:', error) }

  // New opportunity alerts (#543, server/taskAlerts.js): opt-in, and one row
  // per student per week sent.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS task_alerts_opt_in BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_alert_sends (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        week_start DATE NOT NULL,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, week_start)
      )
    `)
  } catch (error) { console.error('task alert table migration failed:', error) }

  // Signing a certificate on a phone (#548): the settings page shows a QR code
  // for a one-time link; the phone posts the drawn signature here and the
  // settings page picks it up. Only the token's hash is kept. Rows are short-
  // lived and cleared when a new one is made.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS certificate_sign_requests (
        token_hash  TEXT PRIMARY KEY,
        created_by  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        signer_name TEXT,
        tenant_name TEXT,
        signature   TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL,
        signed_at   TIMESTAMPTZ
      )
    `)
  } catch (error) { console.error('certificate sign table migration failed:', error) }

  // Handing a school's or organization's main account to a new person (#550,
  // server/handover.js). Only the token's hash is kept.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS account_handover_invites (
        token_hash      TEXT PRIMARY KEY,
        kind            TEXT NOT NULL CHECK (kind IN ('school','organization')),
        school_id       TEXT REFERENCES schools(id) ON DELETE CASCADE,
        organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        name            TEXT NOT NULL,
        email           TEXT NOT NULL,
        created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_by_role TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at      TIMESTAMPTZ NOT NULL,
        accepted_at     TIMESTAMPTZ
      )
    `)
  } catch (error) { console.error('handover table migration failed:', error) }

  // An adviser's private notes on a student (#567). Kept per school: a
  // student who moves takes none of them to the next school.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS student_notes (
        id          TEXT PRIMARY KEY,
        school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        author_name TEXT,
        body        TEXT NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_student_notes_student ON student_notes(school_id, student_id)`)
  } catch (error) { console.error('student notes table migration failed:', error) }
  // A student's regular weekly shifts (#571, server/routes/shifts.js).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS regular_shifts (
        id               TEXT PRIMARY KEY,
        user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        activity         TEXT NOT NULL,
        category         TEXT,
        org_name         TEXT,
        location         TEXT,
        latitude         DECIMAL(10,7),
        longitude        DECIMAL(10,7),
        supervisor_name  TEXT,
        supervisor_email TEXT,
        weekday          SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        start_time       TEXT NOT NULL,
        end_time         TEXT NOT NULL,
        skipped          JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_regular_shifts_user ON regular_shifts(user_id)`)
  } catch (error) { console.error('regular shifts table migration failed:', error) }
  // Monthly impact email (#573, server/impactEmail.js): who gets it for a
  // school or an organization, each with their own unsubscribe token, and one
  // row per school/org per month so a re-run mails nobody twice.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS impact_report_recipients (
        id              TEXT PRIMARY KEY,
        school_id       TEXT REFERENCES schools(id) ON DELETE CASCADE,
        organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        email           TEXT NOT NULL,
        token           TEXT NOT NULL UNIQUE,
        added_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS impact_report_sends (
        target_kind TEXT NOT NULL,
        target_id   TEXT NOT NULL,
        month       TEXT NOT NULL,
        sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (target_kind, target_id, month)
      )
    `)
  } catch (error) { console.error('impact email tables migration failed:', error) }
  // School vs school challenge (#575, server/orgChallenge.js): one running per
  // organization.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS org_challenges (
        id              TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        title           TEXT NOT NULL,
        metric          TEXT NOT NULL DEFAULT 'total' CHECK (metric IN ('total','per_student')),
        starts_on       DATE NOT NULL,
        ends_on         DATE NOT NULL,
        created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        ended_at        TIMESTAMPTZ
      )
    `)
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS org_challenges_one_running ON org_challenges (organization_id) WHERE ended_at IS NULL`)
  } catch (error) { console.error('org challenges table migration failed:', error) }
  // Requirement templates (#577): an organization's named rule sets
  // ("Middle schools"), each school assigned to at most one. A school's rules
  // resolve own section → template → org default → VolunTrack default.
  // Webhooks (#622, server/webhooks.js). The signing secret is encrypted.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS webhook_endpoints (
        id            TEXT PRIMARY KEY,
        owner_type    TEXT NOT NULL CHECK (owner_type IN ('school', 'organization', 'organizer')),
        owner_id      TEXT NOT NULL,
        url           TEXT NOT NULL,
        events        TEXT[] NOT NULL,
        secret_enc    TEXT NOT NULL,
        active        BOOLEAN NOT NULL DEFAULT true,
        created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        disabled_at   TIMESTAMPTZ,
        failing_since TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_owner ON webhook_endpoints(owner_type, owner_id)')
    await query(`
      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id               TEXT PRIMARY KEY,
        endpoint_id      TEXT NOT NULL REFERENCES webhook_endpoints(id) ON DELETE CASCADE,
        event            TEXT NOT NULL,
        payload          JSONB NOT NULL,
        status           TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'failed')),
        attempts         INTEGER NOT NULL DEFAULT 0,
        last_status_code INTEGER,
        last_error       TEXT,
        next_attempt_at  TIMESTAMPTZ,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        delivered_at     TIMESTAMPTZ
      )
    `)
    await query("CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_due ON webhook_deliveries(next_attempt_at) WHERE status = 'pending'")
    await query('CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint ON webhook_deliveries(endpoint_id, created_at)')
  } catch (error) { console.error('webhook tables migration failed:', error) }
  // Public API keys (#622, server/apiKeys.js). Only a hash of the key is kept.
  // owner_id is a school id, an organization id, or an organizer's user id.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS api_keys (
        id           TEXT PRIMARY KEY,
        owner_type   TEXT NOT NULL CHECK (owner_type IN ('school', 'organization', 'organizer')),
        owner_id     TEXT NOT NULL,
        name         TEXT NOT NULL,
        prefix       TEXT NOT NULL,
        secret_hash  TEXT NOT NULL,
        scopes       TEXT[] NOT NULL,
        mode         TEXT NOT NULL DEFAULT 'live' CHECK (mode IN ('live', 'test')),
        created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ,
        revoked_at   TIMESTAMPTZ,
        UNIQUE (mode, prefix)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_api_keys_owner ON api_keys(owner_type, owner_id)')
  } catch (error) { console.error('api keys table migration failed:', error) }
  // API key usage (#1857, server/apiUsage.js): per key per Chicago day, a total
  // and a count per status code, and the busiest per-key rate-limit window;
  // plus the last few errors (method, path with ids replaced, status). No
  // bodies, query strings, addresses or anything personal. Kept 90 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS api_key_usage (
        key_id TEXT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
        day    DATE NOT NULL,
        total  INTEGER NOT NULL DEFAULT 0,
        codes  JSONB NOT NULL DEFAULT '{}'::jsonb,
        peak   INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (key_id, day)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS api_key_errors (
        id     BIGSERIAL PRIMARY KEY,
        key_id TEXT NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
        at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        method TEXT NOT NULL,
        path   TEXT NOT NULL,
        status INTEGER NOT NULL
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_api_key_errors_key ON api_key_errors(key_id, id DESC)')
  } catch (error) { console.error('api key usage tables migration failed:', error) }
  // Roster sync (#608, server/rosterSync.js). A connection holds an adviser's
  // encrypted Google refresh token; sections are the classes a school imported,
  // and members the emails seen last time, to tell who left.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS roster_oauth_states (
        state      TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS roster_connections (
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider     TEXT NOT NULL CHECK (provider IN ('google')),
        school_id    TEXT REFERENCES schools(id) ON DELETE CASCADE,
        secret_enc   TEXT NOT NULL,
        connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, provider)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS roster_sync_sections (
        school_id      TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        provider       TEXT NOT NULL CHECK (provider IN ('google', 'clever')),
        section_id     TEXT NOT NULL,
        name           TEXT,
        user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
        student_count  INTEGER NOT NULL DEFAULT 0,
        last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (school_id, provider, section_id)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS roster_sync_members (
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        provider   TEXT NOT NULL,
        section_id TEXT NOT NULL,
        email      TEXT NOT NULL,
        PRIMARY KEY (school_id, provider, section_id, email)
      )
    `)
  } catch (error) { console.error('roster sync tables migration failed:', error) }
  // Roster sync from school systems (#1856, server/oneRoster.js, server/classLink.js).
  // roster_source_links maps a OneRoster sourcedId to the account it matched
  // (NULL until that student joins), so the next upload can tell who left even
  // if an email changed. schools.roster_last_sync is the last summary (counts
  // only); classlink_* are the school's ClassLink addresses (no secrets).
  try {
    await query('ALTER TABLE roster_sync_sections DROP CONSTRAINT IF EXISTS roster_sync_sections_provider_check')
    await query("ALTER TABLE roster_sync_sections ADD CONSTRAINT roster_sync_sections_provider_check CHECK (provider IN ('google', 'clever', 'classlink'))")
    await query(`
      CREATE TABLE IF NOT EXISTS roster_source_links (
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        source_id  TEXT NOT NULL,
        email      TEXT NOT NULL,
        user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
        seen_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (school_id, source_id)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_roster_source_links_user ON roster_source_links(school_id, user_id)')
    await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS roster_last_sync JSONB')
    await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS classlink_base_url TEXT')
    await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS classlink_token_url TEXT')
  } catch (error) { console.error('roster source links migration failed:', error) }
  // Organization partner list (#611, server/partners.js).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS org_partners (
        id              TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name            TEXT NOT NULL,
        address         TEXT,
        causes          TEXT[] NOT NULL DEFAULT '{}',
        contact_name    TEXT,
        contact_email   TEXT,
        website         TEXT,
        notes           TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_org_partners_org ON org_partners(organization_id)')
    await query('CREATE INDEX IF NOT EXISTS idx_org_partners_email ON org_partners(contact_email) WHERE contact_email IS NOT NULL')
  } catch (error) { console.error('org partners table migration failed:', error) }
  // Supervisor inbox links (#694): one email's waiting requests, hashed, 30 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS supervisor_inbox_links (
        token_hash  TEXT PRIMARY KEY,
        email       TEXT NOT NULL,
        expires_at  TIMESTAMPTZ NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('DELETE FROM supervisor_inbox_links WHERE expires_at < now()')
  } catch (error) { console.error('supervisor inbox migration failed:', error.message) }
  // Partner sign-off links (#676): hashed, one per partner, 30 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS partner_signoff_links (
        id              TEXT PRIMARY KEY,
        partner_id      TEXT NOT NULL REFERENCES org_partners(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        token_hash      TEXT NOT NULL UNIQUE,
        expires_at      TIMESTAMPTZ NOT NULL,
        created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch (error) { console.error('partner signoff table migration failed:', error) }
  // Whether the partner names count as approved places at all its schools.
  try { await query('ALTER TABLE organizations ADD COLUMN IF NOT EXISTS partners_as_places BOOLEAN NOT NULL DEFAULT false') } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS requirement_templates (
        id              TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name            TEXT NOT NULL,
        requirements    JSONB,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS requirement_template_id TEXT REFERENCES requirement_templates(id) ON DELETE SET NULL`)
  } catch (error) { console.error('requirement templates migration failed:', error) }

  // Weekly adviser email (#527, server/adviserDigest.js): the adviser's
  // opt-out, and one row per adviser per week so a re-run mails no one twice.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS adviser_digest_opt_out BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS adviser_digest_sends (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        week_start DATE NOT NULL,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, week_start)
      )
    `)
  } catch (error) { console.error('adviser digest table migration failed:', error) }

  // Scheduled report emails (#1870, server/scheduledReportsRun.js): the
  // school's choice ({ reports, frequency, weekday }), a co-admin's opt-in,
  // and one row per school, recipient and period so a re-run sends nothing twice.
  try {
    await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS report_schedule JSONB`)
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS scheduled_reports_opt_in BOOLEAN NOT NULL DEFAULT false`)
    await query(`
      CREATE TABLE IF NOT EXISTS scheduled_report_sends (
        school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        period    TEXT NOT NULL,
        sent_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (school_id, user_id, period)
      )
    `)
  } catch (error) { console.error('scheduled reports migration failed:', error) }

  // "New school year" grade moves (#481): one row per run with every change
  // ({ userId, from, to }), so the run can be undone and a second run in the
  // same year is caught.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_grade_rollovers (
        id         TEXT PRIMARY KEY,
        school_id  TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        run_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
        run_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        changes    JSONB NOT NULL,
        undone_at  TIMESTAMPTZ
      )
    `)
  } catch (error) { console.error('grade rollover table migration failed:', error) }

  // After-event nudges (#474): one row per task, stamped when the organizer
  // was asked to mark attendance and when its volunteers were told they can
  // log the hours themselves, so a repeated cron run mails nobody twice.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public_task_attendance_nudges (
        task_id            TEXT PRIMARY KEY REFERENCES public_tasks(id) ON DELETE CASCADE,
        organizer_sent_at  TIMESTAMPTZ,
        volunteers_sent_at TIMESTAMPTZ
      )
    `)
  } catch (error) { console.error('attendance nudge table migration failed:', error) }
  // When a task's volunteers were asked "How was it?" (#606).
  try { await query('ALTER TABLE public_task_attendance_nudges ADD COLUMN IF NOT EXISTS rating_prompt_sent_at TIMESTAMPTZ') } catch {}
  // When the organizer was reminded to sign checked-out hours (#673).
  try { await query('ALTER TABLE public_task_attendance_nudges ADD COLUMN IF NOT EXISTS sign_reminder_sent_at TIMESTAMPTZ') } catch {}

  // Attendance for public-task signups — a volunteer marks present/absent/excused
  // for students approved on a task they posted. See POST /school/public-tasks/:taskId/attendance/:userId.
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS attendance_status TEXT CHECK (attendance_status IN ('present','absent','excused'))`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS attendance_marked_at TIMESTAMPTZ`) } catch {}

  // Reviews now require admin approval before appearing as public
  // testimonials, and record the submitter's role so the site can display
  // "VolunTrack Student" etc. instead of a real name unless they opt in.
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS role TEXT`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS approved BOOLEAN NOT NULL DEFAULT false`) } catch {}

  // Reviewer consent gate (PIN-verified) + admin publish scheduling — a
  // review only becomes approvable once the submitter confirms they want it
  // featured, and once approved it shows only within an admin-chosen
  // [publish_at, expires_at) window rather than indefinitely. See
  // server/routes/reviews.js (/mine/:id/consent, /mine/:id/confirm) and the
  // PATCH /admin/:id/approve schedule params.
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id TEXT`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS pending_consent_choice TEXT CHECK (pending_consent_choice IN ('yes','no'))`) } catch {}
  // An under-13's parent OK by PIN instead of the Approve button (#849): the
  // parent is emailed a 6-digit code the child types in. Hashed with the sign-up id.
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_ok_pin_hash TEXT`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_ok_pin_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS parent_ok_pin_attempts INTEGER NOT NULL DEFAULT 0`) } catch {}
  // The name a reviewer asks to be shown with, held until their emailed code confirms "yes" (#843).
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS pending_name TEXT`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS consent_choice TEXT CHECK (consent_choice IN ('yes','no'))`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS consent_pin_hash TEXT`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS consent_pin_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS consent_pin_attempts INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS publish_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`) } catch {}

  // Admin-issued invoices for schools/organizations, plus a unified
  // payment_events timeline (invoice lifecycle + the existing manual
  // paid/unpaid/rejected status changes) so the admin dashboard can show one
  // history per entity. See server/routes/invoices.js.
  try { await query(`CREATE SEQUENCE IF NOT EXISTS invoice_number_seq`) } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id              TEXT PRIMARY KEY,
        invoice_number  TEXT NOT NULL UNIQUE,
        entity_type     TEXT NOT NULL CHECK (entity_type IN ('school','organization')),
        entity_id       TEXT NOT NULL,
        amount          NUMERIC(10,2) NOT NULL,
        billing_period  TEXT CHECK (billing_period IN ('monthly','yearly','one_time')),
        description     TEXT,
        due_date        DATE,
        status          TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','paid','void')),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        paid_at         TIMESTAMPTZ
      )
    `)
  } catch {}
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS payment_events (
        id          TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('school','organization')),
        entity_id   TEXT NOT NULL,
        event_type  TEXT NOT NULL CHECK (event_type IN (
          'invoice_sent','invoice_paid','invoice_void',
          'status_paid','status_unpaid','status_rejected'
        )),
        amount      NUMERIC(10,2),
        notes       TEXT,
        invoice_id  TEXT REFERENCES invoices(id) ON DELETE SET NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  // Join-offer discount (see server/promo.js). `amount` stays what the customer
  // actually owes, so every existing reader — the paid/unpaid gate, the emails,
  // payment_events — keeps working untouched; `subtotal` is the list price it
  // was taken off. The percentage and label are frozen onto the row rather than
  // read back from site_settings, so editing or ending the offer can never
  // restate an invoice that has already been sent.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2)`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2)`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_label TEXT`) } catch {}
  // The code an invoice was discounted under. This is also the redemption
  // ledger: "how many of the 8 uses are gone" is a COUNT over non-void invoices
  // carrying the code, so voiding a mistaken invoice hands the use back
  // automatically and there is no second counter to drift out of step.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_code TEXT`) } catch {}
  // Which referral credit paid for this invoice's discount, when one did. Set
  // instead of discount_code, never alongside it: an invoice carries the join
  // offer or a referral credit, not both compounded.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS referral_id TEXT`) } catch {}
  // Card payments (#899): how it was paid ('manual' | 'card') and Stripe's checkout id.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_via TEXT`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS card_session_id TEXT`) } catch {}
  // Events for schools and organizations (#995), managed in Admin → Invites.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_events (
        id               TEXT PRIMARY KEY,
        title            TEXT NOT NULL,
        starts_at        TIMESTAMPTZ NOT NULL,
        time_zone        TEXT NOT NULL DEFAULT 'America/Chicago',
        duration_minutes INTEGER NOT NULL DEFAULT 30,
        mode             TEXT NOT NULL CHECK (mode IN ('in_person','online')),
        place            TEXT,
        agenda           TEXT,
        offer_code       TEXT,
        offer_text       TEXT,
        rsvp_url         TEXT,
        published        BOOLEAN NOT NULL DEFAULT true,
        created_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  try { await query('CREATE INDEX IF NOT EXISTS idx_school_events_starts ON school_events(starts_at)') } catch {}
  // Sign-up and check-in in VolunTrack instead of an outside RSVP link (#1071).
  try { await query(`ALTER TABLE school_events ADD COLUMN IF NOT EXISTS signup_in_app BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE school_events ADD COLUMN IF NOT EXISTS join_url TEXT`) } catch {}
  // Who an event is for (#1189): schools (the default, as before) or
  // organizations, each with its own admin tab, page wording and slides.
  try { await query(`ALTER TABLE school_events ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'schools' CHECK (audience IN ('schools','orgs'))`) } catch {}
  // One row per person signed up. The ticket (in the QR code) and the PIN
  // (typed at the door when someone is found by name) are stored hashed;
  // each is emailed once. Rows go 90 days after the event (pruneEventRegistrations).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_event_registrations (
        id              TEXT PRIMARY KEY,
        event_id        TEXT NOT NULL REFERENCES school_events(id) ON DELETE CASCADE,
        name            TEXT NOT NULL,
        email           TEXT NOT NULL,
        organization    TEXT,
        role            TEXT,
        ticket_hash     TEXT NOT NULL UNIQUE,
        pin_hash        TEXT NOT NULL,
        pin_fails       SMALLINT NOT NULL DEFAULT 0,
        pin_locked_until TIMESTAMPTZ,
        checked_in_at   TIMESTAMPTZ,
        checked_in_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        checked_in_how  TEXT CHECK (checked_in_how IN ('qr', 'pin')),
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (event_id, email)
      )
    `)
  } catch (error) { console.error('school_event_registrations failed:', error.message) }
  try { await query('CREATE INDEX IF NOT EXISTS idx_school_event_regs_event ON school_event_registrations(event_id)') } catch {}
  // The language they signed up in, so their emails follow it (#1851).
  try { await query('ALTER TABLE school_event_registrations ADD COLUMN IF NOT EXISTS language TEXT') } catch {}
  // A spot limit and a waitlist (#1081). capacity NULL = no limit.
  try { await query(`ALTER TABLE school_events ADD COLUMN IF NOT EXISTS capacity INTEGER`) } catch {}
  try { await query(`ALTER TABLE school_event_registrations ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'waitlisted'))`) } catch {}
  // Online events: joining from the personal join page counts as attending (#1073).
  try {
    await query(`ALTER TABLE school_event_registrations DROP CONSTRAINT IF EXISTS school_event_registrations_checked_in_how_check`)
    await query(`ALTER TABLE school_event_registrations ADD CONSTRAINT school_event_registrations_checked_in_how_check CHECK (checked_in_how IN ('qr', 'pin', 'join'))`)
  } catch (error) { console.error('checked_in_how constraint failed:', error.message) }
  // The customer's own purchase order number. A school's accounts-payable
  // office matches an invoice to the PO it approved, and often will not pay
  // one that doesn't quote it.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS po_number TEXT`) } catch {}
  // Fee lines and tax (#968): { priceTotal, fees: [{ label, amount }], taxPercent,
  // taxAmount }. NULL on an invoice with neither; amount stays the total owed.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS charges JSONB`) } catch {}
  // Paying ahead (#1273): the period an invoice covers, and whether the
  // customer made it by paying ahead (one invoice per period).
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_start DATE`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS period_end DATE`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS pay_ahead BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // One pay-ahead order's invoices share this (#1477), so cancelling one can take the discount off the rest.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS pay_ahead_batch TEXT`) } catch {}
  // Invoice reminders (#1269): each one sent, noted on the invoice; off per customer.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS invoice_reminders (
        invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        stage TEXT NOT NULL CHECK (stage IN ('before', 'due', 'after')),
        sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        sent_to TEXT,
        status TEXT NOT NULL DEFAULT 'sending',
        PRIMARY KEY (invoice_id, stage)
      )`)
  } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS invoice_reminders_off BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS invoice_reminders_off BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // Unsubscribed from marketing emails (referral invites, bulk emails), #1641.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS marketing_opt_out_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS marketing_opt_out_at TIMESTAMPTZ`) } catch {}
  // Pay-ahead time limit (#1320, server/payAheadDeadline.js).
  // Payment pending at the bank (#1320): the account keeps working meanwhile.
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_pending_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS pending_alerted_at TIMESTAMPTZ`) } catch {}
  // The day and time the customer says they paid (#1320).
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_paid_on DATE`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_paid_time TEXT`) } catch {}
  try { await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_warned_at TIMESTAMPTZ`) } catch {}
  for (const t of ['schools', 'organizations']) {
    try { await query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS lock_reason TEXT`) } catch {}
    try { await query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS lock_invoices TEXT`) } catch {}
    // The invoice whose pending payment unlocked a locked account, if one did.
    try { await query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS unlocked_for_pending TEXT`) } catch {}
  }
  // "I've paid" with a bank confirmation number (#1312), and whether the admin
  // lets an account pay several invoices in one payment.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS pay_together BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS pay_together BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try {
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_ref TEXT`)
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ`)
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claimed_by TEXT`)
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_batch TEXT`)
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_rejected_at TIMESTAMPTZ`)
    await query(`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS claim_reject_note TEXT`)
    // The payment history notes each "I've paid" and each one that couldn't be matched.
    await query(`ALTER TABLE payment_events DROP CONSTRAINT IF EXISTS payment_events_event_type_check`)
    await query(`ALTER TABLE payment_events ADD CONSTRAINT payment_events_event_type_check CHECK (event_type IN (
      'invoice_sent','invoice_paid','invoice_void','invoice_claimed','invoice_claim_rejected','invoice_pending',
      'refund_started','refund_confirmed','refund_sent','refund_withdrawn',
      'status_paid','status_unpaid','status_rejected'))`)
  } catch (e) { console.error('invoice claim columns failed:', e.message) }
  // Cancelling a plan with a refund (#1331): the admin starts it, the
  // customer confirms from an emailed link (only its sha256 is kept), and the
  // admin marks it sent. `lines` freezes how the refund was worked out.
  try {
    await query(`CREATE SEQUENCE IF NOT EXISTS refund_number_seq`)
    await query(`
      CREATE TABLE IF NOT EXISTS refund_requests (
        id              TEXT PRIMARY KEY,
        refund_number   TEXT NOT NULL UNIQUE,
        entity_type     TEXT NOT NULL CHECK (entity_type IN ('school','organization')),
        entity_id       TEXT NOT NULL,
        cancel_on       DATE NOT NULL,
        amount          NUMERIC(10,2) NOT NULL,
        lines           JSONB NOT NULL DEFAULT '[]',
        status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','refunded','withdrawn')),
        token_hash      TEXT,
        created_by      TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at      TIMESTAMPTZ NOT NULL,
        confirmed_at    TIMESTAMPTZ,
        refunded_at     TIMESTAMPTZ,
        refund_note     TEXT,
        withdrawn_at    TIMESTAMPTZ
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS refund_requests_entity ON refund_requests (entity_type, entity_id, created_at DESC)`)
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_token ON refund_requests (token_hash) WHERE token_hash IS NOT NULL`)
  } catch (e) { console.error('refund_requests failed:', e.message) }
  // Bulk email to chosen schools and organizations (#1272): one email each.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_bulk_emails (
        id TEXT PRIMARY KEY,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        sent_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        total INT NOT NULL DEFAULT 0,
        sent INT NOT NULL DEFAULT 0,
        failed INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
  } catch {}

  // Referral programme (see server/routes/referral.js). Every school/org gets a
  // shareable code; a new customer that quotes one creates a `referrals` row.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE`) } catch {}
  try { await backfillReferralCodes('schools') } catch (error) { console.error('school referral_code backfill failed:', error) }
  try { await backfillReferralCodes('organizations') } catch (error) { console.error('organization referral_code backfill failed:', error) }

  // One row per referred customer. `percent_off` is frozen at the moment the
  // referral is recorded, for the same reason invoices freeze their discount:
  // editing the offer later must not restate what somebody was already
  // promised. Lifecycle is pending -> earned (the referred customer has been
  // invoiced, so the reward is real) -> redeemed (applied to the referrer's own
  // invoice); 'void' is the escape hatch for a referral entered in error.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS referrals (
        id                  TEXT PRIMARY KEY,
        code                TEXT NOT NULL,
        referrer_type       TEXT NOT NULL CHECK (referrer_type IN ('school','organization')),
        referrer_id         TEXT NOT NULL,
        referred_type       TEXT NOT NULL CHECK (referred_type IN ('school','organization')),
        referred_id         TEXT NOT NULL,
        percent_off         NUMERIC(5,2) NOT NULL,
        status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','earned','redeemed','void')),
        earned_at           TIMESTAMPTZ,
        redeemed_invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (referred_type, referred_id)
      )
    `)
  } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_type, referrer_id, status)`) } catch {}

  // When each customer was last sent the invite email, so a second blast can
  // skip anyone already contacted rather than mailing them twice.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS referral_invite_sends (
        entity_type TEXT NOT NULL CHECK (entity_type IN ('school','organization')),
        entity_id   TEXT NOT NULL,
        sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (entity_type, entity_id)
      )
    `)
  } catch {}
  // Admin announcements, e.g. planned downtime (#290). Each picks any of five
  // audiences, shows as a banner on their dashboards until show_until (or
  // until the admin ends it), and is emailed once when sent — in the
  // background, so emails_sent climbs toward emails_total. Separate from
  // admin_notifications, which are payment notices.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id             TEXT PRIMARY KEY,
        title          TEXT NOT NULL,
        message        TEXT NOT NULL,
        to_schools     BOOLEAN NOT NULL DEFAULT false,
        to_orgs        BOOLEAN NOT NULL DEFAULT false,
        to_students    BOOLEAN NOT NULL DEFAULT false,
        to_parents     BOOLEAN NOT NULL DEFAULT false,
        to_volunteers  BOOLEAN NOT NULL DEFAULT false,
        show_until     TIMESTAMPTZ NOT NULL,
        ended_at       TIMESTAMPTZ,
        emails_total   INTEGER NOT NULL DEFAULT 0,
        emails_sent    INTEGER NOT NULL DEFAULT 0,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (to_schools OR to_orgs OR to_students OR to_parents OR to_volunteers)
      )
    `)
  } catch {}
  // An organization's own announcement to its schools (#557). NULL for the
  // VolunTrack admin's, which reach everyone in their audience.
  try { await query(`ALTER TABLE announcements ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE`) } catch {}
  // Scheduled announcements (#1237): send_at NULL = went out when made. The
  // banner shows from send_at; emails_started_at is claimed by the one run
  // that emails it.
  try { await query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS send_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE announcements ADD COLUMN IF NOT EXISTS emails_started_at TIMESTAMPTZ') } catch {}

  // One-time codes the admin hands a school or organization so it can
  // register (server/registrationCodes.js, #287). Only a hash is kept: the
  // code is shown once at creation, so a database leak can't be redeemed.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS registration_codes (
        id              TEXT PRIMARY KEY,
        kind            TEXT NOT NULL CHECK (kind IN ('school','organization')),
        code_hash       TEXT UNIQUE NOT NULL,
        code_hint       TEXT NOT NULL,
        label           TEXT,
        status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','used','revoked')),
        expires_at      TIMESTAMPTZ NOT NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        used_at         TIMESTAMPTZ,
        used_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
      )
    `)
  } catch {}

  try { await query(`CREATE INDEX IF NOT EXISTS idx_invoices_discount_code ON invoices(discount_code) WHERE discount_code IS NOT NULL`) } catch {}

  try { await query(`CREATE INDEX IF NOT EXISTS idx_payment_events_entity ON payment_events(entity_type, entity_id, created_at DESC)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_invoices_entity ON invoices(entity_type, entity_id, created_at DESC)`) } catch {}

  // Small admin-editable key/value store for site-wide content, e.g. the
  // "office hours" block shown on the public Contact page. See
  // server/routes/settings.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS site_settings (
        key         TEXT PRIMARY KEY,
        value       TEXT NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Real, shared incident history for the public /status page and the
  // Admin Incidents tab — replaces a previous per-browser localStorage
  // implementation. See server/routes/status.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS incidents (
        id           TEXT PRIMARY KEY,
        service      TEXT NOT NULL,
        detail       TEXT,
        status       TEXT NOT NULL DEFAULT 'detected',
        source       TEXT NOT NULL DEFAULT 'auto',
        detected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        resolved_at  TIMESTAMPTZ
      )
    `)
  } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_incidents_detected ON incidents(detected_at DESC)`) } catch {}
  try { await query(`ALTER TABLE incidents ADD COLUMN IF NOT EXISTS issue_url TEXT`) } catch {}
  // Automatic incidents start private (#940): only admins see them until one
  // makes them public, which is when subscribers are emailed. Rows from before
  // this stay public (the default), as they already were.
  try { await query(`ALTER TABLE incidents ADD COLUMN IF NOT EXISTS published BOOLEAN NOT NULL DEFAULT true`) } catch {}
  try { await query(`ALTER TABLE incidents ADD COLUMN IF NOT EXISTS subscribers_notified_at TIMESTAMPTZ`) } catch {}
  // /api/status/health auto-logs a 'Database' incident, and concurrent health
  // checks used to race between its SELECT and its INSERT, opening duplicate
  // incidents and double-sending the notification email. This index makes
  // "one open auto incident per service" a database rule so the INSERT's
  // ON CONFLICT DO NOTHING can settle the race. Admin- and GitHub-sourced
  // incidents are deliberately out of scope — they are created deliberately.
  try {
    await query(`
      UPDATE incidents SET status = 'resolved', resolved_at = COALESCE(resolved_at, now())
       WHERE status = 'detected' AND source = 'auto'
         AND id NOT IN (
           SELECT DISTINCT ON (service) id FROM incidents
            WHERE status = 'detected' AND source = 'auto'
            ORDER BY service, detected_at DESC
         )
    `)
  } catch {}
  try {
    await query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_incidents_one_open_auto
        ON incidents (service) WHERE status = 'detected' AND source = 'auto'
    `)
  } catch {}

  // Visitors who opt in on /status to get emailed when an incident is
  // logged. Double opt-in (confirmed starts false) so this can't be used to
  // spam-subscribe someone else's address; the same token both confirms and
  // later unsubscribes. See server/routes/status.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS status_subscribers (
        id           TEXT PRIMARY KEY,
        email        TEXT NOT NULL UNIQUE,
        token        TEXT NOT NULL UNIQUE,
        confirmed    BOOLEAN NOT NULL DEFAULT false,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  try { await query('ALTER TABLE status_subscribers ADD COLUMN IF NOT EXISTS language TEXT') } catch {} // #1851

  // Parent weekly progress digest — opt-out flag + unguessable unsubscribe
  // token (lazily filled the first time a digest is sent for that parent),
  // mirroring the status_subscribers opt-out pattern. See server/digest.js.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_digest_opt_out BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // A parent who turned off check-in / check-out notices (#691).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS attendance_alerts_opt_out BOOLEAN NOT NULL DEFAULT false') } catch {}
  // Which child alerts a parent turned off (#1794, server/parentAlertPrefs.js).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_alert_prefs JSONB NOT NULL DEFAULT '{}'::jsonb`) } catch {}
  // Under-13 self sign-up: the account stays locked ('pending') until the
  // parent or guardian named at sign-up approves it from an emailed link.
  // NULL status means no consent step applies (13+, or an account a school
  // created). See server/routes/parentConsent.js.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS under_13 BOOLEAN`) } catch {}
  // For an under-13 student only: the day they turn 13 (#1103). Until then their
  // parent link can't be removed (routes/parent.js under13Lock).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS turns_13_on DATE`) } catch {}
  // Reviews by a friend or family member of the founder are labelled so on the
  // home page (Dec 22, 2026, the FTC's rule on insider reviews).
  try { await query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS insider BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // "Stop renewing" (Dec 22, 2026): a customer can say it won't renew, as easily as it signed up.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS renewal_stopped_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE organizations ADD COLUMN IF NOT EXISTS renewal_stopped_at TIMESTAMPTZ') } catch {}
  // The school's own email for students' questions (Dec 21, 2026): emails we
  // send its students reply to it and tell them to write there, not to us.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS student_contact_email TEXT`) } catch {}
  // Gmail aliases (Dec 21, 2026): one inbox has endless addresses (dots and
  // "+anything" don't count, googlemail.com = gmail.com). email_key() is the
  // real inbox, the same rule as emailKey() in server/requirements.js, so one
  // inbox can't make a second account. Indexed for the sign-up checks.
  try {
    await query(`CREATE OR REPLACE FUNCTION email_key(e TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $fn$
      SELECT CASE
        WHEN position('@' IN lower(trim(e))) < 2 THEN lower(trim(e))
        WHEN split_part(lower(trim(e)), '@', 2) IN ('gmail.com', 'googlemail.com')
          THEN replace(split_part(split_part(lower(trim(e)), '@', 1), '+', 1), '.', '') || '@gmail.com'
        ELSE split_part(split_part(lower(trim(e)), '@', 1), '+', 1) || '@' || split_part(lower(trim(e)), '@', 2)
      END $fn$`)
    await query('CREATE INDEX IF NOT EXISTS idx_users_email_key ON users (email_key(email))')
  } catch (error) { console.error('email_key setup failed:', error.message) }
  // Wrong kind of account (Dec 21, 2026): when it was switched, so it happens once.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS account_type_changed_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parental_consent_status TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_email TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_token TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_requested_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_sent_at TIMESTAMPTZ`) } catch {}
  // Lifecycle emails (#1404): the unfinished sign-up reminder reads what kind
  // of sign-up a code was for and whether it may be reminded (never someone
  // who said they're under 13); a school is sent one getting-started email.
  try { await query(`ALTER TABLE signup_codes ADD COLUMN IF NOT EXISTS kind TEXT`) } catch {}
  try { await query(`ALTER TABLE signup_codes ADD COLUMN IF NOT EXISTS language TEXT`) } catch {}
  try { await query(`ALTER TABLE signup_codes ADD COLUMN IF NOT EXISTS nudge_ok BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE signup_codes ADD COLUMN IF NOT EXISTS nudged_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS getting_started_sent_at TIMESTAMPTZ`) } catch {}
  // Reminders sent to a parent who hasn't answered yet (#1402).
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_consent_reminders INTEGER NOT NULL DEFAULT 0`) } catch {}
  // A parent account made when an under-13 sign-up is approved (#1097): it
  // starts with an emailed temporary password that must be changed at the
  // first sign-in, and stops working after temp_password_expires_at.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS temp_password_expires_at TIMESTAMPTZ`) } catch {}
  // Replaced by a one-time set-up link (#1099); the two columns above are no longer used.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS setup_token_hash TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS setup_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS parental_consent_at TIMESTAMPTZ`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_parent_consent_token ON users(parent_consent_token) WHERE parent_consent_token IS NOT NULL`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS digest_unsub_token TEXT UNIQUE`) } catch {}

  // One row per (parent, week) once that week's digest has been attempted —
  // makes the cron endpoint and the admin manual trigger idempotent and safe
  // to re-run. email_ok: NULL while a send is in flight, true on success,
  // false on a failed send that a later run should retry.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS parent_digest_sends (
        parent_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        week_start DATE NOT NULL,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        email_ok   BOOLEAN,
        PRIMARY KEY (parent_id, week_start)
      )
    `)
  } catch {}

  // ---------------------------------------------------------------------
  // School SSO (OIDC). A school configures a connection to its own IdP
  // (Google Workspace / Microsoft Entra / generic OIDC) and its students sign
  // in there instead of with a VolunTrack password. See server/routes/authSso.js.
  // ---------------------------------------------------------------------

  // SSO users have no password, so password_hash can no longer be NOT NULL.
  // Every read path already tolerates a null hash (verifyPassword returns
  // false for a falsy hash), so this only relaxes the write path.
  try { await query(`ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL`) } catch {}

  try {
    await query(`
      CREATE TABLE IF NOT EXISTS sso_connections (
        id                     TEXT PRIMARY KEY,
        school_id              TEXT REFERENCES schools(id) ON DELETE CASCADE,
        organization_id        TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        provider               TEXT NOT NULL DEFAULT 'oidc'
                                 CHECK (provider IN ('google','microsoft','oidc')),
        display_name           TEXT NOT NULL,
        oidc_issuer            TEXT NOT NULL,
        oidc_client_id         TEXT NOT NULL,
        oidc_client_secret_enc TEXT NOT NULL,
        default_role           TEXT NOT NULL DEFAULT 'student'
                                 CHECK (default_role IN ('student','school_staff')),
        jit_enabled            BOOLEAN NOT NULL DEFAULT true,
        enabled                BOOLEAN NOT NULL DEFAULT false,
        last_test_at           TIMESTAMPTZ,
        last_test_ok           BOOLEAN,
        last_test_error        TEXT,
        created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Email domains a connection may provision accounts for. proof_method
  // records how ownership was established: Google's `hd` and Entra's `tid`
  // claims are issued by the IdP for domains/tenants it controls, so they are
  // proof on their own; generic OIDC has no equivalent and falls back to a
  // DNS TXT record. UNIQUE(domain) stops two tenants claiming the same one.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS sso_email_domains (
        id            TEXT PRIMARY KEY,
        connection_id TEXT NOT NULL REFERENCES sso_connections(id) ON DELETE CASCADE,
        domain        TEXT NOT NULL,
        proof_method  TEXT NOT NULL DEFAULT 'dns_txt'
                        CHECK (proof_method IN ('google_hd','entra_tid','dns_txt')),
        verify_token  TEXT,
        verified_at   TIMESTAMPTZ,
        UNIQUE (domain)
      )
    `)
  } catch {}

  // In-flight authorization requests, keyed by the OIDC `state`. This lives in
  // Postgres rather than process memory because the backend sleeps on Render's
  // free tier — a restart between /start and /callback would otherwise drop
  // every login in flight with an unexplained "invalid state" error.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS sso_auth_states (
        state         TEXT PRIMARY KEY,
        connection_id TEXT NOT NULL REFERENCES sso_connections(id) ON DELETE CASCADE,
        code_verifier TEXT NOT NULL,
        nonce         TEXT NOT NULL,
        return_to     TEXT,
        -- 'login' is a real sign-in; 'test' is a school admin verifying a
        -- connection before enabling it, which also auto-verifies their email
        -- domain from the resulting ID token.
        purpose       TEXT NOT NULL DEFAULT 'login' CHECK (purpose IN ('login','test')),
        initiated_by  TEXT REFERENCES users(id) ON DELETE CASCADE,
        expires_at    TIMESTAMPTZ NOT NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Single-use, short-lived handoff from the IdP redirect back to the SPA, so
  // the app JWT never travels in a URL (where it would leak via history and
  // Referer). Mirrors the TOTP temp-token step in server/routes/auth.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS sso_login_codes (
        code       TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        used_at    TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS sso_connection_id TEXT REFERENCES sso_connections(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS sso_subject TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'password'`) } catch {}
  try { await query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_auth_provider_check`) } catch {}
  try { await query(`ALTER TABLE users ADD CONSTRAINT users_auth_provider_check CHECK (auth_provider IN ('password','sso'))`) } catch {}

  // One IdP subject maps to at most one account per connection.
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_sso ON users (sso_connection_id, sso_subject) WHERE sso_subject IS NOT NULL`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_sso_domains_connection ON sso_email_domains(connection_id)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_sso_connections_school ON sso_connections(school_id)`) } catch {}

  // ---------------------------------------------------------------------
  // Per-tenant hostnames. A school reaches VolunTrack on its own hostname
  // and the SPA resolves which tenant that is from window.location.hostname
  // (GET /api/tenant/by-host). See server/routes/tenant.js.
  //
  // 'vanity'  = a subdomain of our own zone, e.g. lincoln.voluntrack.app
  // 'custom'  = customer-owned, e.g. volunteer.lincolnhs.edu, which needs
  //             on-demand TLS (Cloudflare for SaaS) — cf_hostname_id and
  //             tls_status mirror that provisioning and stay NULL until it
  //             is wired up. Tracked on #124.
  // ---------------------------------------------------------------------
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS tenant_domains (
        id              TEXT PRIMARY KEY,
        school_id       TEXT REFERENCES schools(id) ON DELETE CASCADE,
        organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        -- Not UNIQUE on its own: several tenants may hold an unproven claim to
        -- the same name, and only a *verified* claim is exclusive (see the
        -- partial index below). Otherwise anyone could squat a hostname they
        -- don't own and lock the real owner out of claiming it.
        hostname        TEXT NOT NULL,
        kind            TEXT NOT NULL DEFAULT 'custom' CHECK (kind IN ('vanity','custom')),
        -- Only 'active' rows are ever served. Everything else is a hostname
        -- someone has claimed but not yet proven or provisioned.
        status          TEXT NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending','verifying','active','disabled')),
        verify_token    TEXT,
        cf_hostname_id  TEXT,
        tls_status      TEXT,
        verified_at     TIMESTAMPTZ,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  try { await query(`CREATE INDEX IF NOT EXISTS idx_tenant_domains_school ON tenant_domains(school_id)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_tenant_domains_org ON tenant_domains(organization_id)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_tenant_domains_hostname ON tenant_domains(hostname)`) } catch {}
  // First to prove ownership wins: at most one verified claim per hostname,
  // enforced here so two tenants verifying at the same instant can't both win.
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_domains_verified_hostname ON tenant_domains(hostname) WHERE verified_at IS NOT NULL`) } catch {}
  // …and one claim per tenant per hostname, so a school can't add it twice.
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS uq_tenant_domains_owner_hostname ON tenant_domains(hostname, COALESCE(school_id, ''), COALESCE(organization_id, ''))`) } catch {}
  // Databases created before this change still carry the column-level
  // UNIQUE(hostname). Found by the single column it covers rather than by
  // name, for the same reason as the CHECK lookups on users/public_tasks.
  try {
    await query(`
      DO $$
      DECLARE cname text;
      BEGIN
        SELECT c.conname INTO cname
          FROM pg_constraint c
         WHERE c.conrelid = 'tenant_domains'::regclass AND c.contype = 'u'
           AND array_length(c.conkey, 1) = 1
           AND EXISTS (
             SELECT 1 FROM unnest(c.conkey) k
               JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k
              WHERE a.attname = 'hostname'
           )
         LIMIT 1;
        IF cname IS NOT NULL THEN
          EXECUTE format('ALTER TABLE tenant_domains DROP CONSTRAINT %I', cname);
        END IF;
      END $$;
    `)
  } catch (error) {
    console.error('dropping tenant_domains hostname UNIQUE failed:', error.message)
  }

  // ---------------------------------------------------------------------
  // Tenant-provided object storage ("bring your own bucket"). A school or
  // organization attaches its own S3-compatible bucket and proof-of-service
  // files are uploaded straight from the student's browser to it via a
  // presigned URL — the bytes never touch our server or this database, so we
  // never hold a minor's documents. VolunTrack stores only a pointer. See #143.
  //
  // Credentials are AES-256-GCM encrypted through server/secrets.js, exactly
  // like SSO client secrets, so these routes are inert without
  // APP_ENCRYPTION_KEY.
  //
  // Like sso_connections, a config is owned by exactly one school OR one
  // organization, and only reaches 'active' after a passing round-trip test.
  // ---------------------------------------------------------------------
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS tenant_storage (
        id               TEXT PRIMARY KEY,
        school_id        TEXT REFERENCES schools(id) ON DELETE CASCADE,
        organization_id  TEXT REFERENCES organizations(id) ON DELETE CASCADE,
        provider         TEXT NOT NULL DEFAULT 's3'
                           CHECK (provider IN ('s3','r2','gcs','azure_blob')),
        bucket           TEXT NOT NULL,
        region           TEXT NOT NULL DEFAULT 'us-east-1',
        endpoint         TEXT,
        prefix           TEXT NOT NULL DEFAULT '',
        access_key_id    TEXT,
        secret_encrypted TEXT,
        status           TEXT NOT NULL DEFAULT 'unverified'
                           CHECK (status IN ('unverified','active','disabled')),
        last_test_at     TIMESTAMPTZ,
        last_test_ok     BOOLEAN,
        last_test_error  TEXT,
        cors_ok          BOOLEAN,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK ((school_id IS NULL) <> (organization_id IS NULL))
      )
    `)
  } catch {}

  // One config per owner — a second PUT updates the existing row rather than
  // leaving two candidates for resolution to pick between.
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_storage_school ON tenant_storage(school_id) WHERE school_id IS NOT NULL`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_storage_org ON tenant_storage(organization_id) WHERE organization_id IS NOT NULL`) } catch {}

  // Pointer to a proof-of-service file in the tenant's own bucket (#143). The
  // bytes live there, never here — proof_storage_id records *which* config it
  // was written through, deliberately rather than resolving the student's
  // school at read time: a transfer or a bucket rotation must not orphan every
  // historical log. ON DELETE SET NULL keeps the log if the config is removed,
  // leaving a key that simply no longer resolves.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS proof_storage_id TEXT REFERENCES tenant_storage(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS proof_key TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS proof_mime TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS proof_bytes INTEGER`) } catch {}
  // Proof as a link (#955): an https address on a file-sharing site the
  // student uses (checked by server/proofLink.js). Only the address is kept.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS proof_link TEXT`) } catch {}

  // Logs brought in from a signed transcript (#143 Part B,
  // server/routes/transcript.js). import_source_id is the id the log had where
  // it was first recorded — unique per account, so importing two overlapping
  // transcripts can never count the same hours twice. import_attestation keeps
  // the signed verification/proof claims it arrived with, so re-exporting it
  // doesn't turn "approved by a supervisor at school A" into an unexplained
  // approval here. Editing the log's facts clears it (logs.js PATCH).
  // Student documents submitted to a school used to live in pdf_uploads
  // .file_data as base64 — the one place we held minors' files ourselves
  // (#143 step 6). A school with its own bucket now gets a pointer instead,
  // exactly like logs.proof_key. file_data stays nullable rather than dropped:
  // schools with no bucket still use it, and legacy rows are drained in
  // batches by POST /api/school/admin/drain-pdf-uploads.
  try { await query(`ALTER TABLE pdf_uploads ADD COLUMN IF NOT EXISTS storage_id TEXT REFERENCES tenant_storage(id) ON DELETE SET NULL`) } catch {}
  try { await query(`ALTER TABLE pdf_uploads ADD COLUMN IF NOT EXISTS object_key TEXT`) } catch {}
  try { await query(`ALTER TABLE pdf_uploads ADD COLUMN IF NOT EXISTS file_bytes INTEGER`) } catch {}
  try { await query(`ALTER TABLE pdf_uploads ALTER COLUMN file_data DROP NOT NULL`) } catch {}
  // Finds the rows still holding bytes, which is all the drain job scans.
  try { await query(`CREATE INDEX IF NOT EXISTS idx_pdf_uploads_undrained ON pdf_uploads(school_id) WHERE file_data IS NOT NULL`) } catch {}

  // Creating an account — not joining a school — is what used to put a
  // student's full record on our servers (#186). Nothing server-side ever read
  // logs.org_address, logs.org_phone or logs.supervisor_signature: they were
  // written by POST/PATCH /api/logs and handed back only to the device that
  // sent them. logs.supervisor_email had exactly one reader, the transcript,
  // which hashes it on the way out — so the hash is what we keep.
  //
  // The columns are emptied rather than dropped: a rollback to the previous
  // release must still boot, and DROP COLUMN is not reversible. A follow-up
  // removes them once this has been live for a release.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS supervisor_email_hash TEXT`) } catch {}
  try {
    // sha256() over the lowercased, trimmed address — identical to emailHash()
    // in server/transcript.js, so transcripts issued before and after this
    // migration carry the same supervisor_email_hash for the same supervisor.
    await query(`UPDATE logs
                    SET supervisor_email_hash = encode(sha256(lower(btrim(supervisor_email))::bytea), 'hex')
                  WHERE supervisor_email IS NOT NULL AND supervisor_email_hash IS NULL`)
  } catch (error) {
    console.error('supervisor_email_hash backfill failed:', error)
  }
  try {
    // Idempotent: matches nothing once it has run. Runs before the hash
    // backfill can be undone by it, so ordering here matters.
    await query(`UPDATE logs
                    SET supervisor_email = NULL, org_address = NULL, org_phone = NULL, supervisor_signature = NULL
                  WHERE supervisor_email IS NOT NULL
                     OR org_address IS NOT NULL
                     OR org_phone IS NOT NULL
                     OR supervisor_signature IS NOT NULL`)
  } catch (error) {
    console.error('log PII wipe failed:', error)
  }

  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS import_source_id TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS imported_transcript_id TEXT`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS import_attestation JSONB`) } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_logs_import_source ON logs(user_id, import_source_id) WHERE import_source_id IS NOT NULL`) } catch {}

  // ---------------------------------------------------------------------
  // Moving a student between schools (#143 step 5). A first join by school
  // code still links immediately — that is the documented flow. A student who
  // already belongs to a school does NOT: POST /api/school/join records a
  // request here instead, and the receiving school accepts or declines it.
  // Without that, any student could type any school's code and silently
  // attach themselves to a roster that never agreed to hold their records.
  //
  // The student's logs, verifications and proof pointers are untouched by a
  // transfer: proof_storage_id keeps pointing at the old school's bucket on
  // purpose (see the comment above), which is exactly why a signed transcript
  // carries attestations rather than the files themselves.
  // ---------------------------------------------------------------------
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_transfers (
        id             TEXT PRIMARY KEY,
        user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        from_school_id TEXT REFERENCES schools(id) ON DELETE SET NULL,
        to_school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        status         TEXT NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending','accepted','declined','cancelled')),
        decided_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
        decided_at     TIMESTAMPTZ,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  // One open request per student: a second attempt updates the first rather
  // than leaving two schools each able to claim the same account.
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_school_transfers_pending ON school_transfers(user_id) WHERE status = 'pending'`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_school_transfers_inbox ON school_transfers(to_school_id, status, created_at DESC)`) } catch {}

  // A school adding a student by email only invites them: the student
  // accepts in Settings before the school can see anything of theirs.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_student_invites (
        id          TEXT PRIMARY KEY,
        school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        invited_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        status      TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','accepted','declined')),
        decided_at  TIMESTAMPTZ,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_school_student_invites_pending ON school_student_invites(school_id, user_id) WHERE status = 'pending'`) } catch {}

  // ---------------------------------------------------------------------
  // Append-only audit trail. VolunTrack records *decisions* in several places
  // (logs.verified_by, pdf_uploads.reviewed_by, supervisor_verifications
  // .responded_at) but nothing recorded who merely *looked* at a student's
  // data. This table does. See #146 and server/audit.js.
  //
  // Nothing in the app may ever UPDATE or DELETE a row here except the
  // retention prune, which deletes only by age.
  //
  // The actor FKs are ON DELETE SET NULL so an account deletion can't erase
  // the history of what that account did; actor_role and actor_hash survive,
  // so events stay attributable ("a school_staff at Lincoln, the same one
  // across these 40 events") without retaining the identity itself.
  // ---------------------------------------------------------------------
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS audit_events (
        id              TEXT PRIMARY KEY,
        actor_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
        actor_role      TEXT NOT NULL,
        actor_hash      TEXT,
        action          TEXT NOT NULL,
        outcome         TEXT NOT NULL DEFAULT 'allowed'
                          CHECK (outcome IN ('allowed','denied')),
        subject_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        school_id       TEXT REFERENCES schools(id) ON DELETE SET NULL,
        organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
        object_type     TEXT,
        object_id       TEXT,
        ip              TEXT,
        user_agent      TEXT,
        meta            JSONB,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  try { await query(`CREATE INDEX IF NOT EXISTS idx_audit_subject ON audit_events(subject_user_id, created_at DESC)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_audit_school ON audit_events(school_id, created_at DESC)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_events(organization_id, created_at DESC)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_id, created_at DESC)`) } catch {}
  // The retention prune scans by age alone.
  try { await query(`CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at)`) } catch {}

  // Emergency contact for a student at events (#639), set by a linked parent.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS emergency_contacts (
        child_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        parent_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        name        TEXT,
        phone       TEXT NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Event extras (#1839, part of #1805; server/eventExtras.js,
  // server/routes/eventExtras.js). Each is behind its own feature switch.
  // Background checks: only the status, the date and who checked. Never a
  // document, an ID number or a Social Security number.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS background_checks (
        id           TEXT PRIMARY KEY,
        school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        person_name  TEXT NOT NULL,
        role         TEXT NOT NULL DEFAULT 'other',
        status       TEXT NOT NULL,
        checked_on   DATE,
        checked_by   TEXT,
        recorded_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS background_checks_school_idx ON background_checks (school_id)')
  } catch {}
  // Carpool board: one post per parent per event and school; an adviser of
  // that school approves it before other parents see it.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS carpool_posts (
        id           TEXT PRIMARY KEY,
        task_id      TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        parent_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind         TEXT NOT NULL,
        seats        INTEGER NOT NULL,
        note         TEXT,
        share_email  BOOLEAN NOT NULL DEFAULT false,
        status       TEXT NOT NULL DEFAULT 'pending',
        decided_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        decided_at   TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS carpool_posts_school_idx ON carpool_posts (school_id, status)')
    await query('CREATE INDEX IF NOT EXISTS carpool_posts_task_idx ON carpool_posts (task_id)')
  } catch {}
  // Postponed / rescheduled events: the latest change per event.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS task_reschedules (
        task_id     TEXT PRIMARY KEY REFERENCES public_tasks(id) ON DELETE CASCADE,
        state       TEXT NOT NULL,
        old_date    DATE,
        old_time    TEXT,
        note        TEXT,
        changed_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Approval history (#638): one row each time an entry is approved, sent
  // back, reset by an edit, added by the school, or deleted. Kept after the
  // entry is deleted (log_id has no foreign key); gone with the student.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS log_events (
        id          TEXT PRIMARY KEY,
        log_id      TEXT NOT NULL,
        student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        school_id   TEXT REFERENCES schools(id) ON DELETE SET NULL,
        event       TEXT NOT NULL CHECK (event IN ('approved', 'rejected', 'reset', 'added_by_school', 'deleted')),
        by_kind     TEXT NOT NULL CHECK (by_kind IN ('school', 'supervisor', 'organizer', 'student', 'partner')),
        by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        by_name     TEXT,
        activity    TEXT,
        hours       NUMERIC,
        log_date    DATE,
        note        TEXT,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}
  // A partner can decide too (#676).
  try {
    await query('ALTER TABLE log_events DROP CONSTRAINT IF EXISTS log_events_by_kind_check')
    await query("ALTER TABLE log_events ADD CONSTRAINT log_events_by_kind_check CHECK (by_kind IN ('school', 'supervisor', 'organizer', 'student', 'partner'))")
  } catch (error) { console.error('log_events by_kind migration failed:', error.message) }
  try { await query(`CREATE INDEX IF NOT EXISTS idx_log_events_school ON log_events(school_id, created_at DESC)`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_log_events_student ON log_events(student_id, created_at DESC)`) } catch {}

  // Sign in with Google or Apple (#661).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS user_social_logins (
        provider    TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
        subject     TEXT NOT NULL,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (provider, subject)
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_user_social_logins_user ON user_social_logins(user_id)`)
    await query(`
      CREATE TABLE IF NOT EXISTS social_login_states (
        state          TEXT PRIMARY KEY,
        provider       TEXT NOT NULL,
        code_verifier  TEXT NOT NULL,
        nonce          TEXT NOT NULL,
        return_to      TEXT,
        expires_at     TIMESTAMPTZ NOT NULL
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS social_signup_tickets (
        ticket_hash  TEXT PRIMARY KEY,
        provider     TEXT NOT NULL,
        subject      TEXT NOT NULL,
        email        TEXT NOT NULL,
        expires_at   TIMESTAMPTZ NOT NULL
      )
    `)
  } catch (error) { console.error('social sign-in migration failed:', error.message) }

  // Clubs and groups inside a school (#660).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_clubs (
        id          TEXT PRIMARY KEY,
        school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        name        TEXT NOT NULL,
        goal_hours  NUMERIC,
        created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_school_clubs_name ON school_clubs(school_id, LOWER(name))`)
    await query(`
      CREATE TABLE IF NOT EXISTS club_members (
        club_id   TEXT NOT NULL REFERENCES school_clubs(id) ON DELETE CASCADE,
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (club_id, user_id)
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_club_members_user ON club_members(user_id)`)
    await query(`
      CREATE TABLE IF NOT EXISTS club_advisers (
        club_id   TEXT NOT NULL REFERENCES school_clubs(id) ON DELETE CASCADE,
        user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (club_id, user_id)
      )
    `)
  } catch (error) { console.error('clubs migration failed:', error.message) }
  // Which Terms / Privacy version the account accepted, and when (#689).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS legal_version TEXT') } catch {}
  // Welcome tours this account has finished or skipped (#736), so each shows
  // once per person, not once per device.
  try { await query("ALTER TABLE users ADD COLUMN IF NOT EXISTS tours_seen TEXT[] NOT NULL DEFAULT '{}'") } catch {}
  // Devices an account has signed in on, for new-sign-in alerts (#886): a hash,
  // a coarse "Chrome on macOS" label and dates. And one-time "sign out
  // everywhere" links from those emails (hash only, 7 days).
  try {
    await query(`CREATE TABLE IF NOT EXISTS known_devices (
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_key TEXT NOT NULL,
      label      TEXT NOT NULL,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, device_key)
    )`)
    await query(`CREATE TABLE IF NOT EXISTS signout_links (
      token_hash TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL
    )`)
    await query('DELETE FROM signout_links WHERE expires_at < now()')
    // "Your devices" (Settings): when one device was signed out on its own.
    await query('ALTER TABLE known_devices ADD COLUMN IF NOT EXISTS signed_out_at TIMESTAMPTZ')
  } catch (error) { console.error('sign-in alert tables failed:', error.message) }
  // Invite-only early access codes (Dec 22, 2026, server/earlyAccess.js).
  try {
    await query(`CREATE TABLE IF NOT EXISTS early_access_codes (
      id         TEXT PRIMARY KEY,
      code       TEXT NOT NULL UNIQUE,
      label      TEXT,
      max_uses   INTEGER NOT NULL CHECK (max_uses > 0),
      uses       INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at   TIMESTAMPTZ
    )`)
    await query('ALTER TABLE early_access_codes ADD COLUMN IF NOT EXISTS for_role TEXT')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS early_access_code_id TEXT')
    // Made through the automation key (Dec 23, 2026), for its daily cap.
    await query('ALTER TABLE early_access_codes ADD COLUMN IF NOT EXISTS via_key BOOLEAN NOT NULL DEFAULT false')
  } catch (error) { console.error('early access table failed:', error.message) }
  // Phone sign-in approval (Dec 22, 2026, server/routes/phoneApproval.js):
  // which devices are the phone app, and the requests a signed-in phone app
  // answers by tapping the number the computer shows.
  try {
    await query('ALTER TABLE known_devices ADD COLUMN IF NOT EXISTS is_app BOOLEAN NOT NULL DEFAULT false')
    await query(`CREATE TABLE IF NOT EXISTS signin_approvals (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      temp_hash   TEXT NOT NULL,
      number      SMALLINT NOT NULL,
      choices     SMALLINT[] NOT NULL,
      device_label TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied','used','cancelled')),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at  TIMESTAMPTZ NOT NULL,
      decided_at  TIMESTAMPTZ
    )`)
    await query('CREATE INDEX IF NOT EXISTS idx_signin_approvals_user ON signin_approvals (user_id, created_at DESC)')
  } catch (error) { console.error('phone approval tables failed:', error.message) }
  // Away-lock unlock PIN (#871): bcrypt hash, never the digits.
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS unlock_pin_hash TEXT') } catch {}
  // The admin's 6-digit PIN for signing in as a live test account (#890).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS test_login_pin_hash TEXT') } catch {}
  // "Back to admin" from a test account: a one-time ticket made at test
  // sign-in (only its hash kept), traded with the admin's PIN for a new admin
  // session. The admin's own token is never kept on the device meanwhile.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_return_tickets (
        ticket_hash TEXT PRIMARY KEY,
        admin_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at  TIMESTAMPTZ NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch (error) { console.error('admin_return_tickets table failed:', error.message) }
  // Signing up for an opportunity without an account (Nov 27): name and
  // email only, 13 and older, held once the emailed link's Confirm is
  // pressed. token_hash is the emailed link; badge_code the QR. Deleted 30
  // days after the event (server/routes/emailSignups.js).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public_task_email_signups (
        id           TEXT PRIMARY KEY,
        task_id      TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        name         TEXT NOT NULL,
        email        TEXT NOT NULL,
        language     TEXT,
        token_hash   TEXT NOT NULL UNIQUE,
        badge_code   TEXT UNIQUE,
        sent_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        confirmed_at TIMESTAMPTZ,
        cancelled_at TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (task_id, email)
      )
    `)
  } catch (error) { console.error('public_task_email_signups table failed:', error.message) }
  // The organizer's hours for them after the event, which emails a
  // certificate signed by the organizer and VolunTrack (or "didn't come").
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS hours NUMERIC(5,2)') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS absent BOOLEAN NOT NULL DEFAULT false') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS certificate_sent_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS certificate_hours NUMERIC(5,2)') } catch {}
  // Time in and out (HH:MM) as the organizer entered them; hours come from these.
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS time_in TEXT') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS time_out TEXT') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS certificate_key TEXT') } catch {}
  // Quick check-in without an account (#1199, server/quickWalkIns.js): a
  // walk-in checked in with their name and email; out with a PIN (hashed) on
  // the kiosk or the token their phone keeps (hashed).
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS walk_in BOOLEAN NOT NULL DEFAULT false') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS kiosk_pin_hash TEXT') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS kiosk_pin_fails SMALLINT NOT NULL DEFAULT 0') } catch {}
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS phone_token_hash TEXT') } catch {}
  // The organizer's drawn signature on the certificate and service record
  // (#1207), and the name of who signed (the organizer or a co-host).
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS organizer_signature TEXT') } catch {}
  // Quick check-in codes (#1210): a walk-in proves their email before checking
  // in. Hashed, 10 minutes, 5 tries; deleted once used or a day after expiry.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS public_task_quick_codes (
        task_id    TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        email      TEXT NOT NULL,
        code_hash  TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts   SMALLINT NOT NULL DEFAULT 0,
        sends      SMALLINT NOT NULL DEFAULT 1,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (task_id, email)
      )
    `)
  } catch (error) { console.error('public_task_quick_codes table failed:', error.message) }
  try { await query('ALTER TABLE public_task_email_signups ADD COLUMN IF NOT EXISTS signed_by_name TEXT') } catch {}
  // Merged duplicate accounts (#1229, server/accountMerge.js). `moved` lists
  // every row moved, by key, so a merge can be undone.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS account_merges (
        id           TEXT PRIMARY KEY,
        from_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        into_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        moved        JSONB NOT NULL DEFAULT '{}',
        school       JSONB,
        was_paused   JSONB,
        merged_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
        merged_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        undone_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
        undone_at    TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_account_merges_from ON account_merges(from_user_id)')
    await query('CREATE INDEX IF NOT EXISTS idx_account_merges_into ON account_merges(into_user_id)')
  } catch (error) { console.error('account_merges table failed:', error.message) }
  // Free trials (#892): while trial_ends_at is set the account counts as paid;
  // endExpiredTrials() (server/trials.js) turns it unpaid when the date passes.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE organizations ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE registration_codes ADD COLUMN IF NOT EXISTS trial_days INT') } catch {}
  // A student can share hours from before a parent linked (#905): the parent
  // then sees entries from visible_from instead of the link date.
  try { await query('ALTER TABLE parent_child_links ADD COLUMN IF NOT EXISTS visible_from TIMESTAMPTZ') } catch {}
  // Event codes (#907): one per team member, many uses (server/eventCodes.js).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS event_codes (
        id            TEXT PRIMARY KEY,
        code          TEXT UNIQUE NOT NULL,
        team_member   TEXT NOT NULL,
        event_name    TEXT,
        audience      TEXT NOT NULL DEFAULT 'both' CHECK (audience IN ('school','organization','both')),
        trial_days    INT,
        percent_off   NUMERIC(5,2),
        club_upgrade  BOOLEAN NOT NULL DEFAULT false,
        max_uses      INT,
        uses          INT NOT NULL DEFAULT 0,
        expires_at    TIMESTAMPTZ,
        active        BOOLEAN NOT NULL DEFAULT true,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS event_code_uses (
        code_id     TEXT NOT NULL REFERENCES event_codes(id) ON DELETE CASCADE,
        entity_type TEXT NOT NULL,
        entity_id   TEXT NOT NULL,
        kind        TEXT NOT NULL,
        used_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (code_id, entity_type, entity_id)
      )
    `)
  } catch (error) { console.error('event_codes tables failed:', error.message) }
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS event_code_id TEXT') } catch {}
  try { await query('ALTER TABLE organizations ADD COLUMN IF NOT EXISTS event_code_id TEXT') } catch {}
  // Admin team (#909): invites for more admins, and what every admin did.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_invites (
        id          TEXT PRIMARY KEY,
        email       TEXT NOT NULL,
        name        TEXT NOT NULL,
        token_hash  TEXT UNIQUE NOT NULL,
        invited_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        expires_at  TIMESTAMPTZ NOT NULL,
        accepted_at TIMESTAMPTZ,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_activity (
        id         TEXT PRIMARY KEY,
        admin_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        method     TEXT NOT NULL,
        path       TEXT NOT NULL,
        status     INT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_activity_time ON admin_activity(created_at DESC)')
    // Which parts of the admin panel an admin may use (#911); NULL = all.
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_permissions TEXT[]')
    await query('ALTER TABLE admin_invites ADD COLUMN IF NOT EXISTS permissions TEXT[]')
    // Access that expires (#1235): one area for a co-admin until expires_at,
    // added to admin_permissions while it lasts. Expired rows are ignored and
    // cleared when the team list is read.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_temp_access (
        admin_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        area       TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (admin_id, area)
      )
    `)
    // Events became their own area (#1187), split from Invites & codes. Once,
    // everyone who had Invites gets Events too, so nobody loses what they had;
    // after that the main admin's ticks decide.
    const { rowCount: firstTime } = await query(
      "INSERT INTO site_settings (key, value) VALUES ('area_events_split', 'done') ON CONFLICT (key) DO NOTHING")
    if (firstTime) {
      await query("UPDATE users SET admin_permissions = array_append(admin_permissions, 'events') WHERE admin_permissions @> ARRAY['invites'] AND NOT admin_permissions @> ARRAY['events']")
      await query("UPDATE admin_invites SET permissions = array_append(permissions, 'events') WHERE permissions @> ARRAY['invites'] AND NOT permissions @> ARRAY['events']")
    }
    // Admin team chat (#1116): recipient_id NULL = the shared room.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_messages (
        id           TEXT PRIMARY KEY,
        sender_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
        recipient_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        body         TEXT NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_chat_time ON admin_chat_messages(created_at)')
    // Replying to one message (#1241). No foreign key: the original may be pruned.
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS reply_to TEXT')
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_reactions (
        message_id TEXT NOT NULL REFERENCES admin_chat_messages(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        emoji      TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (message_id, user_id, emoji)
      )
    `)
    // Edits, deleted chats and group chats (#1120). updated_at drives polling,
    // so an edit or delete reaches the others; a deleted message keeps its row
    // (body cleared) until the prune, so open chats can drop it.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_groups (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_group_members (
        group_id TEXT NOT NULL REFERENCES admin_chat_groups(id) ON DELETE CASCADE,
        user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (group_id, user_id)
      )
    `)
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS group_id TEXT REFERENCES admin_chat_groups(id) ON DELETE CASCADE')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now()')
    await query('CREATE INDEX IF NOT EXISTS idx_admin_chat_updated ON admin_chat_messages(updated_at)')
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_reads (
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        room         TEXT NOT NULL,
        last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, room)
      )
    `)
  } catch (error) { console.error('admin team tables failed:', error.message) }
  // Messages with your school (#1174, server/schoolChat.js): one chat per
  // student per school, between the student and the school's admins and
  // co-admins. *_read_at drive the unread dots on each side. Kept 365 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS school_chats (
        id              TEXT PRIMARY KEY,
        school_id       TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        student_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
        student_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        school_read_at  TIMESTAMPTZ,
        last_student_at TIMESTAMPTZ,
        last_school_at  TIMESTAMPTZ,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (school_id, student_id)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_school_chats_school ON school_chats(school_id, updated_at DESC)')
    await query(`
      CREATE TABLE IF NOT EXISTS school_chat_messages (
        id         TEXT PRIMARY KEY,
        chat_id    TEXT NOT NULL REFERENCES school_chats(id) ON DELETE CASCADE,
        sender     TEXT NOT NULL CHECK (sender IN ('student','school')),
        sender_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_school_chat_messages ON school_chat_messages(chat_id, created_at)')
  } catch (error) { console.error('school chat tables failed:', error.message) }
  // Event group messages (#1625, server/routes/eventChat.js): one group chat
  // per volunteer task, between its organizer, co-hosts and approved
  // volunteers; linked parents read along. Deletes are soft (body cleared).
  // event_chat_reads holds each person's last read time and mute. A deleted
  // account's messages go with it.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS event_chat_messages (
        id         TEXT PRIMARY KEY,
        task_id    TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        sender_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
        is_host    BOOLEAN NOT NULL DEFAULT false,
        body       TEXT NOT NULL,
        deleted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_event_chat_messages ON event_chat_messages(task_id, created_at)')
    await query(`
      CREATE TABLE IF NOT EXISTS event_chat_reads (
        task_id      TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        muted        BOOLEAN NOT NULL DEFAULT false,
        notified_at  TIMESTAMPTZ,
        PRIMARY KEY (task_id, user_id)
      )
    `)
  } catch (error) { console.error('event chat tables failed:', error.message) }
  // Live location at events (#1629, server/liveLocation.js): only the switches
  // live here. share_location is the volunteer's own choice for one sign-up;
  // live_location_parent_ok_at is a parent's OK for an under-13. The location
  // itself is never stored in the database.
  try { await query('ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS share_location BOOLEAN NOT NULL DEFAULT false') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS live_location_parent_ok_at TIMESTAMPTZ') } catch {}

  // Live help desk (#1128): a visitor or signed-in person chats with the
  // admin team from the help box. token_hash is the visitor's credential
  // (sha256 of a random token kept on their device); help_answers are
  // replies an admin saved for the help assistant to give next time.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS help_chats (
        id              TEXT PRIMARY KEY,
        token_hash      TEXT NOT NULL,
        user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
        name            TEXT NOT NULL,
        email           TEXT,
        page            TEXT,
        language        TEXT,
        status          TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','open','closed')),
        claimed_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        visitor_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        emailed_at      TIMESTAMPTZ,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        closed_at       TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_help_chats_status ON help_chats(status, updated_at DESC)')
    await query(`
      CREATE TABLE IF NOT EXISTS help_chat_messages (
        id         TEXT PRIMARY KEY,
        chat_id    TEXT NOT NULL REFERENCES help_chats(id) ON DELETE CASCADE,
        sender     TEXT NOT NULL CHECK (sender IN ('visitor','admin','system')),
        admin_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_help_chat_messages ON help_chat_messages(chat_id, created_at)')
    // A picture on a message (#1130), re-encoded on the sender's device.
    await query('ALTER TABLE help_chat_messages ADD COLUMN IF NOT EXISTS image_data BYTEA')
    await query('ALTER TABLE help_chat_messages ADD COLUMN IF NOT EXISTS image_type TEXT')
    // When the team first answered (#1132), for the wait estimate.
    await query('ALTER TABLE help_chats ADD COLUMN IF NOT EXISTS first_reply_at TIMESTAMPTZ')
    // Admin helpers (#1141): team notes in a chat, the visitor's rating, each
    // admin's on/off switch and the morning "needs attention" email.
    await query('ALTER TABLE help_chat_messages DROP CONSTRAINT IF EXISTS help_chat_messages_sender_check')
    await query(`ALTER TABLE help_chat_messages ADD CONSTRAINT help_chat_messages_sender_check CHECK (sender IN ('visitor','admin','system','note'))`)
    await query('ALTER TABLE help_chats ADD COLUMN IF NOT EXISTS rating SMALLINT')
    await query('ALTER TABLE help_chats ADD COLUMN IF NOT EXISTS rating_comment TEXT')
    await query('ALTER TABLE help_chats ADD COLUMN IF NOT EXISTS rated_at TIMESTAMPTZ')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS help_desk_on BOOLEAN NOT NULL DEFAULT false')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS help_desk_seen_at TIMESTAMPTZ')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS attention_email_opt_out BOOLEAN NOT NULL DEFAULT false')
    await query(`
      CREATE TABLE IF NOT EXISTS help_answers (
        id         TEXT PRIMARY KEY,
        question   TEXT NOT NULL,
        answer     TEXT NOT NULL,
        chat_id    TEXT REFERENCES help_chats(id) ON DELETE SET NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    // Taught by hand (#1178): edited later, and a school's own answers for
    // its students (school_id; NULL = ours, for everyone).
    await query('ALTER TABLE help_answers ADD COLUMN IF NOT EXISTS school_id TEXT REFERENCES schools(id) ON DELETE CASCADE')
    await query('ALTER TABLE help_answers ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ')
    await query('CREATE INDEX IF NOT EXISTS help_answers_school_idx ON help_answers (school_id)')
  } catch (error) { console.error('help desk tables failed:', error.message) }
  // SharePoint as a school's own storage (#924).
  try { await query('ALTER TABLE tenant_storage DROP CONSTRAINT IF EXISTS tenant_storage_provider_check') } catch {}
  try { await query(`ALTER TABLE tenant_storage ADD CONSTRAINT tenant_storage_provider_check CHECK (provider IN ('s3','r2','gcs','azure_blob','sharepoint','gdrive'))`) } catch {}
  // Trial reminders (#894): the last one sent (7 or 1 days before), and
  // whether the school was a free club before its trial, so it can go back.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_reminder_days INT') } catch {}
  try { await query('ALTER TABLE organizations ADD COLUMN IF NOT EXISTS trial_reminder_days INT') } catch {}
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS trial_from_club BOOLEAN NOT NULL DEFAULT false') } catch {}
  // Founding clubs (#1461): the first 50 clubs and schools get a number;
  // listing the name on /founding-clubs is the school's own choice.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS founding_number INT UNIQUE') } catch {}
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS founding_listed BOOLEAN NOT NULL DEFAULT false') } catch {}
  // Taken out of the founding clubs by an admin (a practice school, #1482).
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS founding_excluded BOOLEAN NOT NULL DEFAULT false') } catch {}
  // One free trial per school (#894): when its first trial started.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS had_trial_at TIMESTAMPTZ') } catch {}
  try { await query('UPDATE schools SET had_trial_at = COALESCE(paid_at, now()) WHERE trial_ends_at IS NOT NULL AND had_trial_at IS NULL') } catch {}
  // Club upgrade codes (#892): the admin makes one, a free club's adviser
  // types it and the club becomes a school plan. Only the hash is kept.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS upgrade_codes (
        id                TEXT PRIMARY KEY,
        code_hash         TEXT UNIQUE NOT NULL,
        code_hint         TEXT NOT NULL,
        label             TEXT,
        trial_days        INT,
        status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','used','revoked')),
        expires_at        TIMESTAMPTZ NOT NULL,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        used_at           TIMESTAMPTZ,
        used_by_school_id TEXT REFERENCES schools(id) ON DELETE SET NULL
      )
    `)
  } catch (error) { console.error('upgrade_codes table failed:', error.message) }
  // One-time app codes for one student (#1645, server/studentAppCodes.js).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS student_app_codes (
        id           TEXT PRIMARY KEY,
        school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
        code_hash    TEXT UNIQUE NOT NULL,
        code_hint    TEXT NOT NULL,
        label        TEXT,
        created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at   TIMESTAMPTZ NOT NULL,
        used_at      TIMESTAMPTZ,
        used_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        cancelled_at TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS student_app_codes_school ON student_app_codes (school_id, created_at DESC)')
    // Permanent codes (Dec 21, 2026): no end date; codes still working then keep working.
    await query('ALTER TABLE student_app_codes ALTER COLUMN expires_at DROP NOT NULL')
    await query('UPDATE student_app_codes SET expires_at = NULL WHERE expires_at > now() AND cancelled_at IS NULL')
  } catch (error) { console.error('student_app_codes table failed:', error.message) }
  // Coupons for one named school or organization (#966, server/coupons.js).
  // Only the hash is kept. A percent coupon is redeemed first and applied to
  // the next invoice (applied_invoice_id); voiding that invoice hands it back.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS customer_coupons (
        id                 TEXT PRIMARY KEY,
        code_hash          TEXT UNIQUE NOT NULL,
        code_hint          TEXT NOT NULL,
        entity_type        TEXT NOT NULL CHECK (entity_type IN ('school','organization')),
        entity_id          TEXT NOT NULL,
        kind               TEXT NOT NULL CHECK (kind IN ('percent','months')),
        percent_off        NUMERIC(5,2) CHECK (percent_off IS NULL OR (percent_off > 0 AND percent_off <= 100)),
        free_months        INT CHECK (free_months IS NULL OR (free_months BETWEEN 1 AND 36)),
        note               TEXT,
        expires_at         TIMESTAMPTZ,
        status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','redeemed','void')),
        redeemed_at        TIMESTAMPTZ,
        redeemed_by        TEXT REFERENCES users(id) ON DELETE SET NULL,
        applied_invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
        created_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS customer_coupons_entity_idx ON customer_coupons (entity_type, entity_id)')
  } catch (error) { console.error('customer_coupons table failed:', error.message) }
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS legal_accepted_at TIMESTAMPTZ') } catch {}
  // A co-admin limited to their clubs' students (#674).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS club_scoped BOOLEAN NOT NULL DEFAULT false') } catch {}
  // Counselor caseloads (#972): last-name ranges [{ from, to }] and grades a
  // co-admin is limited to (server/nameRange.js), and when they answered the
  // first-time "Are you a counselor?" question.
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS scope_ranges JSONB') } catch {}
  // The grades a school said it has at sign-up, when an organization invited
  // it (#976); see resolvePolicy's schoolGradesList.
  try { await query('ALTER TABLE schools ADD COLUMN IF NOT EXISTS grades TEXT[]') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS scope_grades TEXT[]') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS caseload_asked_at TIMESTAMPTZ') } catch {}
  // Club leaders (#1801): a student their school or club adviser lets post
  // events from My Tasks (src/lib/clubLeader.js). NULL = not a club leader.
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS club_leader_at TIMESTAMPTZ') } catch {}
  // Read-only and limited logins (#1801, #1833, src/lib/limitedAccess.js):
  // access_level limits a school helper (read_only | billing) or an extra
  // organization login (district_viewer | billing); NULL = full access as
  // before. graduated_at makes a student alumni (read-only).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS access_level TEXT') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS graduated_at TIMESTAMPTZ') } catch {}
  // A co-admin without the Student data area may see one student's data
  // only while the main admin lends it (support agents, #1833).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_student_grants (
        id         TEXT PRIMARY KEY,
        admin_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reason     TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_student_grants ON admin_student_grants(admin_id, student_id, expires_at)')
    // Student data became its own admin area (#1833). Once, every co-admin
    // with a list of areas gets it, so nobody loses what they had.
    const { rowCount: firstTime } = await query(
      "INSERT INTO site_settings (key, value) VALUES ('area_student_data_split', 'done') ON CONFLICT (key) DO NOTHING")
    if (firstTime) {
      await query("UPDATE users SET admin_permissions = array_append(admin_permissions, 'student_data') WHERE admin_permissions IS NOT NULL AND NOT admin_permissions @> ARRAY['student_data']")
      await query("UPDATE admin_invites SET permissions = array_append(permissions, 'student_data') WHERE permissions IS NOT NULL AND NOT permissions @> ARRAY['student_data']")
    }
  } catch (error) { console.error('student data grants migration failed:', error.message) }
  // Helper account types (#1801, server/helperRoles.js).
  // Verified partner nonprofits: only the decision, who and when (no documents).
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_partner_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_partner_by TEXT REFERENCES users(id) ON DELETE SET NULL') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_partner_requested_at TIMESTAMPTZ') } catch {}
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_partner_note TEXT') } catch {}
  // Guest supervisor accounts: emailed sign-in codes and opaque sessions (hashes only).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS supervisor_account_codes (
        email      TEXT PRIMARY KEY,
        code_hash  TEXT NOT NULL,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        tries      INTEGER NOT NULL DEFAULT 0
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS supervisor_sessions (
        token_hash    TEXT PRIMARY KEY,
        email         TEXT NOT NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at    TIMESTAMPTZ NOT NULL,
        last_seen_at  TIMESTAMPTZ,
        signed_out_at TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_supervisor_sessions_email ON supervisor_sessions(email)')
    await query("DELETE FROM supervisor_account_codes WHERE sent_at < now() - interval '1 day'")
    await query('DELETE FROM supervisor_sessions WHERE expires_at < now()')
  } catch (error) { console.error('supervisor accounts migration failed:', error.message) }
  // Event check-in helper links: one event, QR check-in only, until the event's day ends.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS checkin_helper_links (
        id            TEXT PRIMARY KEY,
        task_id       TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
        created_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
        label         TEXT NOT NULL,
        token_hash    TEXT NOT NULL UNIQUE,
        expires_at    TIMESTAMPTZ NOT NULL,
        revoked_at    TIMESTAMPTZ,
        last_used_at  TIMESTAMPTZ,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_checkin_helper_links_task ON checkin_helper_links(task_id)')
    await query("DELETE FROM checkin_helper_links WHERE expires_at < now() - interval '30 days'")
  } catch (error) { console.error('checkin helper links migration failed:', error.message) }
  // Club assignments (#675): a teacher asks a club for hours by a date; students
  // attach their entries to it.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS club_assignments (
        id               TEXT PRIMARY KEY,
        club_id          TEXT NOT NULL REFERENCES school_clubs(id) ON DELETE CASCADE,
        title            TEXT NOT NULL,
        details          TEXT,
        hours            NUMERIC NOT NULL,
        needs_reflection BOOLEAN NOT NULL DEFAULT false,
        due_date         DATE,
        created_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS club_assignment_entries (
        assignment_id TEXT NOT NULL REFERENCES club_assignments(id) ON DELETE CASCADE,
        log_id        TEXT NOT NULL REFERENCES logs(id) ON DELETE CASCADE,
        user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        attached_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (assignment_id, log_id)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_club_assignment_entries_user ON club_assignment_entries(user_id)')
  } catch (error) { console.error('club assignments migration failed:', error.message) }

  // Light white-label branding shown on a tenant's login page.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS brand_logo_url TEXT`) } catch {}
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS brand_color TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS brand_logo_url TEXT`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS brand_color TEXT`) } catch {}


  // ---------------------------------------------------------------------
  // Web Push reminders (#147). localStorage stays the source of truth for
  // reminders — the app must keep working with no backend, per CLAUDE.md.
  // These tables exist only for signed-in users who opt into push, so the
  // server knows when to send while every tab is closed.
  // ---------------------------------------------------------------------
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint   TEXT UNIQUE NOT NULL,
        p256dh     TEXT NOT NULL,
        auth       TEXT NOT NULL,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_sent_at TIMESTAMPTZ
      )
    `)
  } catch {}

  // Server mirror of the client's reminder shape. Replaced wholesale on each
  // sync — the client owns this data, the server only needs enough to know
  // when to fire.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS reminders (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        body        TEXT,
        kind        TEXT NOT NULL CHECK (kind IN ('one-off','daily','weekly','monthly')),
        time        TEXT NOT NULL,
        weekday     INTEGER,
        day_of_month INTEGER,
        start_date  DATE,
        end_date    DATE,
        enabled     BOOLEAN NOT NULL DEFAULT true,
        -- IANA zone captured at sync time. Without it a 09:00 reminder would
        -- fire at the server's 09:00 (UTC) rather than the user's.
        timezone    TEXT NOT NULL DEFAULT 'UTC',
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // One row per occurrence actually pushed, so a re-run of the cron cannot
  // notify the same occurrence twice. Same occurrence-key idea as the
  // client-side dedupe in src/hooks/useReminders.js.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS reminder_sends (
        reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
        fire_at     TIMESTAMPTZ NOT NULL,
        sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (reminder_id, fire_at)
      )
    `)
  } catch {}

  try { await query(`CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id)`) } catch {}
  // Phone push (#603, server/pushNotify.js): one row per app install that
  // turned notifications on. `token` is an FCM token (android) or an APNs
  // device token (ios); deleted when the push service says it's gone, on sign
  // out from that device, and with the account.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS push_devices (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform     TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
        token        TEXT NOT NULL UNIQUE,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_sent_at TIMESTAMPTZ
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_push_devices_user ON push_devices(user_id)')
  } catch (error) { console.error('push devices table migration failed:', error) }
  // Which kinds of notification a person wants pushed (#603); {} = all on.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS push_prefs JSONB NOT NULL DEFAULT '{}'::jsonb`) } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_reminders_user ON reminders(user_id)`) } catch {}


  // ---------------------------------------------------------------------
  // Mandatory MFA for privileged roles (#149). A phished school password
  // otherwise reaches every student record at that school; an admin one
  // reaches every tenant.
  //
  // mfa_required_at is the deadline, not a flag: existing accounts get a
  // grace window to enrol rather than being locked out on deploy.
  // ---------------------------------------------------------------------
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_required_at TIMESTAMPTZ`) } catch {}

  // Per-account TOTP throttling. authLimiter is per-IP, so a 6-digit code is
  // brute-forceable from a botnet spreading attempts across addresses; these
  // bind the limit to the account being attacked instead.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_failed_attempts INTEGER NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_locked_until TIMESTAMPTZ`) } catch {}

  // Passkeys as a second factor, alongside TOTP (server/routes/passkeys.js).
  // Only the public key is stored — the private half never leaves the
  // user's device. `id` is the credential ID (base64url), which is what an
  // assertion names, so lookups need no second index.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS passkeys (
        id           TEXT PRIMARY KEY,
        user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        public_key   TEXT NOT NULL,
        counter      BIGINT NOT NULL DEFAULT 0,
        transports   JSONB,
        backed_up    BOOLEAN NOT NULL DEFAULT false,
        name         TEXT NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ
      )
    `)
  } catch {}
  try { await query(`CREATE INDEX IF NOT EXISTS idx_passkeys_user ON passkeys(user_id)`) } catch {}

  // One row per outstanding WebAuthn ceremony. A challenge is deleted the
  // moment it is checked, pass or fail, so a captured response can't be
  // replayed — passkeys often report a signature counter of 0, so the
  // counter alone can't catch a replay.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS webauthn_challenges (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose    TEXT NOT NULL CHECK (purpose IN ('register','authenticate')),
        challenge  TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      )
    `)
  } catch {}

  // Password-reset codes are generated and stored server-side, hashed like a
  // password. They used to be whatever the client sent to /api/send-reset-email,
  // which meant anyone could pick a code for someone else's account and then
  // redeem it. See POST /api/send-reset-email and /api/auth/reset-password.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_hash TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_attempts INTEGER NOT NULL DEFAULT 0`) } catch {}

  // Where the account was created ('web' | 'android' | 'ios'), for the admin's
  // sign-up counts. NULL for accounts nobody self-registered — ones from before
  // this column, students a school added, SSO just-in-time accounts. See
  // server/platform.js.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_platform TEXT`) } catch {}

  // An admin paused the account (#1152): it can't sign in and every session
  // is refused, but nothing is deleted. NULL = not paused.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS paused_reason TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS paused_by TEXT REFERENCES users(id) ON DELETE SET NULL`) } catch {}

  // Inactive accounts (#1170, server/inactiveAccounts.js). last_active_at is
  // the last signed-in request (written at most every 6 hours). After 18
  // months without one the account is warned twice (inactive_warning_stage
  // 1, 2; inactive_deadline is when it goes inactive), then inactive_at is set:
  // it can't sign in until an admin makes it active again. Nothing is deleted.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS inactive_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS inactive_warning_stage SMALLINT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS inactive_deadline TIMESTAMPTZ`) } catch {}
  // Making it active again needs a PIN emailed to the account, which the
  // person reads out to whoever is helping (#1172): proof they still have it.
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reactivate_code_hash TEXT`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reactivate_code_expires_at TIMESTAMPTZ`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reactivate_code_tries SMALLINT NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reactivate_code_sent_at TIMESTAMPTZ`) } catch {}
  // Start from what's already known: the newest of sign-up, a device seen, a
  // log written. Only rows never filled in, so this runs once per account.
  try {
    await query(`
      UPDATE users u SET last_active_at = GREATEST(
        u.created_at,
        (SELECT MAX(k.last_seen) FROM known_devices k WHERE k.user_id = u.id),
        (SELECT MAX(l.created_at) FROM logs l WHERE l.user_id = u.id))
      WHERE u.last_active_at IS NULL`)
  } catch (error) { console.error('last_active_at backfill failed:', error.message) }

  // Every account's own short ID (#1158, e.g. VT-USR-4F2K9A), shown in Settings
  // so a person can quote it to the help desk, and searchable by admins. Made
  // by the database on insert, so every way of creating an account gets one;
  // same letters as school account codes (no 0/O, 1/I/L).
  try {
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS account_code TEXT UNIQUE')
    await query(`
      CREATE OR REPLACE FUNCTION vt_new_user_code() RETURNS TEXT AS $$
      DECLARE
        alphabet TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        code TEXT;
      BEGIN
        LOOP
          code := 'VT-USR-';
          FOR i IN 1..6 LOOP
            code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
          END LOOP;
          EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE account_code = code);
        END LOOP;
        RETURN code;
      END $$ LANGUAGE plpgsql VOLATILE
    `)
    await query(`
      CREATE OR REPLACE FUNCTION vt_set_user_code() RETURNS trigger AS $$
      BEGIN
        IF NEW.account_code IS NULL THEN NEW.account_code := vt_new_user_code(); END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql
    `)
    await query('DROP TRIGGER IF EXISTS users_account_code ON users')
    await query('CREATE TRIGGER users_account_code BEFORE INSERT ON users FOR EACH ROW EXECUTE FUNCTION vt_set_user_code()')
    await query('UPDATE users SET account_code = vt_new_user_code() WHERE account_code IS NULL')
  } catch (error) { console.error('user account_code setup failed:', error.message) }

  // Changes-only sync for the public API (#1384). api_updated_at moves only
  // when something the API shows changes (not on every sign-in), and
  // api_removals records what a school's systems should delete: entries
  // deleted, and students who left, moved, stopped being students or were
  // deleted (with their entries). Triggers, so every way of changing or
  // deleting is covered; a failure inside one only warns and never stops the
  // change itself. Rows are kept 90 days (pruned by GET /api/v1/removed).
  try {
    await query('ALTER TABLE logs ADD COLUMN IF NOT EXISTS api_updated_at TIMESTAMPTZ')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS api_updated_at TIMESTAMPTZ')
    await query('UPDATE logs SET api_updated_at = created_at WHERE api_updated_at IS NULL')
    await query('UPDATE users SET api_updated_at = created_at WHERE api_updated_at IS NULL')
    await query('ALTER TABLE logs ALTER COLUMN api_updated_at SET DEFAULT now()')
    await query('ALTER TABLE users ALTER COLUMN api_updated_at SET DEFAULT now()')
    await query('CREATE INDEX IF NOT EXISTS logs_api_updated_idx ON logs (api_updated_at)')
    await query('CREATE INDEX IF NOT EXISTS users_school_api_updated_idx ON users (school_id, api_updated_at)')
    await query(`
      CREATE TABLE IF NOT EXISTS api_removals (
        id         BIGSERIAL PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('hours', 'student')),
        object_id  TEXT NOT NULL,
        school_id  TEXT NOT NULL,
        removed_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS api_removals_school_idx ON api_removals (school_id, removed_at)')
    await query(`
      CREATE OR REPLACE FUNCTION vt_logs_api_touch() RETURNS trigger AS $$
      BEGIN
        IF (NEW.user_id, NEW.date, NEW.activity, NEW.category, NEW.hours, NEW.org_name, NEW.location,
            NEW.verification_status, NEW.verified_by, NEW.review_note, NEW.task_id)
           IS DISTINCT FROM
           (OLD.user_id, OLD.date, OLD.activity, OLD.category, OLD.hours, OLD.org_name, OLD.location,
            OLD.verification_status, OLD.verified_by, OLD.review_note, OLD.task_id) THEN
          NEW.api_updated_at := now();
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql
    `)
    await query(`
      CREATE OR REPLACE FUNCTION vt_logs_api_removed() RETURNS trigger AS $$
      BEGIN
        BEGIN
          INSERT INTO api_removals (kind, object_id, school_id)
          SELECT 'hours', OLD.id, u.school_id FROM users u WHERE u.id = OLD.user_id AND u.school_id IS NOT NULL;
        EXCEPTION WHEN OTHERS THEN RAISE WARNING 'api_removals (log) failed: %', SQLERRM;
        END;
        RETURN OLD;
      END $$ LANGUAGE plpgsql
    `)
    await query(`
      CREATE OR REPLACE FUNCTION vt_users_api_touch() RETURNS trigger AS $$
      BEGIN
        IF (NEW.name, NEW.email, NEW.grade, NEW.student_id_number, NEW.school_id, NEW.role, NEW.parental_consent_status)
           IS DISTINCT FROM
           (OLD.name, OLD.email, OLD.grade, OLD.student_id_number, OLD.school_id, OLD.role, OLD.parental_consent_status) THEN
          NEW.api_updated_at := now();
        END IF;
        BEGIN
          IF OLD.school_id IS NOT NULL AND OLD.role = 'student'
             AND (NEW.school_id IS DISTINCT FROM OLD.school_id OR NEW.role IS DISTINCT FROM 'student') THEN
            INSERT INTO api_removals (kind, object_id, school_id) VALUES ('student', OLD.id, OLD.school_id);
            INSERT INTO api_removals (kind, object_id, school_id) SELECT 'hours', l.id, OLD.school_id FROM logs l WHERE l.user_id = OLD.id;
          END IF;
          -- Newly visible to a school (joined, moved in, a parent approved):
          -- their older entries count as changed so a sync picks them up.
          IF NEW.school_id IS NOT NULL AND NEW.role = 'student'
             AND (NEW.school_id IS DISTINCT FROM OLD.school_id OR NEW.role IS DISTINCT FROM OLD.role
                  OR NEW.parental_consent_status IS DISTINCT FROM OLD.parental_consent_status) THEN
            UPDATE logs SET api_updated_at = now() WHERE user_id = NEW.id;
          END IF;
        EXCEPTION WHEN OTHERS THEN RAISE WARNING 'api sync (user) failed: %', SQLERRM;
        END;
        RETURN NEW;
      END $$ LANGUAGE plpgsql
    `)
    await query(`
      CREATE OR REPLACE FUNCTION vt_users_api_removed() RETURNS trigger AS $$
      BEGIN
        BEGIN
          IF OLD.school_id IS NOT NULL AND OLD.role = 'student' THEN
            INSERT INTO api_removals (kind, object_id, school_id) VALUES ('student', OLD.id, OLD.school_id);
            INSERT INTO api_removals (kind, object_id, school_id) SELECT 'hours', l.id, OLD.school_id FROM logs l WHERE l.user_id = OLD.id;
          END IF;
        EXCEPTION WHEN OTHERS THEN RAISE WARNING 'api_removals (user) failed: %', SQLERRM;
        END;
        RETURN OLD;
      END $$ LANGUAGE plpgsql
    `)
    await query('DROP TRIGGER IF EXISTS logs_api_touch ON logs')
    await query('CREATE TRIGGER logs_api_touch BEFORE UPDATE ON logs FOR EACH ROW EXECUTE FUNCTION vt_logs_api_touch()')
    await query('DROP TRIGGER IF EXISTS logs_api_removed ON logs')
    await query('CREATE TRIGGER logs_api_removed AFTER DELETE ON logs FOR EACH ROW EXECUTE FUNCTION vt_logs_api_removed()')
    await query('DROP TRIGGER IF EXISTS users_api_touch ON users')
    await query('CREATE TRIGGER users_api_touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION vt_users_api_touch()')
    await query('DROP TRIGGER IF EXISTS users_api_removed ON users')
    await query('CREATE TRIGGER users_api_removed BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION vt_users_api_removed()')
  } catch (error) { console.error('api sync setup failed:', error.message) }

  // Progress webhooks (#1386): what each student was at the last daily check,
  // so award.reached / student.behind_pace fire on a change.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS api_progress_state (
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        school_id  TEXT NOT NULL,
        behind     BOOLEAN NOT NULL DEFAULT false,
        award      TEXT,
        hours      NUMERIC NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, school_id)
      )
    `)
  } catch (error) { console.error('api_progress_state setup failed:', error.message) }

  // Admins' private notes about an account (#1158). Kept if the writer is
  // removed (admin_id goes NULL); deleted with the account.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_user_notes (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        admin_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_user_notes_user ON admin_user_notes(user_id, created_at DESC)')
  } catch {}

  // The owner's OK for risky actions (#1166, server/approvals.js): a
  // co-admin's request waits here until the main admin approves or declines.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_approvals (
        id           TEXT PRIMARY KEY,
        kind         TEXT NOT NULL,
        method       TEXT NOT NULL,
        path         TEXT NOT NULL,
        body         JSONB NOT NULL DEFAULT '{}'::jsonb,
        body_key     TEXT NOT NULL,
        description  TEXT NOT NULL,
        reason       TEXT,
        status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'approved', 'declined', 'cancelled', 'expired')),
        result       TEXT,
        requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        decided_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        decided_at   TIMESTAMPTZ,
        expires_at   TIMESTAMPTZ NOT NULL
      )
    `)
    await query(`CREATE INDEX IF NOT EXISTS idx_admin_approvals_pending ON admin_approvals(status, created_at DESC)`)
  } catch {}

  // Inbox assignment (#1164): who is handling a Contact conversation and
  // where it stands. 'open' = needs us, 'waiting' = waiting on them, 'done'.
  // A newer message from them makes it open again (worked out when listing).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS contact_thread_state (
        thread_id   TEXT PRIMARY KEY,
        assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
        status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting', 'done')),
        updated_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch {}

  // Co-admin tools (#1236): the team's saved Inbox replies, and away mode
  // (an away admin is skipped for Inbox assignment and help chats).
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS admin_saved_replies (
        id         TEXT PRIMARY KEY,
        title      TEXT NOT NULL,
        body       TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_away_at TIMESTAMPTZ')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_away_note TEXT')
    // Admin time off (#1243, server/adminLeave.js). applied_at: away mode was
    // turned on for it once; admin_away_leave_id: the time off that did it.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_leave_requests (
        id           TEXT PRIMARY KEY,
        admin_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        starts_on    DATE NOT NULL,
        ends_on      DATE NOT NULL,
        reason       TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'cancelled')),
        decided_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        decided_at   TIMESTAMPTZ,
        decline_note TEXT,
        applied_at   TIMESTAMPTZ,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_away_leave_id TEXT')
    await query('ALTER TABLE admin_leave_requests ADD COLUMN IF NOT EXISTS half_day BOOLEAN NOT NULL DEFAULT false')
    // The team's to-do list and customer follow-ups (#1266, #1267,
    // server/adminTasks.js). A task may point at a school, organization,
    // person or Inbox thread (link_kind/link_id, no FK: the label stays if it
    // goes). Customer stage, last contact and notes are per school/org.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_tasks (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        notes       TEXT,
        assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
        due_on      DATE,
        link_kind   TEXT CHECK (link_kind IN ('school', 'organization', 'person', 'thread')),
        link_id     TEXT,
        link_label  TEXT,
        created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        done_at     TIMESTAMPTZ,
        done_by     TEXT REFERENCES users(id) ON DELETE SET NULL
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS admin_tasks_open_idx ON admin_tasks (assigned_to, due_on) WHERE done_at IS NULL')
    await query('CREATE INDEX IF NOT EXISTS admin_tasks_link_idx ON admin_tasks (link_kind, link_id)')
    await query(`
      CREATE TABLE IF NOT EXISTS admin_customer_info (
        kind            TEXT NOT NULL CHECK (kind IN ('school', 'organization')),
        entity_id       TEXT NOT NULL,
        stage           TEXT CHECK (stage IN ('interested', 'trial', 'paying', 'renewal_due', 'lost')),
        last_contact_on DATE,
        updated_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (kind, entity_id)
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_customer_notes (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('school', 'organization')),
        entity_id  TEXT NOT NULL,
        author_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS admin_customer_notes_idx ON admin_customer_notes (kind, entity_id, created_at DESC)')
    // Saved filters for the Schools / Organizations lists, shared by the team (#1339).
    await query(`
      CREATE TABLE IF NOT EXISTS admin_saved_filters (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL CHECK (kind IN ('school', 'organization')),
        name       TEXT NOT NULL,
        filter     JSONB NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE UNIQUE INDEX IF NOT EXISTS admin_saved_filters_name ON admin_saved_filters (kind, lower(name))')
    // Help desk roster (#1268): weekly shifts in the help desk's time zone;
    // reminders sent (one per shift or gap per day).
    await query(`
      CREATE TABLE IF NOT EXISTS admin_roster_shifts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
        starts TEXT NOT NULL,
        ends TEXT NOT NULL,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_roster_reminders (
        ref TEXT NOT NULL,
        day DATE NOT NULL,
        sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (ref, day)
      )`)
    // @mentions in Team chat (#1271): room_key is the room as the mentioned admin sees it.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_chat_mentions (
        message_id TEXT NOT NULL REFERENCES admin_chat_messages(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        room_key TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        seen_at TIMESTAMPTZ,
        PRIMARY KEY (message_id, user_id)
      )`)
    await query('CREATE INDEX IF NOT EXISTS admin_chat_mentions_user_idx ON admin_chat_mentions (user_id, seen_at)')
    // Pay for co-admins (#1277, server/adminPay.js, server/routes/adminPay.js):
    // a rate per co-admin, time checked in (with a code emailed to them) and
    // payments the main admin records. Tracking only: no money moves here.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_pay_rates (
        user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        basis        TEXT NOT NULL CHECK (basis IN ('hour', 'week', 'month', 'year')),
        amount       NUMERIC(12, 2) NOT NULL,
        starts_on    DATE NOT NULL,
        paid_through DATE,
        updated_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_pay_payments (
        id          TEXT PRIMARY KEY,
        user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        basis       TEXT NOT NULL,
        rate        NUMERIC(12, 2) NOT NULL,
        minutes     INTEGER NOT NULL DEFAULT 0,
        period_from DATE,
        period_to   DATE NOT NULL,
        worked      NUMERIC(12, 2) NOT NULL,
        amount      NUMERIC(12, 2) NOT NULL,
        method      TEXT NOT NULL,
        reference   TEXT,
        note        TEXT,
        paid_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_shifts (
        id         TEXT PRIMARY KEY,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        started_at TIMESTAMPTZ NOT NULL,
        ended_at   TIMESTAMPTZ,
        auto_ended BOOLEAN NOT NULL DEFAULT false,
        source     TEXT NOT NULL DEFAULT 'checkin' CHECK (source IN ('checkin', 'added')),
        note       TEXT,
        edited_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
        payment_id TEXT REFERENCES admin_pay_payments(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS admin_shifts_user_idx ON admin_shifts (user_id, started_at DESC)')
    // One open shift per person.
    await query('CREATE UNIQUE INDEX IF NOT EXISTS admin_shifts_open_idx ON admin_shifts (user_id) WHERE ended_at IS NULL')
    // Last real activity in the admin panel, and shifts ended for being away (#1698).
    await query('ALTER TABLE admin_shifts ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_shifts ADD COLUMN IF NOT EXISTS idle_ended BOOLEAN NOT NULL DEFAULT false')
    await query(`
      CREATE TABLE IF NOT EXISTS admin_checkin_codes (
        user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        code_hash  TEXT NOT NULL,
        tries      INTEGER NOT NULL DEFAULT 0,
        sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at TIMESTAMPTZ NOT NULL
      )
    `)
    // Team chat presence (#1247): when this admin's panel last checked in.
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_seen_at TIMESTAMPTZ')
    // Undo a Team chat delete for 30 s (#1247): the text waits in deleted_body.
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS deleted_body TEXT')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS deleted_batch TEXT')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS deleted_by TEXT')
    // Team chat pins (#1309) and pictures (#1310).
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS pinned_by TEXT')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS image_data BYTEA')
    await query('ALTER TABLE admin_chat_messages ADD COLUMN IF NOT EXISTS image_type TEXT')
    // Admin calendar (#1249, server/adminMeetings.js): meetings admins book;
    // nobody can be in two at once (checked under a lock when saving).
    await query(`
      CREATE TABLE IF NOT EXISTS admin_meetings (
        id         TEXT PRIMARY KEY,
        title      TEXT NOT NULL,
        kind       TEXT NOT NULL DEFAULT 'team' CHECK (kind IN ('team', 'school', 'org', 'other')),
        with_name  TEXT,
        starts_at  TIMESTAMPTZ NOT NULL,
        ends_at    TIMESTAMPTZ NOT NULL,
        link       TEXT,
        notes      TEXT,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (ends_at > starts_at)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_meetings_time ON admin_meetings(starts_at, ends_at)')
    await query(`
      CREATE TABLE IF NOT EXISTS admin_meeting_attendees (
        meeting_id TEXT NOT NULL REFERENCES admin_meetings(id) ON DELETE CASCADE,
        user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (meeting_id, user_id)
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_meeting_attendees_user ON admin_meeting_attendees(user_id)')
    // Meeting emails (#1251, server/meetingEmails.js): each reminder is sent once.
    await query('ALTER TABLE admin_meetings ADD COLUMN IF NOT EXISTS reminded_day_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_meetings ADD COLUMN IF NOT EXISTS reminded_soon_at TIMESTAMPTZ')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS meeting_email_opt_out BOOLEAN NOT NULL DEFAULT false')
    // Booking pages (server/bookingPages.js): each admin's own link where a
    // school or organization picks an open time, and who booked what.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_booking_pages (
        admin_id       TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        slug           TEXT NOT NULL UNIQUE,
        is_on          BOOLEAN NOT NULL DEFAULT false,
        intro          TEXT NOT NULL DEFAULT '',
        time_zone      TEXT NOT NULL,
        hours          JSONB NOT NULL,
        minutes        INTEGER NOT NULL,
        buffer_minutes INTEGER NOT NULL,
        notice_hours   INTEGER NOT NULL,
        days_ahead     INTEGER NOT NULL,
        link           TEXT,
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query(`
      CREATE TABLE IF NOT EXISTS admin_bookings (
        id          TEXT PRIMARY KEY,
        meeting_id  TEXT UNIQUE REFERENCES admin_meetings(id) ON DELETE SET NULL,
        admin_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        booked_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        kind        TEXT NOT NULL CHECK (kind IN ('school', 'org')),
        with_name   TEXT NOT NULL,
        guest_name  TEXT NOT NULL,
        guest_email TEXT NOT NULL,
        note        TEXT,
        language    TEXT,
        time_zone   TEXT NOT NULL,
        starts_at   TIMESTAMPTZ NOT NULL,
        ends_at     TIMESTAMPTZ NOT NULL,
        status      TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled')),
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_bookings_open ON admin_bookings(admin_id, starts_at)')
    // The guest's reminder an hour before and the email after (each sent once).
    await query('ALTER TABLE admin_bookings ADD COLUMN IF NOT EXISTS reminded_hour_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_bookings ADD COLUMN IF NOT EXISTS followed_up_at TIMESTAMPTZ')
    await query('ALTER TABLE admin_bookings ADD COLUMN IF NOT EXISTS phone TEXT')
    // The account made from it after a yes on the call (server/bookingAccount.js).
    await query('ALTER TABLE admin_bookings ADD COLUMN IF NOT EXISTS account_user_id TEXT REFERENCES users(id) ON DELETE SET NULL')
    // Other people the booker invites: they get the details and reminders too.
    await query("ALTER TABLE admin_bookings ADD COLUMN IF NOT EXISTS guests TEXT[] NOT NULL DEFAULT '{}'")
    // Shown on /for-schools. NULL = not chosen yet: the owner's page is, others aren't.
    await query('ALTER TABLE admin_booking_pages ADD COLUMN IF NOT EXISTS on_site BOOLEAN')
    // The chat with whoever booked (server/bookingMessages.js), and each
    // admin's own email draft { subject, body }.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_booking_messages (
        id         TEXT PRIMARY KEY,
        booking_id TEXT NOT NULL REFERENCES admin_bookings(id) ON DELETE CASCADE,
        sender_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
        from_admin BOOLEAN NOT NULL,
        subject    TEXT,
        body       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_admin_booking_messages ON admin_booking_messages(booking_id, created_at)')
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS booking_draft JSONB')
    // Video calls (server/videoCalls.js): one row per link, no record of who joined.
    await query(`
      CREATE TABLE IF NOT EXISTS video_rooms (
        id           TEXT PRIMARY KEY,
        code         TEXT UNIQUE NOT NULL,
        kind         TEXT NOT NULL CHECK (kind IN ('team', 'guest')),
        created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        host_seen_at TIMESTAMPTZ,
        expires_at   TIMESTAMPTZ NOT NULL
      )
    `)
    // Guests asking to come into a call, and the host's answer. Gone within a day.
    await query(`
      CREATE TABLE IF NOT EXISTS video_knocks (
        guest_id    TEXT PRIMARY KEY,
        room_id     TEXT NOT NULL REFERENCES video_rooms(id) ON DELETE CASCADE,
        secret_hash TEXT NOT NULL,
        name        TEXT NOT NULL,
        state       TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'in', 'refused')),
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        seen_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_video_knocks_room ON video_knocks(room_id, state)')
    // An admin's Google Calendar, read for busy times only (server/googleCalendar.js).
    await query(`
      CREATE TABLE IF NOT EXISTS admin_calendar_links (
        admin_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        email           TEXT,
        token_encrypted TEXT NOT NULL,
        connected_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        broken_at       TIMESTAMPTZ
      )
    `)
    // Recently viewed (#1237, server/adminRecent.js): each admin's last 10.
    await query(`
      CREATE TABLE IF NOT EXISTS admin_recent_views (
        admin_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind      TEXT NOT NULL,
        item_id   TEXT NOT NULL,
        title     TEXT NOT NULL,
        detail    TEXT,
        link      TEXT NOT NULL,
        viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (admin_id, kind, item_id)
      )
    `)
  } catch {}

  // Rate-limit counts that must survive a restart (#1400, server/limiter.js):
  // only the small limits that stop guessing. Keys are sha256 hashes.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS rate_limit_hits (
        key      TEXT PRIMARY KEY,
        hits     INTEGER NOT NULL,
        reset_at TIMESTAMPTZ NOT NULL
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_reset ON rate_limit_hits(reset_at)')
  } catch {}

  // Email check (#1162, server/emailLog.js): each email we tried to send, its
  // outcome and (from Brevo's webhook) delivery. Kept 30 days.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS email_log (
        id         TEXT PRIMARY KEY,
        to_email   TEXT NOT NULL,
        subject    TEXT NOT NULL,
        status     TEXT NOT NULL,
        detail     TEXT,
        message_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
    await query('CREATE INDEX IF NOT EXISTS idx_email_log_to ON email_log(to_email, created_at DESC)')
    await query('CREATE INDEX IF NOT EXISTS idx_email_log_message ON email_log(message_id) WHERE message_id IS NOT NULL')
  } catch {}

  // Backfill privileged password accounts that have no deadline yet.
  // Deliberately excludes auth_provider='sso': those users have no VolunTrack
  // password, MFA is their school IdP's responsibility, and pushing them into
  // an enrolment flow they cannot complete would lock them out.
  try {
    await query(
      `UPDATE users
          SET mfa_required_at = now() + ($1 || ' days')::interval
        WHERE role IN ('admin','school','school_staff','org')
          AND mfa_required_at IS NULL
          AND totp_enabled = false
          AND auth_provider <> 'sso'`,
      [String(Number(process.env.MFA_GRACE_DAYS || 21))],
    )
  } catch {}

  // ---------------------------------------------------------------------
  // Tenant-defined requirements (see server/requirements.js).
  //
  // One JSONB policy per tenant rather than a column per rule: the rule set is
  // the thing schools differ on, so it grows, and an additive ALTER per toggle
  // would be a migration for every checkbox. A section absent from the JSON
  // means "inherit" — a school's row only carries what it overrides, so an org
  // changing its defaults reaches every school that never opted out.
  // ---------------------------------------------------------------------
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS requirements JSONB`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS requirements JSONB`) } catch {}
  // On/off switches for optional features (#1832, server/featureSwitches.js):
  // { key: true | false } per school, organization and Task Maker; a missing
  // key = inherit. The admin's global kill list is site_settings 'feature_global'.
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS feature_switches JSONB`) } catch {}
  try { await query(`ALTER TABLE organizations ADD COLUMN IF NOT EXISTS feature_switches JSONB`) } catch {}
  try { await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS feature_switches JSONB`) } catch {}
  // Offline badge check-in (#1842, server/offlineCheckins.js): every scan id a
  // kiosk sent for a task, so a scan sent twice counts once. Deleted with the task.
  try {
    await query(`CREATE TABLE IF NOT EXISTS offline_checkin_scans (
      task_id     TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
      client_id   TEXT NOT NULL,
      scanned_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      signup_id   TEXT,
      scanned_at  TIMESTAMPTZ NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      result      TEXT,
      PRIMARY KEY (task_id, client_id)
    )`)
  } catch (error) { console.error('offline_checkin_scans migration failed:', error.message) }
  // Hours that look unusual (#1842, server/anomalyFlags.js): flags an adviser
  // marked "Looks fine", by a hash of the flag, so they stop showing.
  try {
    await query(`CREATE TABLE IF NOT EXISTS anomaly_flag_reviews (
      school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      flag_key    TEXT NOT NULL,
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (school_id, flag_key)
    )`)
  } catch (error) { console.error('anomaly_flag_reviews migration failed:', error.message) }
  // Data retention (#1842, server/dataRetention.js): years to keep notes and
  // messages about students who left or graduated. NULL = keep (the default).
  try { await query(`ALTER TABLE schools ADD COLUMN IF NOT EXISTS retention_years SMALLINT`) } catch {}
  // Email waitlist for launch news (#1805, server/routes/waitlist.js): just an
  // address and when it was left. No name, no IP. The unsubscribe link is
  // signed (HMAC of the id), so nothing secret is stored; leaving deletes the row.
  try {
    await query(`
      CREATE TABLE IF NOT EXISTS waitlist_signups (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        language TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `)
  } catch (error) { console.error('waitlist_signups table failed:', error) }
  try { await query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_email ON waitlist_signups (lower(email))`) } catch {}

  // Extras from #1805 (#1837, server/routes/extras.js), each behind its switch.
  // Task Maker budget: event costs and miles, with an optional receipt picture
  // (bytes in Postgres like task cover photos, metadata stripped).
  try {
    await query(`CREATE TABLE IF NOT EXISTS task_expenses (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      task_id       TEXT REFERENCES public_tasks(id) ON DELETE SET NULL,
      kind          TEXT NOT NULL CHECK (kind IN ('cost','mileage')),
      spent_on      DATE NOT NULL,
      description   TEXT NOT NULL,
      amount_cents  INTEGER NOT NULL DEFAULT 0,
      miles         NUMERIC(8,1),
      receipt       BYTEA,
      receipt_type  TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
    await query('CREATE INDEX IF NOT EXISTS idx_task_expenses_user ON task_expenses(user_id, spent_on DESC)')
  } catch (e) { console.error('task_expenses:', e.message) }
  // Short online tasks: a time estimate on the task, and each volunteer's proof.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS micro_minutes SMALLINT') } catch {}
  try {
    await query(`CREATE TABLE IF NOT EXISTS micro_task_proofs (
      id          TEXT PRIMARY KEY,
      task_id     TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note        TEXT NOT NULL,
      link        TEXT,
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      log_id      TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      decided_at  TIMESTAMPTZ,
      UNIQUE (task_id, user_id)
    )`)
  } catch (e) { console.error('micro_task_proofs:', e.message) }
  // Mentor matching, run by the school: approved mentors (staff or adult
  // accounts), pairs, and messages the school can read.
  try {
    await query(`CREATE TABLE IF NOT EXISTS school_mentors (
      id           TEXT PRIMARY KEY,
      school_id    TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      about        TEXT,
      approved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (school_id, user_id)
    )`)
    await query(`CREATE TABLE IF NOT EXISTS mentor_pairs (
      id          TEXT PRIMARY KEY,
      school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      mentor_id   TEXT NOT NULL REFERENCES school_mentors(id) ON DELETE CASCADE,
      student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      ended_at    TIMESTAMPTZ
    )`)
    await query('CREATE UNIQUE INDEX IF NOT EXISTS idx_mentor_pairs_live ON mentor_pairs(mentor_id, student_id) WHERE ended_at IS NULL')
    await query(`CREATE TABLE IF NOT EXISTS mentor_messages (
      id          TEXT PRIMARY KEY,
      pair_id     TEXT NOT NULL REFERENCES mentor_pairs(id) ON DELETE CASCADE,
      sender_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      body        TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`)
    await query('CREATE INDEX IF NOT EXISTS idx_mentor_messages_pair ON mentor_messages(pair_id, created_at)')
  } catch (e) { console.error('mentor tables:', e.message) }

  // Answers to the extra questions a tenant added to the Log Hours form. Kept
  // on the log rather than in a side table: they describe this entry, travel
  // with it on a transfer, and are meaningless without it.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS custom_fields JSONB`) } catch {}

  // A school's signatures rule (server/requirements.js). Only the fact is kept:
  // the student's drawn signature stays on their device, the same as the
  // supervisor's (#186), and a Google Form's answers go to the school, not us.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS student_signed BOOLEAN NOT NULL DEFAULT false`) } catch {}
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS form_submitted BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // The supervisor signed on the student's own device, there and then. A
  // weaker claim than an emailed link — the student held the pen — so it is
  // kept apart from verification_status, which only a link can set.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS supervisor_signed_in_person BOOLEAN NOT NULL DEFAULT false`) } catch {}
  // A task organizer's own signature, drawn in VolunTrack when they approve
  // hours logged against their task on My Tasks. Unlike the columns #186
  // emptied, the student never supplies this: it comes from the signed-in
  // organizer, the same way a supervisor's signature reaches
  // supervisor_verifications.
  try { await query(`ALTER TABLE logs ADD COLUMN IF NOT EXISTS organizer_signature TEXT`) } catch {}
  // Who carried the signing link to the supervisor. 'student' means the
  // student held the approve link too, so a school can weigh it accordingly.
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS delivery TEXT NOT NULL DEFAULT 'voluntrack' CHECK (delivery IN ('voluntrack','student'))`) } catch {}
  // Supervisor reminders (#555, server/supervisorReminders.js): how many were
  // sent, and when the last one went, so a run never repeats one.
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS reminders_sent INTEGER NOT NULL DEFAULT 0`) } catch {}
  // Text-message sign-off (#609, server/sms.js): the supervisor's mobile in
  // E.164, cleared 30 days after the request (answered or not), and how many
  // texts went to it (at most 3 per request).
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS supervisor_phone TEXT`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS texts_sent SMALLINT NOT NULL DEFAULT 0`) } catch {}
  try { await query(`ALTER TABLE supervisor_verifications ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ`) } catch {}
  // The site language a contact message was sent from (#757), so the admin
  // inbox can reply in it. NULL for older messages and emailed replies.
  try { await query(`ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS language TEXT`) } catch {}
  // Who wrote in (#1137): what they picked, or their account's own kind when signed in.
  try { await query(`ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS sender_role TEXT`) } catch {}
  try { await query(`ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS sender_signed_in BOOLEAN NOT NULL DEFAULT false`) } catch {}

  // Bug reports and feature requests from the Contact form (#1065). One row
  // per contact thread whose topic is "Bug report" or "Feature request". It
  // starts `pending`: nothing reaches GitHub or /status until an admin approves
  // it with a title and summary of their own. The sender's name, email and
  // words never leave contact_messages, because the GitHub repo is public.
  // No FK on thread_id: deleting the conversation must not take an approved
  // item off /status (the delete route removes pending/declined ones itself).
  await query(`
    CREATE TABLE IF NOT EXISTS feedback_items (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('bug', 'feature')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'fixed')),
      title TEXT,
      summary TEXT,
      issue_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      decided_at TIMESTAMPTZ,
      fixed_at TIMESTAMPTZ
    )
  `)
  try { await query(`CREATE INDEX IF NOT EXISTS idx_feedback_items_status ON feedback_items(status, created_at DESC)`) } catch {}
  // Messages sent before this existed join the queue too.
  try {
    await query(`
      INSERT INTO feedback_items (id, thread_id, kind, created_at)
      SELECT 'fb_' || id, id, CASE WHEN subject = 'Bug report' THEN 'bug' ELSE 'feature' END, created_at
        FROM contact_messages
       WHERE direction = 'inbound' AND id = thread_id AND subject IN ('Bug report', 'Feature request')
      ON CONFLICT (thread_id) DO NOTHING
    `)
  } catch (error) { console.error('feedback_items backfill failed:', error.message) }

  // Wallet cards that update themselves (#730, server/walletUpdates.js).
  // One row per account that added a card: what the card last showed (so a
  // change is noticed) and which wallets hold it. The phones that hold an
  // Apple card register here through Apple's web service, to be told when
  // the card changes.
  await query(`
    CREATE TABLE IF NOT EXISTS wallet_cards (
      user_id     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      serial      TEXT NOT NULL UNIQUE,
      apple       BOOLEAN NOT NULL DEFAULT false,
      google      BOOLEAN NOT NULL DEFAULT false,
      shown       TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      checked_at  TIMESTAMPTZ
    )
  `)
  await query(`
    CREATE TABLE IF NOT EXISTS wallet_apple_devices (
      device_id   TEXT NOT NULL,
      serial      TEXT NOT NULL REFERENCES wallet_cards(serial) ON DELETE CASCADE,
      push_token  TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (device_id, serial)
    )
  `)
  // Event badges saved to a wallet (#1613): what the ticket last showed
  // (check-in time, hours), so a check-in or check-out updates it by itself.
  await query(`
    CREATE TABLE IF NOT EXISTS wallet_badges (
      serial      TEXT PRIMARY KEY,
      signup_id   TEXT NOT NULL REFERENCES public_task_signups(id) ON DELETE CASCADE,
      apple       BOOLEAN NOT NULL DEFAULT false,
      google      BOOLEAN NOT NULL DEFAULT false,
      shown       TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)
  await query('CREATE INDEX IF NOT EXISTS wallet_badges_signup_idx ON wallet_badges (signup_id)')
  await query(`
    CREATE TABLE IF NOT EXISTS wallet_badge_devices (
      device_id   TEXT NOT NULL,
      serial      TEXT NOT NULL REFERENCES wallet_badges(serial) ON DELETE CASCADE,
      push_token  TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (device_id, serial)
    )
  `)

  // Jobs at an event (#759, server/taskJobs.js): the organizer's list, which
  // approved volunteers claim from their badge or the organizer assigns; shown
  // at check-in, never on the public task. Plus a note for everyone.
  await query(`
    CREATE TABLE IF NOT EXISTS public_task_jobs (
      id         TEXT PRIMARY KEY,
      task_id    TEXT NOT NULL REFERENCES public_tasks(id) ON DELETE CASCADE,
      title      TEXT NOT NULL,
      spots      INTEGER NOT NULL CHECK (spots BETWEEN 1 AND 200),
      position   SMALLINT NOT NULL DEFAULT 0
    )
  `)
  await query('CREATE INDEX IF NOT EXISTS idx_public_task_jobs_task ON public_task_jobs(task_id)')
  try { await query('ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS job_id TEXT REFERENCES public_task_jobs(id) ON DELETE SET NULL') } catch {}
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS everyone_job TEXT') } catch {}

  // Walk-ins (#765, server/walkIns.js): on unless the organizer turns them
  // off; a signup made at the door is marked so the roster can say so.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS allow_walkins BOOLEAN NOT NULL DEFAULT true') } catch {}
  try { await query('ALTER TABLE public_task_signups ADD COLUMN IF NOT EXISTS walk_in BOOLEAN NOT NULL DEFAULT false') } catch {}

  // Volunteer of the month (#786): one student per school per month.
  try {
    await query(`CREATE TABLE IF NOT EXISTS school_spotlights (
      id          TEXT PRIMARY KEY,
      school_id   TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
      student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      month       TEXT NOT NULL,
      note        TEXT,
      created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (school_id, month)
    )`)
    await query('CREATE INDEX IF NOT EXISTS school_spotlights_student_idx ON school_spotlights (student_id)')
  } catch (error) { console.error('school_spotlights migration failed:', error.message) }
  // School service days (#784): a task an adviser posts for their own school's students.
  try { await query('ALTER TABLE public_tasks ADD COLUMN IF NOT EXISTS service_school_id TEXT') } catch {}
  try { await query('CREATE INDEX IF NOT EXISTS public_tasks_service_school_idx ON public_tasks (service_school_id, date) WHERE service_school_id IS NOT NULL') } catch {}
  // Weekly family goal (#788): a parent's weekly hours target for a child.
  try {
    await query(`CREATE TABLE IF NOT EXISTS family_weekly_goals (
      parent_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      child_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      hours       NUMERIC(5,2) NOT NULL CHECK (hours > 0 AND hours <= 40),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (parent_id, child_id)
    )`)
    await query('CREATE INDEX IF NOT EXISTS family_weekly_goals_child_idx ON family_weekly_goals (child_id)')
  } catch (error) { console.error('family_weekly_goals migration failed:', error.message) }
  // Paper-log photo scans per day (UTC), for the site-wide daily cap (logs.js).
  try {
    await query(`CREATE TABLE IF NOT EXISTS paper_scan_daily (
      day    DATE PRIMARY KEY,
      scans  INTEGER NOT NULL DEFAULT 0
    )`)
  } catch (error) { console.error('paper_scan_daily migration failed:', error.message) }
  // One-time codes a parent gives a child to leave the family link (#833).
  try {
    await query(`CREATE TABLE IF NOT EXISTS family_leave_pins (
      parent_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      child_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pin_hash    TEXT NOT NULL,
      expires_at  TIMESTAMPTZ NOT NULL,
      attempts    INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (parent_id, child_id)
    )`)
  } catch (error) { console.error('family_leave_pins migration failed:', error.message) }
  // "Your week" Monday note for students and event hosts (#1561): the switch,
  // and one claim per person per week so a second run sends nothing.
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS your_week_opt_out BOOLEAN NOT NULL DEFAULT false') } catch {}
  // Profile picture (#1657): a small square JPEG made on the device, kept as a
  // data URL (about 20 KB). Only its owner is sent it.
  try { await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT') } catch {}
  try {
    await query(`CREATE TABLE IF NOT EXISTS your_week_sends (
      user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      week_start  DATE NOT NULL,
      sent_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, week_start)
    )`)
  } catch (error) { console.error('your_week_sends migration failed:', error.message) }
  // Indexes for the busiest reads (#1821). Additive only; each on its own so
  // one failing never stops the others or the boot.
  for (const sql of PERF_INDEXES) {
    try { await query(sql) } catch (error) { console.error('index failed:', error.message) }
  }
  return true
}

export const PERF_INDEXES = [
  // A student's (or linked parent's) entry list: WHERE user_id ORDER BY date DESC, created_at DESC.
  'CREATE INDEX IF NOT EXISTS idx_logs_user_date ON logs (user_id, date DESC, created_at DESC)',
  // "Logged this week / last 30 days" counts (admin Today, sign-up stats, school activity).
  'CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs (created_at)',
  // Hours waiting for a school to check: only the unreviewed entries, which stay few.
  "CREATE INDEX IF NOT EXISTS idx_logs_unreviewed ON logs (user_id, date DESC) WHERE verification_status IN ('none', 'pending')",
  // The bell's unread count on every page: only unread rows are indexed.
  'CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id) WHERE read_at IS NULL',
  // The retention prune deletes by age.
  'CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications (created_at)',
  // The audit list filtered by action, newest first.
  'CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_events (action, created_at DESC)',
  // Nearly every school read filters students by school and role together.
  'CREATE INDEX IF NOT EXISTS idx_users_school_role ON users (school_id, role)',
  // Sign-ups today / per week.
  'CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at)',
]
