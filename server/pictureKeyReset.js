// Resetting someone's picture key with our team's help (Find a user): we
// email them a PIN, they read it out to the admin, and once it matches they
// get a one-time link (24 hours) to pick a new picture key, which also needs
// their password. Inbox + the admin on the line + their password, never the
// inbox alone. Only hashes are stored.
import crypto from 'node:crypto'
import { query } from './db.js'
import bcrypt from './bcrypt.js'
import { sendEmail, emailFooterHtml, hasEmail } from './email.js'
import { generateNumericCode } from './ids.js'
import { escapeHtml } from './html.js'
import { et } from './emailStrings.js'

export const PIN_MINUTES = 30
export const PIN_TRIES = 5
export const LINK_HOURS = 24

const mailable = (email) => !/@test\.com$/i.test(String(email || ''))
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')
function siteUrl() {
  return (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
}
const hi = (lang, name) => et(lang, 'Hi {name},', { name: escapeHtml(String(name || '').split(' ')[0] || 'there') })

export function pinEmail({ name, language, code }) {
  const t = (text, vars) => et(language, text, vars)
  return {
    subject: t('Your PIN to reset your VolunTrack picture key'),
    html: `<p>${hi(language, name)}</p>
<p>${t('The VolunTrack team is helping you reset your picture key. Tell them this PIN:')}</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
<p>${t('It works for 30 minutes. If you didn’t ask for this, don’t share it.')}</p>
${emailFooterHtml(language)}`,
  }
}

export function linkEmail({ name, language, link }) {
  const t = (text, vars) => et(language, text, vars)
  return {
    subject: t('Reset your VolunTrack picture key'),
    html: `<p>${hi(language, name)}</p>
<p>${t('Open this link to pick a new picture key. It works once, for 24 hours. You’ll also need your password.')}</p>
<p><a href="${link}">${t('Reset my picture key')}</a></p>
<p>${t('If you didn’t ask for this, ignore this email; your picture key stays the same.')}</p>
${emailFooterHtml(language)}`,
  }
}

/** → { ok, sentTo } or { status, error }. One PIN a minute. */
export async function sendPictureResetPin(userId) {
  const devLog = !hasEmail() && process.env.NODE_ENV !== 'production'
  const { rows: [u] } = await query('SELECT id, name, email, language, picture_key_hash FROM users WHERE id = $1', [String(userId)])
  if (!u) return { status: 404, error: 'No account with that ID.' }
  if (!u.picture_key_hash) return { status: 409, error: 'They don’t have a picture key.' }
  if (!u.email) return { status: 400, error: 'This account has no email address to send a PIN to.' }
  if (!hasEmail() && !devLog) return { status: 503, error: 'Email isn’t working right now, so no PIN can be sent. Try again later.' }
  const code = generateNumericCode(6)
  const { rowCount } = await query(
    `UPDATE users SET picture_reset_pin_hash = $2, picture_reset_pin_expires_at = now() + interval '${PIN_MINUTES} minutes',
            picture_reset_pin_tries = 0, picture_reset_pin_sent_at = now()
      WHERE id = $1 AND (picture_reset_pin_sent_at IS NULL OR picture_reset_pin_sent_at < now() - interval '1 minute')`,
    [u.id, await bcrypt.hash(code, 10)],
  )
  if (!rowCount) return { status: 409, error: 'A PIN was just sent. Wait a minute before sending a new one.' }
  if (devLog || !mailable(u.email)) {
    console.log(`[dev] picture key reset PIN for ${u.email}: ${code}`)
  } else {
    const r = await sendEmail({ to: u.email, priority: 'high', ...pinEmail({ name: u.name, language: u.language, code }) }).catch(() => null)
    if (!r?.sent) {
      await query('UPDATE users SET picture_reset_pin_hash = NULL, picture_reset_pin_sent_at = NULL WHERE id = $1', [u.id])
      return { status: 502, error: 'The PIN email couldn’t be sent. Try again in a few minutes.' }
    }
  }
  return { ok: true, sentTo: u.email }
}

/** Checks the PIN they read out; when it matches, emails them the reset link. → { ok, sentTo } or { status, error }. */
export async function checkPictureResetPin(userId, pin) {
  const code = String(pin || '').replace(/\D/g, '')
  if (code.length !== 6) return { status: 400, error: 'Type the 6-digit PIN they read out to you.' }
  // The try is counted in the same UPDATE, so guesses in parallel can't beat the limit.
  const { rows: [u] } = await query(
    `UPDATE users SET picture_reset_pin_tries = picture_reset_pin_tries + 1
      WHERE id = $1 AND picture_reset_pin_hash IS NOT NULL AND picture_reset_pin_expires_at > now() AND picture_reset_pin_tries < ${PIN_TRIES}
      RETURNING id, name, email, language, picture_reset_pin_hash, picture_reset_pin_tries`,
    [String(userId)],
  )
  if (!u) return { status: 409, error: 'There’s no PIN waiting for this account (it expired or had too many wrong tries). Email them a new one.' }
  if (!(await bcrypt.compare(code, u.picture_reset_pin_hash))) {
    const left = PIN_TRIES - u.picture_reset_pin_tries
    return { status: 400, error: left > 0 ? `That PIN isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That PIN isn’t right, and that was the last try. Email them a new one.' }
  }
  const token = crypto.randomBytes(32).toString('hex')
  await query(
    `UPDATE users SET picture_reset_pin_hash = NULL, picture_reset_pin_expires_at = NULL, picture_reset_pin_tries = 0,
            picture_reset_token_hash = $2, picture_reset_token_expires_at = now() + interval '${LINK_HOURS} hours'
      WHERE id = $1`,
    [u.id, sha(token)],
  )
  const link = `${siteUrl()}/picture-key-reset?token=${token}`
  if (!hasEmail() || !mailable(u.email)) {
    console.log(`[dev] picture key reset link for ${u.email}: ${link}`)
  } else {
    const r = await sendEmail({ to: u.email, priority: 'high', ...linkEmail({ name: u.name, language: u.language, link }) }).catch(() => null)
    if (!r?.sent) return { status: 502, error: 'The PIN was right, but the link email couldn’t be sent. Email them a new PIN and try again.' }
  }
  return { ok: true, sentTo: u.email }
}

/** The account a reset link belongs to, while it's still good. */
export async function accountForResetToken(token) {
  if (!/^[0-9a-f]{64}$/.test(String(token || ''))) return null
  const { rows: [u] } = await query(
    `SELECT id, name, email, language, password_hash FROM users
      WHERE picture_reset_token_hash = $1 AND picture_reset_token_expires_at > now()`,
    [sha(token)],
  )
  return u || null
}

/** Spends the link: only one request can (conditional UPDATE). Returns true when it did. */
export async function spendResetToken(userId, token, newHash, sets = null) {
  const { rowCount } = await query(
    `UPDATE users SET picture_key_hash = $3, picture_key_sets = $4, picture_key_failed = 0, picture_key_locked_until = NULL,
            picture_reset_token_hash = NULL, picture_reset_token_expires_at = NULL
      WHERE id = $1 AND picture_reset_token_hash = $2 AND picture_reset_token_expires_at > now()`,
    [userId, sha(token), newHash, sets ? JSON.stringify(sets) : null],
  )
  return rowCount === 1
}
