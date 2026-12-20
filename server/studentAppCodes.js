import { createHash, randomInt } from 'crypto'

// One-time app codes for one student (#1645). A school makes one on the
// Students → Add tab; the student types it in the app's "Have a school code?"
// box or the school step after sign-up, and it links that account to the
// school once. Only a sha256 and the last four characters are kept.

// No 0/O, 1/I/L, so a code read aloud or off paper isn't mistyped.
export const APP_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const APP_CODE_LENGTH = 8
export const APP_CODE_DAYS = 14
export const MAX_OPEN_APP_CODES = 300
export const MAX_APP_CODE_LABEL = 80

export function generateAppCode() {
  let s = ''
  for (let i = 0; i < APP_CODE_LENGTH; i += 1) s += APP_CODE_ALPHABET[randomInt(APP_CODE_ALPHABET.length)]
  return `${s.slice(0, 4)}-${s.slice(4)}`
}

/** The code as typed (any case, spaces, dashes) → its 8 characters, or null. */
export function appCodeFrom(typed) {
  const s = String(typed || '').toUpperCase().replace(/[\s-]/g, '')
  if (s.length !== APP_CODE_LENGTH) return null
  for (const ch of s) if (!APP_CODE_ALPHABET.includes(ch)) return null
  return s
}

export const hashAppCode = (code) => createHash('sha256').update(`student-app-code:${code}`).digest('hex')

export function readAppCodeLabel(raw) {
  const label = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (label.length > MAX_APP_CODE_LABEL) return { error: `Keep the name under ${MAX_APP_CODE_LABEL} characters.` }
  return { label: label || null }
}

/** WHERE clause for a code that can still be used. */
export const APP_CODE_OPEN_SQL = 'used_at IS NULL AND cancelled_at IS NULL AND expires_at > now()'
