// The chat between an admin and whoever booked a call with them. The admin
// writes from the booked call on the admin calendar and it arrives by email,
// starting from their own draft and with the call link when they add one; the
// other person answers on the signed page from their booking email. Plain
// text only. Kept with the booking and deleted with it. Pure parts are
// tested in tests/bookingMessages.test.js.
import { query } from './db.js'
import { uid } from './ids.js'

export const MAX_MESSAGE = 2000
export const MAX_SUBJECT = 150
export const MAX_MESSAGES = 200

// What the draft starts as, until an admin saves their own.
export const DEFAULT_DRAFT = {
  subject: 'Your VolunTrack call on {when}',
  body: 'Hi {name},\n\nThank you for booking a call with me. You can join with the button below at the time of the call.\n\nIs there anything you’d like me to get ready before we talk?\n\n{me}',
}

const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
export const readLink = (v) => {
  const link = String(v ?? '').trim()
  return !link || (/^https:\/\/[^\s]+$/i.test(link) && link.length <= 500) ? link : null
}

/** An admin's message or saved draft. → { subject, body, link } or { error }. */
export function readMessage(body) {
  const subject = oneLine(body?.subject)
  const text = String(body?.body ?? '').replace(/\r\n/g, '\n').trim()
  if (!subject || subject.length > MAX_SUBJECT) return { error: `Write a subject, up to ${MAX_SUBJECT} characters.` }
  if (!text || text.length > MAX_MESSAGE) return { error: `Write a message, up to ${MAX_MESSAGE} characters.` }
  const link = readLink(body?.link)
  if (link === null) return { error: 'The meeting link must start with https://.' }
  return { subject, body: text, link }
}

/** What the person who booked typed. → { body } or { error }. */
export function readReply(body) {
  const text = String(body?.body ?? '').replace(/\r\n/g, '\n').trim()
  return text && text.length <= MAX_MESSAGE ? { body: text } : { error: 'Write a message, up to 2,000 characters.' }
}

/** {name}, {when} and {me} in a draft become the real ones. */
export const fillDraft = (text, v) => String(text).replace(/\{(name|when|me)\}/g, (_, k) => v[k] ?? '')

/** Saves a message; null when the chat is full. */
export async function addMessage(bookingId, { senderId = null, subject = null, body }) {
  const { rows: [r] } = await query(
    `INSERT INTO admin_booking_messages (id, booking_id, sender_id, from_admin, subject, body)
     SELECT $1, $2, $3, $4, $5, $6 WHERE (SELECT count(*) FROM admin_booking_messages WHERE booking_id = $2) < $7
     RETURNING id`,
    [uid('bkm'), bookingId, senderId, Boolean(senderId), subject, body, MAX_MESSAGES],
  )
  return r?.id || null
}

export async function listMessages(bookingId) {
  const { rows } = await query(
    `SELECT m.id, m.from_admin, m.subject, m.body, m.created_at, u.name FROM admin_booking_messages m LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.booking_id = $1 ORDER BY m.created_at`, [bookingId])
  return rows.map((r) => ({ id: r.id, fromTeam: r.from_admin, name: r.from_admin ? r.name || 'VolunTrack' : null, subject: r.subject, body: r.body, at: r.created_at }))
}
