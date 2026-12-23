// Supervisor sign-off checks (#1780). Pure helpers, tested in
// tests/signoffChecks.test.js; the routes are in server.js.
//
// - A link the student sent themselves (delivery = 'student') could be opened
//   by the student, so approving it first needs a 6-digit code emailed to the
//   supervisor's address (CODE_*).
// - Approving asks for the signer's typed full name and a statement.
// - A decline can carry a reason for the student.
// - After approving, the supervisor is emailed a receipt whose link withdraws
//   the approval for WITHDRAW_DAYS.
// - signoffFlags() notes things a school may want to look at; they never block
//   a sign-off.
import { createHash, randomInt } from 'node:crypto'

export const CODE_MINUTES = 10
export const CODE_TRIES = 5
export const CODE_RESEND_SECONDS = 60
export const WITHDRAW_DAYS = 30
export const FAST_SECONDS = 120
export const NAME_MAX = 120
export const REASON_MAX = 300

export const ATTEST_TEXT = 'I supervised this work and confirm it happened as described.'

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

// The signer's typed full name: 2–120 characters with at least one letter.
export function cleanSignerName(value) {
  const name = squash(value).slice(0, NAME_MAX)
  if (name.length < 2 || !/\p{L}/u.test(name)) return null
  return name
}

export function cleanReason(value) {
  const reason = squash(value).slice(0, REASON_MAX)
  return reason || null
}

export function newCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

export function codeHash(token, code) {
  return createHash('sha256').update(`voluntrack-signoff-code:${token}:${String(code ?? '').replace(/\D/g, '')}`).digest('hex')
}

export function withdrawHash(token) {
  return createHash('sha256').update(`voluntrack-signoff-withdraw:${token}`).digest('hex')
}

// A network address, scrambled with a server secret so it can be compared
// but not read back.
export function ipFingerprint(ip, secret = process.env.JWT_SECRET || '') {
  if (!ip) return null
  return createHash('sha256').update(`voluntrack-signoff-ip:${secret}:${String(ip).replace(/^::ffff:/, '')}`).digest('hex').slice(0, 32)
}

// "jane@school.org" -> "j***@school.org"
export function maskEmail(email) {
  const [user, domain] = String(email || '').split('@')
  if (!user || !domain) return ''
  return `${user[0]}***@${domain}`
}

// Does approving this request still need the emailed code?
export function needsEmailCode(row) {
  return row?.delivery === 'student' && !row?.email_confirmed_at
}

const sameName = (a, b) => squash(a).toLowerCase() !== '' && squash(a).toLowerCase() === squash(b).toLowerCase()

/**
 * Things a school may want to look at, as codes:
 * same_network — signed from the network the student asked from;
 * signed_fast — signed within FAST_SECONDS of the request;
 * student_name — the typed name is the student's own.
 */
export function signoffFlags({ requestIp, signerIp, createdAt, signedAt = new Date(), signerName, studentName }) {
  const flags = []
  if (requestIp && signerIp && requestIp === signerIp) flags.push('same_network')
  if (createdAt && new Date(signedAt).getTime() - new Date(createdAt).getTime() < FAST_SECONDS * 1000) flags.push('signed_fast')
  if (signerName && sameName(signerName, studentName)) flags.push('student_name')
  return flags
}

export const FLAG_TEXT = {
  same_network: 'signed from the same network the student asked from',
  signed_fast: 'signed within 2 minutes of the request',
  student_name: 'the name typed is the student’s own',
}

// One line for the approval history: who signed and how it was checked.
export function signoffNote({ signerName, emailConfirmed, flags = [], reason = null }) {
  const parts = []
  if (signerName) parts.push(`Signed as ${signerName}`)
  if (emailConfirmed) parts.push('email code confirmed')
  const checks = flags.map((f) => FLAG_TEXT[f]).filter(Boolean)
  if (checks.length) parts.push(`Worth a look: ${checks.join('; ')}`)
  if (reason) parts.push(`Reason: ${reason}`)
  return parts.join(' · ') || null
}
