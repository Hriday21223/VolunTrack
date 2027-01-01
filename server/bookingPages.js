// Booking pages: each admin's own "book a call with me" link, like Calendly.
// A school or an organization opens /book/<slug>, sees only the open times
// and picks one; the call lands on the admin calendar (server/adminMeetings.js)
// under the same no-double-booking lock. Pure helpers, tested in
// tests/bookingPages.test.js; routes in server/routes/booking.js.
import crypto from 'node:crypto'
import { freeSlots, validTimeZone, dayIn, OFFICE_TZ } from './adminMeetings.js'

export const LENGTHS = [15, 20, 30, 45, 60]
export const BUFFERS = [0, 5, 10, 15, 30]
export const MAX_INTRO = 300
export const MAX_NOTE = 500
export const MAX_DAYS_AHEAD = 60
export const MAX_NOTICE_HOURS = 168
// One person can't fill a calendar: open calls per email address, per admin.
export const MAX_OPEN_PER_GUEST = 2
// Other people one booking may invite (each is emailed).
export const MAX_GUESTS = 5
export const RESERVED_SLUGS = ['manage', 'for-schools']

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/
const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()

/** What a page starts as: off, weekdays 9 to 5 Central, 30 minutes. */
export const DEFAULT_PAGE = {
  on: false, slug: '', intro: '', timeZone: OFFICE_TZ, minutes: 30, buffer: 10, noticeHours: 24, daysAhead: 30, link: '',
  hours: Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, { from: '09:00', to: '17:00' }])),
}

/** "Casey Co" → "casey-co"; '' when a name has no plain letters. */
export function slugFrom(name) {
  const s = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return SLUG.test(s) && !RESERVED_SLUGS.includes(s) ? s : ''
}

/** Checks the settings form. → page or { error }. hours: weekday (0 = Sunday) → { from, to }. */
export function readPage(body) {
  const slug = line(body?.slug).toLowerCase()
  if (!SLUG.test(slug)) return { error: 'The link name needs 3 to 40 letters, numbers or dashes.' }
  if (RESERVED_SLUGS.includes(slug)) return { error: 'Pick another link name.' }
  const intro = line(body?.intro)
  if (intro.length > MAX_INTRO) return { error: `Keep the message under ${MAX_INTRO} characters.` }
  const timeZone = String(body?.timeZone || '')
  if (!timeZone || !validTimeZone(timeZone)) return { error: 'Pick a time zone.' }
  const minutes = Number(body?.minutes)
  if (!LENGTHS.includes(minutes)) return { error: 'Pick how long a call is.' }
  const buffer = Number(body?.buffer)
  if (!BUFFERS.includes(buffer)) return { error: 'Pick the break between calls.' }
  const noticeHours = Number(body?.noticeHours)
  if (!Number.isInteger(noticeHours) || noticeHours < 1 || noticeHours > MAX_NOTICE_HOURS) return { error: 'The notice must be between 1 hour and 7 days.' }
  const daysAhead = Number(body?.daysAhead)
  if (!Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > MAX_DAYS_AHEAD) return { error: `People can book 1 to ${MAX_DAYS_AHEAD} days ahead.` }
  const link = String(body?.link || '').trim()
  if (link && (!/^https:\/\/[^\s]+$/i.test(link) || link.length > 500)) return { error: 'The meeting link must start with https://.' }
  const hours = {}
  for (let d = 0; d < 7; d++) {
    const h = body?.hours?.[d]
    if (!h) continue
    if (!TIME.test(h.from) || !TIME.test(h.to) || h.to <= h.from) return { error: 'Each day has to end after it starts.' }
    hours[d] = { from: h.from, to: h.to }
  }
  const on = body?.on === true
  if (on && !Object.keys(hours).length) return { error: 'Pick at least one day.' }
  // null = an older screen that doesn't ask: the saved choice stays.
  const onSite = typeof body?.onSite === 'boolean' ? body.onSite : null
  return { on, onSite, slug, intro, timeZone, minutes, buffer, noticeHours, daysAhead, link, hours }
}

const plainEmail = (v) => {
  const email = String(v || '').trim().toLowerCase()
  return email.length <= 254 && /^[\x21-\x7E]+$/.test(email) && EMAIL.test(email) ? email : ''
}

/** Checks what a school or organization typed. → guest or { error }. */
export function readGuest(body) {
  const name = line(body?.name)
  if (!name || name.length > 80) return { error: 'Enter your name.' }
  // The name goes in an email to whatever address was typed, so no links.
  if (/https?:|www\.|\/\/|[<>]|\.[a-z]{2,}\//i.test(name)) return { error: 'Enter your name.' }
  const email = plainEmail(body?.email)
  if (!email) return { error: 'Enter a valid email address.' }
  const kind = String(body?.kind || '')
  if (kind !== 'school' && kind !== 'org') return { error: 'Pick a school or an organization.' }
  const withName = line(body?.withName)
  if (!withName || withName.length > 100) return { error: 'Enter the name of your school or organization.' }
  const note = String(body?.note || '').trim()
  if (note.length > MAX_NOTE) return { error: `Keep the note under ${MAX_NOTE} characters.` }
  const phone = line(body?.phone)
  const digits = phone.replace(/\D/g, '').length
  if (phone.length > 30 || !/^[+()\d\s.-]+(?:(?:x|ext\.?)\s*\d+)?$/i.test(phone) || digits < 7 || digits > 20) return { error: 'Enter your phone number.' }
  // Typed in one box, with commas, spaces or new lines between them.
  const typed = String(body?.guests || '').slice(0, 2000).split(/[\s,;]+/).filter(Boolean)
  const guests = [...new Set(typed.map(plainEmail))].filter((e) => e !== email)
  if (guests.includes('')) return { error: 'Check your guests’ email addresses.' }
  if (guests.length > MAX_GUESTS) return { error: 'You can invite up to 5 guests.' }
  const tz = String(body?.timeZone || '')
  return { name, email, phone, guests, kind, withName, note: note || null, timeZone: tz && tz.length < 64 && validTimeZone(tz) ? tz : OFFICE_TZ }
}

/**
 * The open times on a page. busy: [{ start, end }] in ms, kept `buffer`
 * minutes away from; offDays: Set of Chicago dates.
 */
export function pageSlots(page, { busy = [], offDays = new Set(), now = Date.now() } = {}) {
  const pad = page.buffer * 60000
  const padded = busy.map((b) => ({ start: b.start - pad, end: b.end + pad }))
  const first = now + page.noticeHours * 3600000
  const last = now + page.daysAhead * 864e5
  const today = dayIn(now, page.timeZone)
  const out = []
  for (let i = 0; i <= page.daysAhead; i++) {
    const ymd = new Date(Date.parse(`${today}T12:00:00Z`) + i * 864e5).toISOString().slice(0, 10)
    const h = page.hours?.[new Date(`${ymd}T12:00:00Z`).getUTCDay()]
    if (!h) continue
    const day = freeSlots({
      busy: padded, offDays, from: ymd, days: 1, minutes: page.minutes, timeZone: page.timeZone,
      dayStart: h.from, dayEnd: h.to, weekends: true, step: Math.min(page.minutes, 30), now, limit: 200,
    })
    for (const s of day) {
      const t = Date.parse(s.startsAt)
      if (t >= first && t <= last) out.push(s)
    }
  }
  return out
}

// The link in a guest's email that moves or cancels their call: signed from
// the booking's id, never stored, so a reminder can print it again.
function key() {
  const s = process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-insecure-secret')
  if (!s) throw new Error('JWT_SECRET is required in production.')
  return crypto.createHash('sha256').update(`booking-manage:${s}`).digest()
}
export const bookingToken = (id) => crypto.createHmac('sha256', key()).update(String(id)).digest('base64url')
export function verifyBookingToken(id, token) {
  if (typeof id !== 'string' || !id || id.length > 100 || typeof token !== 'string' || token.length > 100) return false
  const want = Buffer.from(bookingToken(id))
  const got = Buffer.from(token)
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}
export const managePath = (id) => `/book/manage?b=${encodeURIComponent(id)}&t=${bookingToken(id)}`
