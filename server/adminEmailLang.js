import { query, hasDatabase } from './db.js'
import { emailLang, et } from './emailStrings.js'

// The language for an email to someone on VolunTrack's own admin team: their
// own users.language (the app language they picked), looked up by address
// where only that is known. Anything unknown, or a failed look-up, is English.
export async function languageForEmail(email) {
  const to = String(email || '').trim().toLowerCase()
  if (!to || !hasDatabase()) return 'en'
  try {
    const { rows: [u] } = await query(
      `SELECT language FROM users WHERE lower(email) = $1 ORDER BY (role = 'admin') DESC LIMIT 1`,
      [to],
    )
    return emailLang(u?.language)
  } catch {
    return 'en'
  }
}

export async function languageForUser(id) {
  if (!id || !hasDatabase()) return 'en'
  try {
    const { rows: [u] } = await query('SELECT language FROM users WHERE id = $1', [id])
    return emailLang(u?.language)
  } catch {
    return 'en'
  }
}

/** et() with the singular or plural English key picked by n ({n} is filled in). */
export function etn(lang, n, one, many, vars = {}) {
  return et(lang, n === 1 ? one : many, { n, ...vars })
}
