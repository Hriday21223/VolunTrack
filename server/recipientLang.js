// The language to write an email in (#1851): the recipient's own app
// language (users.language, saved at sign-up and changed in Settings) when
// they have an account, else the fallback the caller knows (the language of
// the request, or of the student a supervisor is confirming for). Never
// throws: a failed look-up just uses the fallback.
import { query, hasDatabase } from './db.js'
import { emailLang } from './emailStrings.js'

export async function langOfEmail(email, fallback = 'en') {
  if (!email || !hasDatabase()) return emailLang(fallback)
  try {
    const { rows } = await query(
      `SELECT language FROM users
        WHERE email_key(email) = email_key($1) AND language IS NOT NULL
        ORDER BY (lower(email) = lower($1)) DESC LIMIT 1`,
      [String(email).trim()],
    )
    return emailLang(rows[0]?.language || fallback)
  } catch {
    return emailLang(fallback)
  }
}

export async function langOfUser(userId, fallback = 'en') {
  if (!userId || !hasDatabase()) return emailLang(fallback)
  try {
    const { rows } = await query('SELECT language FROM users WHERE id = $1', [userId])
    return emailLang(rows[0]?.language || fallback)
  } catch {
    return emailLang(fallback)
  }
}
