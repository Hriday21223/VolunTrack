import express from 'express'
import rateLimit from '../limiter.js'
import { query, hasDatabase } from '../db.js'
import { uid } from '../ids.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { localClock } from '../helpDeskRules.js'
import { deskSettings } from './helpDesk.js'
import { notify } from '../notifications.js'
import { notifyMainAdmin } from '../adminNotify.js'
import { sameSideSql } from '../mainAdmin.js'
import {
  readRosterShift, overlapsOwn, rosterGaps, minutesUntil, clockText, toMin,
  MAX_SHIFTS, REMIND_MINUTES, GAP_WARN_MINUTES, DAY_NAMES,
} from '../adminRoster.js'

// Help desk roster (#1268): who covers live chat when, every week. Every
// admin sees it (on the Calendar and the Help desk tab) and adds or removes
// their own shifts; the main admin manages anyone's. Times are in the help
// desk's time zone (its chat hours). A reminder goes out REMIND_MINUTES before
// a shift, and the main admin hears GAP_WARN_MINUTES before open chat hours
// nobody covers.
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'The roster needs the database.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

const shiftJson = (r) => ({ id: r.id, userId: r.user_id, name: r.name, weekday: r.weekday, from: r.starts, to: r.ends, away: Boolean(r.admin_away_at) })
const SHIFT_SELECT = `SELECT s.*, u.name, u.admin_away_at FROM admin_roster_shifts s JOIN users u ON u.id = s.user_id AND u.role = 'admin'`
const ORDER = 'ORDER BY s.weekday, s.starts, u.name'

/** Who is on a shift right now, given the shifts and the desk's clock. */
function onNow(shifts, clock) {
  const t = toMin(clock.time)
  return shifts.filter((s) => s.weekday === clock.day && toMin(s.from) <= t && t < (s.to === '24:00' ? 1440 : toMin(s.to)))
}

// GET /api/admin/roster
router.get('/', ...admin, async (req, res) => {
  try {
    const settings = await deskSettings()
    const tz = settings.hours.tz
    const { rows } = await query(`${SHIFT_SELECT} WHERE ${sameSideSql('u', '$1')} ${ORDER}`, [req.auth.sub])
    const shifts = rows.map(shiftJson)
    const { rows: admins } = await query(`SELECT u.id, u.name FROM users u WHERE u.role = 'admin' AND ${sameSideSql('u', '$1')} ORDER BY u.name`, [req.auth.sub])
    const { isMain } = await adminAccess(req.auth.sub)
    const clock = localClock(new Date(), tz)
    return res.json({
      me: req.auth.sub, isMain, tz, hours: settings.hours, shifts, admins,
      gaps: rosterGaps(shifts, settings.hours), onNow: onNow(shifts, clock).map((s) => s.name), today: clock.day,
    })
  } catch (error) {
    console.error('roster failed:', error.message)
    return res.status(500).json({ error: 'Could not load the roster.' })
  }
})

// POST /api/admin/roster { userId?, weekday, from, to }
router.post('/', ...admin, async (req, res) => {
  const me = req.auth.sub
  const s = readRosterShift(req.body)
  if (s.error) return res.status(400).json({ error: s.error })
  try {
    const { isMain } = await adminAccess(me)
    const userId = req.body?.userId ? String(req.body.userId) : me
    if (userId !== me && !isMain) return res.status(403).json({ error: 'Only the main admin can add shifts for someone else.' })
    const { rows: [u] } = await query(`SELECT id FROM users WHERE id = $1 AND role = 'admin'`, [userId])
    if (!u) return res.status(400).json({ error: 'Pick someone on the admin team.' })
    const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM admin_roster_shifts')
    if (n >= MAX_SHIFTS) return res.status(400).json({ error: `The roster holds up to ${MAX_SHIFTS} shifts. Remove some first.` })
    const { rows: own } = await query('SELECT weekday, starts AS "from", ends AS "to" FROM admin_roster_shifts WHERE user_id = $1', [userId])
    if (overlapsOwn(s, own)) return res.status(409).json({ error: 'That overlaps a shift they already have that day.' })
    const id = uid('rshift')
    await query('INSERT INTO admin_roster_shifts (id, user_id, weekday, starts, ends, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [id, userId, s.weekday, s.from, s.to, me])
    const { rows: [row] } = await query(`${SHIFT_SELECT} WHERE s.id = $1`, [id])
    if (userId !== me) {
      notify(userId, { kind: 'admin_help_shift', title: 'You’re on the help desk roster', body: `${DAY_NAMES[s.weekday]}s, ${clockText(s.from)} – ${clockText(s.to)}`, link: '/admin/calendar' })
    }
    return res.status(201).json({ shift: shiftJson(row) })
  } catch (error) {
    console.error('roster add failed:', error.message)
    return res.status(500).json({ error: 'Could not add the shift.' })
  }
})

// DELETE /api/admin/roster/:id — your own, or anyone's for the main admin.
router.delete('/:id', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { isMain } = await adminAccess(me)
    const { rows } = await query('DELETE FROM admin_roster_shifts WHERE id = $1 AND (user_id = $2 OR $3) RETURNING id', [String(req.params.id), me, isMain === true])
    if (!rows[0]) return res.status(404).json({ error: 'That shift is gone, or isn’t yours.' })
    return res.status(204).end()
  } catch (error) {
    console.error('roster delete failed:', error.message)
    return res.status(500).json({ error: 'Could not remove the shift.' })
  }
})

// ---- Reminders (every minute after listen) ----

/** Claim a reminder once per thing per day; true when this call claimed it. */
async function claim(ref, tz) {
  const { rows } = await query(
    `INSERT INTO admin_roster_reminders (ref, day) VALUES ($1, (now() AT TIME ZONE $2)::date) ON CONFLICT DO NOTHING RETURNING ref`,
    [ref, tz],
  )
  return Boolean(rows[0])
}

export async function sendRosterReminders(now = new Date()) {
  try {
    const settings = await deskSettings()
    const tz = settings.hours.tz
    const clock = localClock(now, tz)
    const { rows } = await query(`${SHIFT_SELECT} WHERE s.weekday = $1`, [clock.day])
    const shifts = rows.map(shiftJson)
    for (const s of shifts) {
      const until = minutesUntil(s.from, clock.time)
      if (until < 0 || until > REMIND_MINUTES || s.away) continue
      if (!(await claim(`shift:${s.id}`, tz))) continue
      await notify(s.userId, { kind: 'admin_help_shift', title: `Your help desk shift starts at ${clockText(s.from)}`, body: `Until ${clockText(s.to)}. Switch yourself on in the Help desk tab.`, link: '/admin/help-desk' })
    }
    // Nobody covers open hours coming up today (away admins don't count).
    if (settings.accepting) {
      const covering = shifts.filter((s) => !s.away)
      for (const g of rosterGaps(covering, { ...settings.hours, days: [clock.day] }) || []) {
        const until = minutesUntil(g.from, clock.time)
        if (until < 0 || until > GAP_WARN_MINUTES) continue
        if (!(await claim(`gap:${g.from}`, tz))) continue
        await notifyMainAdmin({ kind: 'admin_help_shift', title: `Nobody covers the help desk ${clockText(g.from)} – ${clockText(g.to)} today`, body: 'Add a shift on the roster, or take it yourself.', link: '/admin/calendar' })
      }
    }
    query(`DELETE FROM admin_roster_reminders WHERE day < (now() AT TIME ZONE 'UTC')::date - 7`).catch(() => {})
  } catch (error) {
    console.error('roster reminders failed:', error.message)
  }
}

export function startRosterReminders() {
  if (!hasDatabase()) return
  setTimeout(sendRosterReminders, 25 * 1000)
  setInterval(sendRosterReminders, 60 * 1000).unref?.()
}

export default router
