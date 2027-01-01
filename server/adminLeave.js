import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'
import { sendEmail, emailFooterHtml } from './email.js'
import { et, emailLang, DATE_LOCALES } from './emailStrings.js'
import { languageForUser, etn } from './adminEmailLang.js'
import { escapeHtml } from './html.js'
import { adminAccess, emailMainAdmin } from './adminPermissions.js'
import { notifyMainAdmin, notifyAdmins } from './adminNotify.js'
import { sameSideSql } from './mainAdmin.js'

// Admin time off (#1243), like leave requests in Workday: a co-admin asks for
// days off, the main admin approves or declines, and approved days turn on
// away mode (#1236) for exactly those Chicago dates. The main admin's own
// time off needs nobody's OK. Kept on the server (admin_leave_requests).
export const TZ = 'America/Chicago'
export const MAX_LEAVE_DAYS = 60
export const MAX_AHEAD_DAYS = 365
export const MAX_REASON = 300
const TODAY = `(now() AT TIME ZONE '${TZ}')::date`

const DAY = /^\d{4}-\d{2}-\d{2}$/
const dayNum = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5
const realDay = (s) => DAY.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s)

/** Checks a request; `today` is the Chicago date (YYYY-MM-DD). Pure, for tests. */
export function readLeave(body, today) {
  const startsOn = String(body?.startsOn || '')
  const endsOn = String(body?.endsOn || '')
  const reason = String(body?.reason || '').replace(/\s+/g, ' ').trim()
  if (!realDay(startsOn) || !realDay(endsOn)) return { error: 'Pick the first and last day.' }
  if (dayNum(startsOn) < dayNum(today)) return { error: 'The first day can’t be in the past.' }
  if (dayNum(endsOn) < dayNum(startsOn)) return { error: 'The last day comes before the first day.' }
  if (dayNum(endsOn) - dayNum(startsOn) + 1 > MAX_LEAVE_DAYS) return { error: `Ask for at most ${MAX_LEAVE_DAYS} days at a time.` }
  if (dayNum(startsOn) - dayNum(today) > MAX_AHEAD_DAYS) return { error: 'Ask at most a year ahead.' }
  if (!reason) return { error: 'Add a short reason.' }
  if (reason.length > MAX_REASON) return { error: `Keep the reason under ${MAX_REASON} characters.` }
  // A half day (#1277) is one day only; it takes half a day's pay.
  const halfDay = body?.halfDay === true
  if (halfDay && startsOn !== endsOn) return { error: 'A half day is one day: pick the same first and last day.' }
  return { startsOn, endsOn, reason, days: dayNum(endsOn) - dayNum(startsOn) + 1, ...(halfDay ? { halfDay: true } : {}) }
}

export const dayLabel = (d, lang = 'en') => new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString(DATE_LOCALES[emailLang(lang)], { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })
export const rangeLabel = (a, b, lang = 'en') => (String(a).slice(0, 10) === String(b).slice(0, 10) ? dayLabel(a, lang) : `${dayLabel(a, lang)} – ${dayLabel(b, lang)}`)

export async function chicagoToday() {
  const { rows: [r] } = await query(`SELECT to_char(${TODAY}, 'YYYY-MM-DD') AS d`)
  return r.d
}

// Away mode on: hand back open Inbox threads, off the help desk. leaveId
// marks away that time off turned on, so only that can turn it off again.
export async function goAway(adminId, note, leaveId = null) {
  const { rows: [u] } = await query(
    `UPDATE users SET admin_away_at = COALESCE(admin_away_at, now()), admin_away_note = $2, help_desk_on = false, admin_away_leave_id = $3
      WHERE id = $1 RETURNING admin_away_at`,
    [adminId, note || null, leaveId],
  )
  const { rowCount } = await query(
    `UPDATE contact_thread_state SET assigned_to = NULL, updated_by = $1, updated_at = now()
      WHERE assigned_to = $1 AND status <> 'done'`,
    [adminId],
  )
  return { since: u?.admin_away_at, handedBack: rowCount }
}

export async function comeBack(adminId) {
  await query('UPDATE users SET admin_away_at = NULL, admin_away_note = NULL, admin_away_leave_id = NULL WHERE id = $1', [adminId])
}

export const leaveJson = (r) => ({
  id: r.id, adminId: r.admin_id, name: r.name || null, startsOn: r.starts_s, endsOn: r.ends_s,
  halfDay: Boolean(r.half_day), reason: r.reason, status: r.status, decidedBy: r.decided_name || null, decidedAt: r.decided_at, note: r.decline_note || null, createdAt: r.created_at,
})

// Dates as text: node-pg would turn a DATE into a Date at the server's local midnight.
const SELECT = `SELECT l.*, to_char(l.starts_on, 'YYYY-MM-DD') AS starts_s, to_char(l.ends_on, 'YYYY-MM-DD') AS ends_s,
  u.name, d.name AS decided_name FROM admin_leave_requests l
  LEFT JOIN users u ON u.id = l.admin_id LEFT JOIN users d ON d.id = l.decided_by`

/** What the desk shows: my requests, who's off soon, and (main admin) what's waiting. */
export async function leaveFor(adminId) {
  const { isMain } = await adminAccess(adminId)
  const [mine, team, waiting] = await Promise.all([
    query(`${SELECT} WHERE l.admin_id = $1 AND (l.ends_on >= ${TODAY} - 30) ORDER BY l.starts_on DESC LIMIT 20`, [adminId]),
    query(`${SELECT} WHERE l.status = 'approved' AND l.ends_on >= ${TODAY} AND l.starts_on <= ${TODAY} + 60 AND ${sameSideSql('u', '$1')} ORDER BY l.starts_on LIMIT 30`, [adminId]),
    isMain ? query(`${SELECT} WHERE l.status = 'pending' AND l.ends_on >= ${TODAY} ORDER BY l.created_at`) : { rows: [] },
  ])
  return { isMain, mine: mine.rows.map(leaveJson), team: team.rows.map(leaveJson).map((l) => (isMain || l.adminId === adminId ? l : { ...l, reason: null, note: null })), waiting: waiting.rows.map(leaveJson) }
}

/** A new request. → { leave } or { error, status } */
export async function requestLeave(adminId, body, site) {
  const today = await chicagoToday()
  const r = readLeave(body, today)
  if (r.error) return { error: r.error, status: 400 }
  const { rows: clash } = await query(
    `SELECT 1 FROM admin_leave_requests WHERE admin_id = $1 AND status IN ('pending', 'approved')
       AND starts_on <= $3::date AND ends_on >= $2::date`,
    [adminId, r.startsOn, r.endsOn],
  )
  if (clash.length) return { error: 'You already asked for some of those days.', status: 409 }
  const { rows: [{ n }] } = await query(`SELECT COUNT(*)::int AS n FROM admin_leave_requests WHERE admin_id = $1 AND status = 'pending'`, [adminId])
  if (n >= 10) return { error: 'You have 10 requests waiting already.', status: 429 }
  const { isMain } = await adminAccess(adminId)
  const id = uid('leave')
  await query(
    `INSERT INTO admin_leave_requests (id, admin_id, starts_on, ends_on, reason, status, decided_by, decided_at, half_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, adminId, r.startsOn, r.endsOn, r.reason, isMain ? 'approved' : 'pending', isMain ? adminId : null, isMain ? new Date() : null, Boolean(r.halfDay)],
  )
  const { rows: [row] } = await query(`${SELECT} WHERE l.id = $1`, [id])
  if (!isMain) {
    notifyMainAdmin({ kind: 'admin_time_off', title: `${row.name || 'A co-admin'} asked for time off`, body: `${rangeLabel(r.startsOn, r.endsOn)}: ${r.reason}`, link: '/admin/today' })
    emailMainAdmin((lang) => {
      const who = row.name || et(lang, 'A co-admin')
      const when = rangeLabel(r.startsOn, r.endsOn, lang)
      return {
        subject: et(lang, '{name} asked for time off: {when}', { name: who, when }),
        html: `<p>${etn(lang, r.days, '{name} asked for {n} day off, {when}.', '{name} asked for {n} days off, {when}.', { name: `<strong>${escapeHtml(who)}</strong>`, when: escapeHtml(when) })}</p>
<p>${et(lang, 'Reason: {reason}', { reason: escapeHtml(r.reason) })}</p>
<p>${et(lang, '{link} (Time off, at the top).', { link: `<a href="${escapeHtml(site)}/admin">${et(lang, 'Approve or decline it in the admin panel')}</a>` })}</p>`,
      }
    })
  }
  applyLeave().catch(() => {})
  return { leave: leaveJson(row) }
}

// Emails the admin who asked, in their own language: build(lang) => { subject, html }.
async function tell(row, build) {
  const { rows: [u] } = await query('SELECT email FROM users WHERE id = $1', [row.admin_id])
  const to = String(u?.email || '')
  if (!to || to.toLowerCase().endsWith('@test.com')) return
  const lang = await languageForUser(row.admin_id)
  const { subject, html } = build(lang)
  await sendEmail({ to, subject, html: `${html}${emailFooterHtml(lang)}` }).catch((e) => console.error('time off email failed:', e.message))
}

/** Main admin decides a pending request. → { leave } or { error, status } */
export async function decideLeave(id, deciderId, approve, note = '') {
  const cleanNote = String(note || '').replace(/\s+/g, ' ').trim().slice(0, MAX_REASON)
  const { rows: [done] } = await query(
    `UPDATE admin_leave_requests SET status = $2, decided_by = $3, decided_at = now(), decline_note = $4
      WHERE id = $1 AND status = 'pending' RETURNING id`,
    [id, approve ? 'approved' : 'declined', deciderId, approve ? null : (cleanNote || null)],
  )
  if (!done) return { error: 'That request was already answered or cancelled.', status: 409 }
  const { rows: [row] } = await query(`${SELECT} WHERE l.id = $1`, [id])
  const when = rangeLabel(row.starts_s, row.ends_s)
  notifyAdmins([row.admin_id], { kind: 'admin_time_off', title: approve ? 'Your time off is approved' : 'Your time off wasn’t approved', body: cleanNote && !approve ? `${when} — ${cleanNote}` : when, link: '/admin/today' })
  tell(row, (lang) => {
    const w = escapeHtml(rangeLabel(row.starts_s, row.ends_s, lang))
    return approve
      ? {
        subject: et(lang, 'Your time off is approved: {when}', { when: rangeLabel(row.starts_s, row.ends_s, lang) }),
        html: `<p>${et(lang, 'Your time off for {when} is approved. VolunTrack sets you to away for those days, so you won’t be given Inbox conversations or help chats, and turns it off after your last day.', { when: w })}</p>`,
      }
      : {
        subject: et(lang, 'Your time-off request wasn’t approved: {when}', { when: rangeLabel(row.starts_s, row.ends_s, lang) }),
        html: `<p>${et(lang, 'Your request for {when} wasn’t approved.', { when: w })}${cleanNote ? ` ${et(lang, 'Note: {note}', { note: escapeHtml(cleanNote) })}` : ''}</p><p>${et(lang, 'You can ask for other days in the admin panel.')}</p>`,
      }
  })
  if (approve) applyLeave().catch(() => {})
  return { leave: leaveJson(row) }
}

/** The requester cancels a pending request, or approved time off that hasn't ended. */
export async function cancelLeave(id, adminId) {
  const { rows: [done] } = await query(
    `UPDATE admin_leave_requests SET status = 'cancelled', decided_at = COALESCE(decided_at, now())
      WHERE id = $1 AND admin_id = $2 AND (status = 'pending' OR (status = 'approved' AND ends_on >= ${TODAY}))
      RETURNING id`,
    [id, adminId],
  )
  if (!done) return { error: 'That request is already over, answered or cancelled.', status: 409 }
  // Back now if this time off was what set them away.
  await query('UPDATE users SET admin_away_at = NULL, admin_away_note = NULL, admin_away_leave_id = NULL WHERE id = $1 AND admin_away_leave_id = $2', [adminId, id])
  return { ok: true }
}

// Turns away mode on for approved time off that has started, and off again
// after its last day (only away that time off itself turned on). Runs every
// 10 minutes after listen, and after each decision. Never throws.
let running = false
export async function applyLeave() {
  if (!hasDatabase() || running) return
  running = true
  try {
    const { rows: starting } = await query(
      `SELECT l.id, l.admin_id, to_char(l.ends_on, 'YYYY-MM-DD') AS ends_s
         FROM admin_leave_requests l JOIN users u ON u.id = l.admin_id AND u.role = 'admin'
        WHERE l.status = 'approved' AND l.applied_at IS NULL AND l.starts_on <= ${TODAY} AND l.ends_on >= ${TODAY}`,
    )
    // Once per time off: someone who presses "I'm back" early stays back.
    for (const l of starting) {
      const { rowCount } = await query('UPDATE admin_leave_requests SET applied_at = now() WHERE id = $1 AND applied_at IS NULL', [l.id])
      if (rowCount) await goAway(l.admin_id, `On time off until ${dayLabel(l.ends_s)}`, l.id)
    }
    await query(
      `UPDATE users u SET admin_away_at = NULL, admin_away_note = NULL, admin_away_leave_id = NULL
        WHERE u.admin_away_leave_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM admin_leave_requests l WHERE l.id = u.admin_away_leave_id AND l.status = 'approved' AND l.ends_on >= ${TODAY})`,
    )
  } catch (e) {
    console.error('time off apply failed:', e.message)
  } finally { running = false }
}

export function startLeaveScheduler() {
  if (!hasDatabase()) return
  setTimeout(applyLeave, 15 * 1000)
  setInterval(applyLeave, 10 * 60 * 1000).unref?.()
}
