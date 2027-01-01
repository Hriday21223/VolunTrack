// "They said yes" on a booked call (#1917): makes the school's or
// organization's account from what was typed when booking, and emails that
// address one link to choose a password. Nobody can sign in until then, and
// the Terms come at the first sign-in (LegalUpdateGate), so nothing is agreed
// to for them. A school plan or organization starts unpaid, as with an invite.
import { randomInt } from 'node:crypto'
import { query, getPool, nextAccountCode, assignReferralCode } from './db.js'
import { uid, generateToken } from './ids.js'
import { setupHash } from './setupLink.js'
import { fillFoundingNumbers } from './foundingClubs.js'
import { sendAccountReadyEmail } from './bookingEmails.js'

export const ACCOUNT_LINK_DAYS = 3
export const ACCOUNT_PLANS = ['school', 'club']

/** A school code like "lhs-48213" from the school's name. Pure. */
export function codeFromName(name, number) {
  const words = String(name).normalize('NFD').toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 6) : (words[0] || '').slice(0, 6)
  return `${letters.length >= 2 ? letters : 'school'}-${number}`
}

async function freeSchoolCode(name) {
  for (let i = 0; i < 20; i++) {
    const pin = codeFromName(name, randomInt(10000, 100000))
    if (!(await query('SELECT 1 FROM schools WHERE pin = $1', [pin])).rowCount) return pin
  }
  throw new Error('no free school code')
}

const problem = (status, error) => ({ status, error })
const HAS_ACCOUNT = 'That email already has a VolunTrack account, so there is nothing to make.'

/**
 * Makes the account, or sends a new link when it was made but its password
 * isn't chosen yet. `b` is from loadBooking(). → { emailSent } or { status, error }.
 */
export async function makeBookingAccount(b, { adminId, plan }) {
  const org = b.kind === 'org'
  if (!org && !ACCOUNT_PLANS.includes(plan)) return problem(400, 'Pick the school plan or the free club.')
  const email = b.guestEmail.trim().toLowerCase()
  const token = generateToken()
  const code = await nextAccountCode(org ? 'organizations' : 'schools')
  const pin = org ? null : await freeSchoolCode(b.withName)
  const entityId = uid(org ? 'org' : 'sch')
  let made = false
  let schoolPin = pin
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    // Two presses at once: the second waits here, then sees the account.
    const { rows: [row] } = await client.query('SELECT status, account_user_id FROM admin_bookings WHERE id = $1 FOR UPDATE', [b.id])
    const stop = async (status, error) => { await client.query('ROLLBACK'); return problem(status, error) }
    if (!row || row.status !== 'booked') return await stop(409, 'That call was cancelled.')
    if (row.account_user_id) {
      const { rows: [u] } = await client.query(
        `UPDATE users SET setup_token_hash = $2, setup_expires_at = now() + make_interval(days => $3)
          WHERE id = $1 AND password_hash IS NULL AND role IN ('school', 'org')
          RETURNING (SELECT pin FROM schools WHERE id = users.school_id) AS pin`,
        [row.account_user_id, setupHash(token), ACCOUNT_LINK_DAYS])
      if (!u) return await stop(409, 'They already chose their password, so the account is theirs now.')
      schoolPin = u.pin
    } else {
      if ((await client.query('SELECT 1 FROM users WHERE email_key(email) = email_key($1)', [email])).rowCount) return await stop(409, HAS_ACCOUNT)
      if (org) {
        await client.query('INSERT INTO organizations (id, name, contact_email, account_code, profile_phone) VALUES ($1, $2, $3, $4, $5)',
          [entityId, b.withName, email, code, b.phone || null])
      } else {
        await client.query('INSERT INTO schools (id, name, pin, contact_email, account_code, plan) VALUES ($1, $2, $3, $4, $5, $6)',
          [entityId, b.withName, pin, email, code, plan])
      }
      const userId = uid('usr')
      await client.query(
        `INSERT INTO users (id, role, name, email, password_hash, ${org ? 'organization_id' : 'school_id'}, setup_token_hash, setup_expires_at, language)
         VALUES ($1, $2, $3, $4, NULL, $5, $6, now() + make_interval(days => $7), $8)`,
        [userId, org ? 'org' : 'school', b.withName, email, entityId, setupHash(token), ACCOUNT_LINK_DAYS, b.language || null])
      await client.query('INSERT INTO admin_customer_notes (id, kind, entity_id, author_id, body) VALUES ($1, $2, $3, $4, $5)',
        [uid('note'), org ? 'organization' : 'school', entityId, adminId, `Account made after a call. Contact: ${b.guestName}, ${email}${b.phone ? `, ${b.phone}` : ''}`.slice(0, 1000)])
      await client.query('UPDATE admin_bookings SET account_user_id = $2 WHERE id = $1', [b.id, userId])
      made = true
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (error.code === '23505' && /email/.test(error.constraint || '')) return problem(409, HAS_ACCOUNT)
    throw error
  } finally {
    client.release()
  }
  if (made) {
    await assignReferralCode(org ? 'organizations' : 'schools', entityId, b.withName).catch((e) => console.error('referral code failed:', e.message))
    if (!org) await fillFoundingNumbers().catch((e) => console.error('founding club number failed:', e.message))
  }
  const sent = await sendAccountReadyEmail(b, { token, days: ACCOUNT_LINK_DAYS, pin: schoolPin }).catch((e) => ({ sent: false, error: e.message }))
  if (sent?.sent === false) console.error('account ready email failed:', sent.error)
  return { emailSent: sent?.sent !== false }
}
