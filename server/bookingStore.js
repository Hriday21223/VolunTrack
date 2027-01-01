// The database side of booking pages (server/bookingPages.js): reading a page,
// working out its open times and keeping a booking in step with its meeting.
import { query } from './db.js'
import { dayIn } from './adminMeetings.js'
import { pageSlots } from './bookingPages.js'
import { isRealMainEmail } from './mainAdmin.js'
import { calendarBusy } from './googleCalendar.js'

export const shapePage = (r) => ({
  adminId: r.admin_id, on: r.is_on, onSite: r.on_site ?? isRealMainEmail(r.email), slug: r.slug, intro: r.intro, timeZone: r.time_zone, hours: r.hours, minutes: r.minutes,
  buffer: r.buffer_minutes, noticeHours: r.notice_hours, daysAhead: r.days_ahead, link: r.link || '',
  name: r.name, away: Boolean(r.admin_away_at),
})

// A page works only while it's on and its owner is still a working admin.
export const LIVE_PAGE = `SELECT p.*, COALESCE(u.name, 'VolunTrack') AS name, u.email, u.admin_away_at
  FROM admin_booking_pages p JOIN users u ON u.id = p.admin_id
  WHERE p.is_on AND u.role = 'admin' AND u.paused_at IS NULL AND u.inactive_at IS NULL`

export async function livePage(column, value) {
  const { rows: [r] } = await query(`${LIVE_PAGE} AND ${column === 'admin' ? 'p.admin_id' : 'p.slug'} = $1`, [value])
  return r ? shapePage(r) : null
}

const windowOf = (page, now) => ({ from: now - 864e5, to: now + (page.daysAhead + 2) * 864e5 })

/** Busy times in the admin's own Google Calendar. Asks Google, so call it before the lock. */
export const outsideBusy = (page, { fresh = false, now = Date.now() } = {}) =>
  (page.away ? Promise.resolve([]) : calendarBusy(page.adminId, { ...windowOf(page, now), fresh }))

/** A page's open times now. `q` is query or a client's; `ignore` is the meeting being moved; `outside` is from outsideBusy(). */
export async function openSlots(page, { q = query, ignore = '', outside = [], now = Date.now() } = {}) {
  if (page.away) return []
  const w = windowOf(page, now)
  const from = new Date(w.from)
  const to = new Date(w.to)
  const { rows: busy } = await q(
    `SELECT m.starts_at, m.ends_at FROM admin_meetings m JOIN admin_meeting_attendees a ON a.meeting_id = m.id
      WHERE a.user_id = $1 AND m.starts_at < $3 AND m.ends_at > $2 AND m.id <> $4`,
    [page.adminId, from, to, ignore],
  )
  const { rows: off } = await q(
    `SELECT to_char(d, 'YYYY-MM-DD') AS day FROM admin_leave_requests l,
            generate_series(greatest(l.starts_on, $2::date), least(l.ends_on, $3::date), interval '1 day') d
      WHERE l.admin_id = $1 AND l.status = 'approved'`,
    [page.adminId, dayIn(from.getTime()), dayIn(to.getTime())],
  )
  return pageSlots(page, {
    busy: [...busy.map((b) => ({ start: new Date(b.starts_at).getTime(), end: new Date(b.ends_at).getTime() })), ...outside],
    offDays: new Set(off.map((o) => o.day)), now,
  })
}

// Booked or moved this close to the call: that email stands in for the
// reminder an hour before.
export const HOUR_COVERED = "interval '90 minutes'"

/** After an admin changes a meeting: the booking's times follow. */
export const syncBookingTimes = (meetingId) => query(
  `UPDATE admin_bookings b SET starts_at = m.starts_at, ends_at = m.ends_at,
     reminded_hour_at = CASE WHEN m.starts_at = b.starts_at THEN b.reminded_hour_at WHEN m.starts_at <= now() + ${HOUR_COVERED} THEN now() END,
     followed_up_at = CASE WHEN m.ends_at > now() THEN NULL ELSE b.followed_up_at END
   FROM admin_meetings m WHERE m.id = b.meeting_id AND m.id = $1`,
  [meetingId],
)

// Who booked what is kept for a year after the call (said in Privacy.jsx).
export const pruneBookings = () => query(`DELETE FROM admin_bookings WHERE ends_at < now() - interval '365 days'`)
