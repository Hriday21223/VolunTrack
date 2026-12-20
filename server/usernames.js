// Usernames to sign in with (#1619). A student or parent may pick one in
// Settings or at sign-up, and a school or organization may set one for its
// students. Stored lowercase in users.username; a parent-made child account
// keeps its username in its reserved email (#1372, server/childAccounts.js),
// so a name is taken if either holds it.
import { query } from './db.js'
import { usernameEmail, cleanUsername } from './childAccounts.js'

export const USERNAME_HELP = 'Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).'
export const USERNAME_TAKEN = 'That username is taken. Try another one.'

/** True when another account already uses this name. */
export async function usernameTaken(name, exceptUserId = null) {
  const { rows } = await query('SELECT 1 FROM users WHERE (username = $1 OR email = $2) AND id IS DISTINCT FROM $3 LIMIT 1', [name, usernameEmail(name), exceptUserId])
  return rows.length > 0
}

/**
 * Sets (or with an empty value removes) a student's username, for a school
 * or organization. The caller has already checked the student is theirs.
 * Returns { username } or { status, error }.
 */
export async function setStudentUsername(student, raw) {
  const empty = raw == null || String(raw).trim() === ''
  const name = empty ? null : cleanUsername(raw)
  if (!empty && !name) return { status: 400, error: USERNAME_HELP }
  if (student.auth_provider === 'sso') return { status: 400, error: 'This student signs in through your school’s sign-in, so a username isn’t needed.' }
  if (name && await usernameTaken(name, student.id)) return { status: 409, error: USERNAME_TAKEN }
  try {
    await query('UPDATE users SET username = $1 WHERE id = $2', [name, student.id])
  } catch (error) {
    if (error.code === '23505') return { status: 409, error: USERNAME_TAKEN }
    throw error
  }
  return { username: name }
}
