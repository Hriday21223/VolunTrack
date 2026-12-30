// Email check (#1162): a short record of each email VolunTrack tried to send,
// so an admin helping someone ("I never got my code") can see whether it went
// out and, once Brevo reports back, whether it was delivered or bounced.
// Kept 30 days. Only the address, a subject with any codes hidden, and the
// outcome are stored, never the email itself.
import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'
import { et, EMAIL_LANGUAGES } from './emailStrings.js'

export const KEEP_DAYS = 30
const MAX_SUBJECT = 200

// Hide anything that looks like a code: a run of 4+ digits, or a word that
// mixes letters and digits ("123456 is your code", "VT-7K2M9Q").
export function scrubSubject(subject) {
  return String(subject || '')
    .replace(/\b(?=[A-Za-z0-9-]*\d)[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*\b/g, (w) => (/^(19|20)\d\d$/.test(w) ? w : /\d{4,}/.test(w) || (/\d/.test(w) && /[A-Za-z]/.test(w) && w.length >= 5) ? '••••' : w))
    .slice(0, MAX_SUBJECT)
}

// What sendEmail's result means for the log.
export function statusFromResult(r) {
  if (r?.sent) return { status: 'sent', detail: null }
  if (r?.deferred) return { status: 'not_sent', detail: 'Daily email limit reached' }
  if (r?.error) return { status: 'failed', detail: String(r.error).slice(0, 200) }
  return { status: 'not_sent', detail: 'No email provider is set up' }
}

let lastPrune = 0
// Never throws and never holds up the send it records.
export function recordEmail(to, subject, result) {
  if (!hasDatabase()) return
  const address = String(to || '').trim().toLowerCase()
  if (!address) return
  const { status, detail } = statusFromResult(result)
  const messageId = result?.id ? String(result.id).slice(0, 300) : null
  query(
    `INSERT INTO email_log (id, to_email, subject, status, detail, message_id) VALUES ($1, $2, $3, $4, $5, $6)`,
    [uid('em'), address, scrubSubject(subject), status, detail, messageId],
  ).catch((e) => console.error('email log insert failed:', e.message))
  if (Date.now() - lastPrune > 60 * 60 * 1000) {
    lastPrune = Date.now()
    query(`DELETE FROM email_log WHERE created_at < now() - interval '${KEEP_DAYS} days'`).catch(() => {})
  }
}

export async function emailsTo(address, limit = 50) {
  const { rows } = await query(
    `SELECT subject, status, detail, created_at, updated_at FROM email_log
      WHERE to_email = $1 ORDER BY created_at DESC LIMIT ${Math.min(100, limit)}`,
    [String(address || '').trim().toLowerCase()],
  )
  return rows.map((r) => ({ subject: r.subject, status: r.status, detail: r.detail, at: r.created_at, updatedAt: r.updated_at }))
}

// Brevo's transactional webhook events → our statuses. "Later" events never
// overwrite a final one: a delivered email that is later opened stays
// delivered, and a bounce is never turned back into "sent".
const BREVO_EVENTS = {
  request: 'sent', deferred: 'delayed', soft_bounce: 'soft_bounce', delivered: 'delivered',
  hard_bounce: 'hard_bounce', invalid_email: 'hard_bounce', blocked: 'blocked', error: 'failed',
  spam: 'spam', complaint: 'spam', unsubscribed: 'unsubscribed', opened: 'opened', unique_opened: 'opened', click: 'opened',
}
const RANK = { sent: 1, delayed: 2, soft_bounce: 3, delivered: 4, opened: 5, unsubscribed: 6, spam: 7, blocked: 8, hard_bounce: 8, failed: 8 }

export function brevoStatus(event) {
  return BREVO_EVENTS[String(event || '').toLowerCase()] || null
}

// Returns true if a row changed.
export async function applyBrevoEvent(evt) {
  const status = brevoStatus(evt?.event)
  const messageId = String(evt?.['message-id'] || evt?.messageId || '').slice(0, 300)
  if (!status || !messageId) return false
  const lower = Object.entries(RANK).filter(([, n]) => n < RANK[status]).map(([s]) => s)
  const detail = evt?.reason ? String(evt.reason).slice(0, 200) : null
  const { rowCount } = await query(
    `UPDATE email_log SET status = $2, detail = COALESCE($3, detail), updated_at = now()
      WHERE message_id = $1 AND status = ANY($4::text[])`,
    [messageId, status, detail, lower],
  )
  return rowCount > 0
}

// The subject of the email that asks a supervisor to sign (server.js
// /api/notify-supervisor). It has no codes in it, so it's stored as it is.
export const SUPERVISOR_REQUEST_SUBJECT = 'You were listed as a supervisor on VolunTrack'

// What a student is told about that email (#1795), from its email_log
// status: 'sent' (handed to the provider, no report yet), 'delivered'
// (reached their inbox; opened counts too), 'delayed' (the provider is still
// trying), 'bounced' (the address didn't take it: likely a typo), 'spam'
// (they marked it as spam) or 'not_sent'. Null when there is no record.
export function supervisorEmailState(status) {
  switch (status) {
    case 'sent': return 'sent'
    case 'delivered': case 'opened': case 'unsubscribed': return 'delivered'
    case 'delayed': case 'soft_bounce': return 'delayed'
    case 'hard_bounce': case 'blocked': case 'failed': return 'bounced'
    case 'spam': return 'spam'
    case 'not_sent': return 'not_sent'
    default: return null
  }
}

// The request email's state for one verification: the first log row to that
// address with that subject from when the request was made. Never throws.
export async function supervisorRequestEmailState(address, since) {
  if (!hasDatabase() || !address || !since) return null
  try {
    const { rows } = await query(
      `SELECT status FROM email_log
        WHERE to_email = $1 AND subject = ANY($2::text[]) AND created_at >= $3::timestamptz - interval '1 minute'
        ORDER BY created_at ASC LIMIT 1`,
      // The subject is in the supervisor's language (#1851), so any of them.
      [String(address).trim().toLowerCase(), [...new Set(EMAIL_LANGUAGES.map((l) => et(l, SUPERVISOR_REQUEST_SUBJECT)))], since],
    )
    return supervisorEmailState(rows[0]?.status)
  } catch {
    return null
  }
}
