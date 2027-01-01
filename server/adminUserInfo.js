import { query } from './db.js'
import { uid } from './ids.js'

// One account as an admin sees it (#1150), and the admins' private notes
// about it (#1158). Shared by Admin → Users → Find a user and the Help desk's
// side panel, so both show the same thing. Notes are never shown to the
// person, a school or a parent, and are in no export but the admin panel.

export const MAX_NOTE = 1000
export const MAX_NOTES_PER_USER = 200

export async function accountSummary(userId) {
  const { rows } = await query(
    `SELECT u.*, s.name AS school_name, o.name AS org_name, pb.name AS paused_by_name,
            (SELECT MAX(last_seen) FROM known_devices d WHERE d.user_id = u.id) AS last_seen,
            (SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id)::int AS passkey_count,
            (SELECT COUNT(*) FROM logs l WHERE l.user_id = u.id)::int AS log_count,
            (SELECT COALESCE(SUM(hours), 0) FROM logs l WHERE l.user_id = u.id AND l.verification_status <> 'rejected') AS hours
       FROM users u
       LEFT JOIN schools s ON s.id = u.school_id
       LEFT JOIN organizations o ON o.id = u.organization_id
       LEFT JOIN users pb ON pb.id = u.paused_by
      WHERE u.id = $1`,
    [String(userId || '')],
  )
  const r = rows[0]
  if (!r) return null
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    accountCode: r.account_code || null,
    role: r.role,
    isAdmin: r.role === 'admin',
    school: r.school_name || null,
    organization: r.org_name || null,
    grade: r.grade || null,
    createdAt: r.created_at,
    lastSeen: r.last_seen || null,
    signInWith: r.auth_provider || 'password',
    hasPassword: !!r.password_hash,
    signupPlatform: r.signup_platform || null,
    language: r.language || 'en',
    under13: !!r.under_13,
    parentalConsent: r.parental_consent_status || null,
    postingSuspended: !!r.posting_suspended_at,
    paused: r.paused_at ? { at: r.paused_at, reason: r.paused_reason || null, by: r.paused_by_name || null } : null,
    lastActive: r.last_active_at || null,
    inactive: r.inactive_at ? { at: r.inactive_at } : null,
    goingInactive: !r.inactive_at && r.inactive_warning_stage ? { on: r.inactive_deadline, warnings: r.inactive_warning_stage } : null,
    twoStep: {
      authenticator: !!r.totp_enabled,
      emailCodes: !!r.email_otp_enabled,
      passkeys: r.passkey_count,
      backupCodes: !!r.backup_codes,
      pictureKey: !!r.picture_key_hash,
      lockedUntil: r.totp_locked_until && new Date(r.totp_locked_until) > new Date() ? r.totp_locked_until : null,
    },
    hours: Number(r.hours) || 0,
    entries: r.log_count,
  }
}

export async function listNotes(userId) {
  const { rows } = await query(
    `SELECT n.id, n.body, n.created_at, n.admin_id, a.name AS admin_name
       FROM admin_user_notes n LEFT JOIN users a ON a.id = n.admin_id
      WHERE n.user_id = $1 ORDER BY n.created_at DESC LIMIT ${MAX_NOTES_PER_USER}`,
    [userId],
  )
  return rows.map((n) => ({ id: n.id, body: n.body, at: n.created_at, by: n.admin_name || 'A removed admin', byId: n.admin_id }))
}

// Returns { error } or { note }.
export async function addNote(userId, adminId, text) {
  const body = String(text || '').trim()
  if (!body) return { error: 'Write the note first.' }
  if (body.length > MAX_NOTE) return { error: `Notes can be up to ${MAX_NOTE} characters.` }
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM admin_user_notes WHERE user_id = $1', [userId])
  if (n >= MAX_NOTES_PER_USER) return { error: 'This account has too many notes. Delete an old one first.' }
  const id = uid('aun')
  await query('INSERT INTO admin_user_notes (id, user_id, admin_id, body) VALUES ($1, $2, $3, $4)', [id, userId, adminId, body])
  return { note: { id, body, at: new Date().toISOString(), byId: adminId } }
}

// Its writer or the main admin may delete a note. Returns true if deleted.
export async function deleteNote(userId, noteId, adminId, isMain) {
  const { rowCount } = await query(
    `DELETE FROM admin_user_notes WHERE id = $1 AND user_id = $2 AND ($3 OR admin_id = $4)`,
    [String(noteId), userId, !!isMain, adminId],
  )
  return rowCount > 0
}
