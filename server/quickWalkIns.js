// Quick check-in without an account (#1199): someone who turns up at an event
// with no VolunTrack account types their name and email (13 or older) on the
// kiosk, or on their phone after scanning the event's QR code, and is checked
// in on the spot. It is a sign-up without an account
// (public_task_email_signups, routes/emailSignups.js) with `walk_in` set, so
// everything after is the same as for those: it counts as a spot, shows on the
// organizer's My Tasks, and the organizer's *Save and send certificate*
// (prefilled with the times recorded here) emails the certificate and the
// signed service record. Rows are deleted 30 days after the event.
//
// Their email is checked first (#1210): a 6-digit code is emailed to it and
// they're checked in only once they type it, so a typo can't send their
// certificate to a stranger. At most 5 codes per address per event, one every
// 3 minutes (#1212); 10 minutes and 5 tries each.
//
// Their volunteer badge (badge_code, the same /badge/<code> staff page as
// sign-ups without an account) shows on the phone that checked in, or on a
// phone that scans the code the kiosk shows after checking in.
//
// Checking out: the kiosk shows a 6-digit PIN once (hashed like kiosk PINs,
// 5 wrong tries lock it until the organizer unlocks it); a phone keeps a
// random token (only its sha256 is stored) and checks out by scanning again.
// Nothing is emailed at check-in, so this can't be used to fill an inbox.
//
// The same rules as walk-ins with an account (server/walkIns.js): only on the
// event day, when walk-ins are on, and not for events with a waiver, shifts,
// an age limit, a parent who must come, or a suspended organizer, or when full.
import crypto from 'crypto'
import { getPool, query } from './db.js'
import { uid, generateToken } from './ids.js'
import { SPOTS_USED_SQL } from './spots.js'
import { newBadgeCode } from './badge.js'
import { sendQuickCheckinCode, hasEmail, forLog } from './email.js'

export const QUICK_MAX_FAILS = 5
export const QUICK_CHECKOUT_AFTER_MS = 10 * 60 * 1000
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const TOKEN_RE = /^[a-f0-9]{64}$/
const ASK = 'Ask the organizer to add you.'

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')
// The same scheme as kiosk PINs (kioskPinHash in routes/school.js).
export const quickPinHash = (signupId, pin) => sha256(`voluntrack-kiosk:${signupId}:${pin}`)

/** { name, email } from a request body, or { error }. */
export function readQuickWalkIn(body) {
  const name = String(body?.name || '').replace(/\s+/g, ' ').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  if (name.length < 2 || name.length > 80) return { error: 'Enter your name.' }
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: 'Enter a valid email address.' }
  if (body?.over13 !== true) return { error: 'Under 13? Ask the organizer to check you in.', under13: true }
  return { name, email }
}

// Quarter hours between in and out, at least a quarter, at most a day.
export function quickHours(inAt, outAt) {
  const quarters = Math.round((new Date(outAt) - new Date(inAt)) / (15 * 60 * 1000))
  return Math.min(24, Math.max(1, quarters) / 4)
}

/**
 * Checks in a walk-in without an account. → { ok: true, signupId, name, pin,
 * token, checkedInAt } or { ok: false, status, error }.
 */
export async function quickWalkIn(taskId, { name, email, language = null }, { dryRun = false } = {}) {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query(
      `SELECT t.id, t.title, t.status, t.slots_total, t.allow_walkins, t.min_age, t.young_need_parent, t.waiver_text, t.is_online,
              t.date BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 1 AS today,
              EXISTS (SELECT 1 FROM public_task_shifts sh WHERE sh.task_id = t.id) AS has_shifts,
              (SELECT posting_suspended_at IS NOT NULL FROM users WHERE id = t.created_by) AS host_suspended
         FROM public_tasks t WHERE t.id = $1 FOR UPDATE OF t`,
      [taskId],
    )
    const t = rows[0]
    const refuse = async (status, error) => { await client.query('ROLLBACK'); return { ok: false, status, error } }
    if (!t || t.status === 'cancelled' || t.is_online) return refuse(400, 'This event isn’t taking walk-ins.')
    if (!t.today) return refuse(400, 'Check-in only works on the day of the event.')
    if (!t.allow_walkins) return refuse(403, `This event doesn’t take walk-ins. ${ASK}`)
    if (t.host_suspended) return refuse(403, 'This event isn’t available.')
    if (t.waiver_text) return refuse(403, `This event needs a signed waiver first. ${ASK}`)
    if (t.has_shifts) return refuse(403, `This event has shifts to pick from. ${ASK}`)
    if (t.min_age != null) return refuse(403, `This event has an age limit. ${ASK}`)
    if (t.young_need_parent) return refuse(403, `This event needs a parent’s OK. ${ASK}`)

    const { rows: mine } = await client.query(
      'SELECT id, confirmed_at, cancelled_at, checked_in_at FROM public_task_email_signups WHERE task_id = $1 AND email = $2 FOR UPDATE',
      [t.id, email],
    )
    const existing = mine[0]
    const holdsSpot = existing && existing.confirmed_at && !existing.cancelled_at
    if (holdsSpot && existing.checked_in_at) return refuse(409, 'That email is already checked in. Tap your name on the kiosk to check out.')
    if (!holdsSpot) {
      const { rows: used } = await client.query(`SELECT ${SPOTS_USED_SQL('$1')} AS n`, [t.id])
      if (t.slots_total && used[0].n >= Number(t.slots_total)) return refuse(409, `This event is full. ${ASK}`)
    }

    if (dryRun) { await client.query('ROLLBACK'); return { ok: true, title: t.title } }

    const id = existing ? existing.id : uid('esu')
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    const token = generateToken()
    const { rows: saved } = existing
      ? await client.query(
        `UPDATE public_task_email_signups
            SET name = CASE WHEN confirmed_at IS NOT NULL AND cancelled_at IS NULL THEN name ELSE $2 END,
                confirmed_at = CASE WHEN confirmed_at IS NOT NULL AND cancelled_at IS NULL THEN confirmed_at ELSE now() END,
                cancelled_at = NULL, walk_in = true, checked_in_at = now(), checked_out_at = NULL,
                kiosk_pin_hash = $3, kiosk_pin_fails = 0, phone_token_hash = $4, language = COALESCE($5, language),
                badge_code = COALESCE(badge_code, $6)
          WHERE id = $1 RETURNING name, checked_in_at, badge_code`,
        [id, name, quickPinHash(id, pin), sha256(token), language, newBadgeCode()],
      )
      : await client.query(
        `INSERT INTO public_task_email_signups
           (id, task_id, name, email, language, token_hash, confirmed_at, walk_in, checked_in_at, kiosk_pin_hash, phone_token_hash, badge_code)
         VALUES ($1, $2, $3, $4, $5, $6, now(), true, now(), $7, $8, $9) RETURNING name, checked_in_at, badge_code`,
        [id, t.id, name, email, language, sha256(generateToken()), quickPinHash(id, pin), sha256(token), newBadgeCode()],
      )
    await client.query('COMMIT')
    return { ok: true, signupId: id, name: saved[0].name, pin, token, checkedInAt: saved[0].checked_in_at, badgeCode: saved[0].badge_code, title: t.title }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

const CODE_TTL_MINUTES = 10
export const CODE_MAX_SENDS = 5
export const CODE_MAX_TRIES = 5

/**
 * Emails a check-in code to a walk-in's address after checking they could
 * check in. → { ok: true } or { ok: false, status, error }.
 */
export async function quickSendCode(taskId, { name, email, language = null }) {
  const check = await quickWalkIn(taskId, { name, email, language }, { dryRun: true })
  if (!check.ok) return check
  query("DELETE FROM public_task_quick_codes WHERE expires_at < now() - interval '1 day'").catch(() => {})
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
  const { rows } = await query(
    `INSERT INTO public_task_quick_codes (task_id, email, code_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))
     ON CONFLICT (task_id, email) DO UPDATE
       SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0,
           sends = public_task_quick_codes.sends + 1, sent_at = now()
       WHERE public_task_quick_codes.sent_at < now() - interval '3 minutes'
         AND public_task_quick_codes.sends < $5
     RETURNING sends`,
    [taskId, email, sha256(`${taskId}:${email}:${code}`), CODE_TTL_MINUTES, CODE_MAX_SENDS],
  )
  if (!rows[0]) {
    const { rows: c } = await query(
      'SELECT sends, sent_at, expires_at > now() AS live, attempts FROM public_task_quick_codes WHERE task_id = $1 AND email = $2',
      [taskId, email],
    )
    // A code sent moments ago that still works: they went back to fix the
    // form, or scanned the event code again. Take them to the code step
    // (with the real wait left) instead of leaving them stuck (#1221).
    if (c[0] && c[0].sends < CODE_MAX_SENDS && c[0].live && c[0].attempts < CODE_MAX_TRIES) {
      return { ok: true, alreadySent: true, sentAt: c[0].sent_at }
    }
    return c[0]?.sends >= CODE_MAX_SENDS
      ? { ok: false, status: 409, error: 'Too many codes for this email. Ask the organizer to check you in.' }
      : { ok: false, status: 409, error: 'A code was just sent. Wait 3 minutes before asking for another.' }
  }
  if (!hasEmail() || email.endsWith('@test.com')) {
    console.log(`[dev] Quick check-in code for ${forLog(email.replace(/(.).*@/, '$1***@'))}: ${code}`)
    return { ok: true, sentAt: new Date().toISOString() }
  }
  const sent = await sendQuickCheckinCode({ to: email, language, code, title: check.title })
  if (!sent?.sent) {
    // Nothing went out, so nothing to wait for: a retry can send at once.
    await query("UPDATE public_task_quick_codes SET sent_at = now() - interval '1 day', expires_at = now(), sends = sends - 1 WHERE task_id = $1 AND email = $2", [taskId, email])
    return { ok: false, status: 502, error: 'We couldn’t send the code. Check the email address and try again.' }
  }
  return { ok: true, sentAt: new Date().toISOString() }
}

/** Checks a typed code (spends it when right). → { ok: true } or { ok: false, status, error }. */
export async function quickCheckCode(taskId, email, code) {
  const value = String(code || '').trim()
  // The try is counted before checking, so guesses in parallel can't skip it.
  const { rows } = await query(
    `UPDATE public_task_quick_codes SET attempts = attempts + 1
      WHERE task_id = $1 AND email = $2 AND attempts < $3
      RETURNING code_hash, expires_at < now() AS expired, attempts`,
    [taskId, email, CODE_MAX_TRIES],
  )
  const r = rows[0]
  if (!r) return { ok: false, status: 400, error: 'Ask for a new code.', newCode: true }
  if (r.expired) return { ok: false, status: 400, error: 'That code has expired. Ask for a new one.', newCode: true }
  const given = Buffer.from(sha256(`${taskId}:${email}:${value}`))
  if (!/^\d{6}$/.test(value) || !crypto.timingSafeEqual(given, Buffer.from(r.code_hash))) {
    const left = CODE_MAX_TRIES - r.attempts
    return left > 0
      ? { ok: false, status: 401, error: `That code isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` }
      : { ok: false, status: 400, error: 'Too many wrong codes. Ask for a new one.', newCode: true }
  }
  await query('DELETE FROM public_task_quick_codes WHERE task_id = $1 AND email = $2', [taskId, email])
  return { ok: true }
}

// Checks a checked-in walk-in out. → the kiosk's answer shape.
async function checkOut(row) {
  if (!row.checked_in_at) return { status: 400, body: { error: 'You aren’t checked in yet.' } }
  if (row.checked_out_at) return { status: 200, body: { state: 'done', hours: quickHours(row.checked_in_at, row.checked_out_at) } }
  if (Date.now() - new Date(row.checked_in_at).getTime() < QUICK_CHECKOUT_AFTER_MS) {
    return { status: 200, body: { state: 'checked_in', tooSoon: true, checkedInAt: row.checked_in_at } }
  }
  const { rows } = await query(
    'UPDATE public_task_email_signups SET checked_out_at = now() WHERE id = $1 AND checked_out_at IS NULL RETURNING checked_in_at, checked_out_at',
    [row.id],
  )
  if (!rows[0]) return { status: 200, body: { state: 'done' } }
  return { status: 200, body: { state: 'checked_out', hours: quickHours(rows[0].checked_in_at, rows[0].checked_out_at), guest: true } }
}

const ROW_COLS = 'id, name, checked_in_at, checked_out_at, kiosk_pin_hash, kiosk_pin_fails'
const LIVE = 'confirmed_at IS NOT NULL AND cancelled_at IS NULL'

/** A walk-in's name tapped on the kiosk: { pin } | { unlock: true }. → { status, body }. */
export async function quickKioskPin(taskId, signupId, body, { organizer = false } = {}) {
  const { rows } = await query(`SELECT ${ROW_COLS} FROM public_task_email_signups WHERE id = $1 AND task_id = $2 AND ${LIVE}`, [signupId, taskId])
  const row = rows[0]
  if (!row || !row.kiosk_pin_hash) return { status: 404, body: { error: 'Signup not found.' } }
  if (body?.unlock === true) {
    if (!organizer) return { status: 403, body: { error: 'Ask the organizer: they can do this on their own device.', organizerOnly: true } }
    await query('UPDATE public_task_email_signups SET kiosk_pin_fails = 0 WHERE id = $1', [row.id])
    return { status: 200, body: { state: 'unlocked' } }
  }
  if (row.kiosk_pin_fails >= QUICK_MAX_FAILS) return { status: 423, body: { error: 'Too many wrong PINs. Ask the organizer to unlock your name.', locked: true } }
  const pin = String(body?.pin || '')
  const given = Buffer.from(quickPinHash(row.id, pin))
  const ok = /^\d{6}$/.test(pin) && crypto.timingSafeEqual(given, Buffer.from(row.kiosk_pin_hash))
  if (!ok) {
    const { rows: f } = await query('UPDATE public_task_email_signups SET kiosk_pin_fails = kiosk_pin_fails + 1 WHERE id = $1 RETURNING kiosk_pin_fails', [row.id])
    const left = QUICK_MAX_FAILS - f[0].kiosk_pin_fails
    return { status: 401, body: { error: left > 0 ? `That PIN isn't right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong PINs. Ask the organizer to unlock your name.', locked: left <= 0, pinRequired: left > 0 } }
  }
  await query('UPDATE public_task_email_signups SET kiosk_pin_fails = 0 WHERE id = $1', [row.id])
  return checkOut(row)
}

/** A phone that checked in scans again to check out with its token. → { status, body }. */
export async function quickPhoneCheckout(taskId, token) {
  if (!TOKEN_RE.test(String(token || ''))) return { status: 404, body: { error: 'We couldn’t find your check-in. Check out on the kiosk with your PIN.' } }
  const { rows } = await query(
    `SELECT ${ROW_COLS} FROM public_task_email_signups WHERE task_id = $1 AND phone_token_hash = $2 AND ${LIVE}`,
    [taskId, sha256(token)],
  )
  if (!rows[0]) return { status: 404, body: { error: 'We couldn’t find your check-in. Check out on the kiosk with your PIN.' } }
  return checkOut(rows[0])
}

/** The phone's own check-in, from its token: { name, title, checkedInAt, checkedOutAt, badgeCode } or null. */
export async function quickMe(taskId, token) {
  if (!TOKEN_RE.test(String(token || ''))) return null
  const { rows } = await query(
    `SELECT es.name, es.checked_in_at, es.checked_out_at, es.badge_code, t.title
       FROM public_task_email_signups es JOIN public_tasks t ON t.id = es.task_id
      WHERE es.task_id = $1 AND es.phone_token_hash = $2 AND es.confirmed_at IS NOT NULL AND es.cancelled_at IS NULL`,
    [taskId, sha256(token)],
  )
  const r = rows[0]
  return r ? { name: r.name, title: r.title, checkedInAt: r.checked_in_at, checkedOutAt: r.checked_out_at, badgeCode: r.badge_code } : null
}

/** Walk-ins without an account for the kiosk's list and the QR screen. */
export async function quickWalkInsFor(taskId) {
  const { rows } = await query(
    `SELECT ${ROW_COLS} FROM public_task_email_signups WHERE task_id = $1 AND ${LIVE} AND walk_in ORDER BY name`,
    [taskId],
  )
  return rows
}
