import express from 'express'
import rateLimit from '../limiter.js'
import { createHash, timingSafeEqual } from 'crypto'
import { query, hasDatabase } from '../db.js'
import { uid, generateNumericCode } from '../ids.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess, forgetCheckIn } from '../adminPermissions.js'
import { requireMainAdmin } from './adminTeam.js'
import { sendEmail, emailFooterHtml } from '../email.js'
import { et } from '../emailStrings.js'
import { languageForEmail } from '../adminEmailLang.js'
import { LIVE_TEST_ADMIN_EMAILS } from '../liveTestAccounts.js'
import { realMainEmail, sameSideSql } from '../mainAdmin.js'
import { escapeHtml } from '../html.js'
import { notifyAdmins } from '../adminNotify.js'
import {
  BASIS_LABEL, METHODS, MAX_SHIFT_HOURS, IDLE_MINUTES, CODE_MINUTES, CODE_TRIES,
  readAmount, readRate, readSavedRate, MAX_SAVED_RATES, readShift, earnedDetail, owed, owedFrom, rangeFor, shiftMinutes, money, hoursText, addDays,
} from '../adminPay.js'

// Admin → Pay (#1277): co-admins check in and out (checking in needs a code
// emailed to them, so it's really them at their own inbox), and the main
// admin sets each co-admin's pay by the hour, week, month or year, sees what
// they've earned and owes, and records payments. Every admin has the tab (no
// RULES entry): a co-admin sees only their own; the team view, rates, fixing
// shifts and paying are the main admin's (requireMainAdmin). Nothing here
// moves money.
const router = express.Router()
const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const codeLimiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 60 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please wait a while.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]
const main = [...admin, requireMainAdmin]

const TZ = 'America/Chicago'
const site = () => (process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').split(',')[0].trim().replace(/\/$/, '')
const codeHash = (userId, code) => createHash('sha256').update(`voluntrack-checkin:${userId}:${code}`).digest('hex')

async function chicagoToday() {
  const { rows: [r] } = await query(`SELECT to_char(now() AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS d`)
  return r.d
}

// A shift nobody checked out of ends by itself after MAX_SHIFT_HOURS, and one
// with no activity for IDLE_MINUTES ends at the last activity (#1698).
// Shifts from before activity was tracked (no last_seen_at) only get the first.
function endForgotten() {
  return Promise.all([
    query(
      `UPDATE admin_shifts SET ended_at = started_at + make_interval(hours => $1), auto_ended = true
        WHERE ended_at IS NULL AND started_at < now() - make_interval(hours => $1)`,
      [MAX_SHIFT_HOURS],
    ),
    query(
      `UPDATE admin_shifts SET ended_at = last_seen_at, idle_ended = true
        WHERE ended_at IS NULL AND last_seen_at < now() - make_interval(mins => $1)`,
      [IDLE_MINUTES],
    ),
  ]).catch((e) => console.error('auto check-out failed:', e.message))
}

async function rateOf(userId) {
  const { rows: [r] } = await query(
    `SELECT basis, amount::float AS amount, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(paid_through, 'YYYY-MM-DD') AS paid_through
       FROM admin_pay_rates WHERE user_id = $1`,
    [userId],
  )
  return r ? { basis: r.basis, amount: r.amount, startsOn: r.starts_on, paidThrough: r.paid_through } : null
}

async function leavesOf(userId) {
  const { rows } = await query(
    `SELECT to_char(starts_on, 'YYYY-MM-DD') AS s, to_char(ends_on, 'YYYY-MM-DD') AS e, half_day
       FROM admin_leave_requests WHERE admin_id = $1 AND status = 'approved'`,
    [userId],
  )
  return rows.map((r) => ({ startsOn: r.s, endsOn: r.e, halfDay: r.half_day }))
}

const shiftJson = (r) => ({
  id: r.id, startedAt: r.started_at, endedAt: r.ended_at, minutes: shiftMinutes(r.started_at, r.ended_at),
  autoEnded: r.auto_ended, idleEnded: r.idle_ended, source: r.source, note: r.note, paid: Boolean(r.payment_id),
})
const paymentJson = (r) => ({
  id: r.id, basis: r.basis, rate: Number(r.rate), minutes: r.minutes, periodFrom: r.period_from, periodTo: r.period_to,
  worked: Number(r.worked), amount: Number(r.amount), method: r.method, reference: r.reference, note: r.note, paidBy: r.paid_by_name || null, at: r.created_at,
})
const PAYMENT_SELECT = `SELECT p.*, to_char(p.period_from, 'YYYY-MM-DD') AS period_from, to_char(p.period_to, 'YYYY-MM-DD') AS period_to, u.name AS paid_by_name
  FROM admin_pay_payments p LEFT JOIN users u ON u.id = p.paid_by`

// Hours, pay and what's owed for one person over this week, month or year.
async function summaryOf(userId, range, today) {
  const { from, to } = rangeFor(range, today)
  const [rate, leaves, { rows: [m] }, { rows: [open] }, { rows: [last] }] = await Promise.all([
    rateOf(userId),
    leavesOf(userId),
    query(
      `SELECT COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (COALESCE(ended_at, now()) - started_at)) / 60, $4)) FILTER (
                WHERE (started_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date), 0)::int AS range_minutes,
              COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (ended_at - started_at)) / 60, $4)) FILTER (
                WHERE ended_at IS NOT NULL AND payment_id IS NULL), 0)::int AS unpaid_minutes
         FROM admin_shifts WHERE user_id = $1`,
      [userId, from, to, MAX_SHIFT_HOURS * 60],
    ),
    query('SELECT started_at FROM admin_shifts WHERE user_id = $1 AND ended_at IS NULL', [userId]),
    query(`SELECT amount::float AS amount, created_at FROM admin_pay_payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [userId]),
  ])
  const until = to < today ? to : today
  const detail = rate?.basis === 'hour'
    ? earnedDetail(rate, { minutes: m.range_minutes })
    : earnedDetail(rate, { from, to: until, leaves })
  return {
    range, from, to,
    rate,
    minutes: m.range_minutes,
    earned: detail.amount,
    workdays: detail.days,
    daysOff: detail.off,
    owed: rate ? owed(rate, { unpaidMinutes: m.unpaid_minutes, paidThrough: rate.paidThrough, today, leaves }) : 0,
    owedFrom: rate && rate.basis !== 'hour' ? owedFrom(rate, rate.paidThrough) : null,
    unpaidMinutes: m.unpaid_minutes,
    checkedInAt: open?.started_at || null,
    lastPaid: last ? { amount: last.amount, at: last.created_at } : null,
  }
}

const readRange = (r) => (['week', 'month', 'year'].includes(r) ? r : 'month')

// GET /api/admin/pay/me?range= — my own pay, check-in and history.
router.get('/me', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    await endForgotten()
    const today = await chicagoToday()
    const { isMain } = await adminAccess(me)
    const [summary, { rows: shifts }, { rows: payments }, { rows: [code] }] = await Promise.all([
      summaryOf(me, readRange(req.query.range), today),
      query('SELECT * FROM admin_shifts WHERE user_id = $1 ORDER BY started_at DESC LIMIT 40', [me]),
      query(`${PAYMENT_SELECT} WHERE p.user_id = $1 ORDER BY p.created_at DESC LIMIT 24`, [me]),
      query('SELECT sent_at FROM admin_checkin_codes WHERE user_id = $1 AND expires_at > now()', [me]),
    ])
    return res.json({ isMain, today, summary, shifts: shifts.map(shiftJson), payments: payments.map(paymentJson), codeSentAt: code?.sent_at || null, idleMinutes: IDLE_MINUTES })
  } catch (error) {
    console.error('pay me failed:', error.message)
    return res.status(500).json({ error: 'Could not load your pay.' })
  }
})

// POST /api/admin/pay/checkin/send — email me a code to check in with.
router.post('/checkin/send', codeLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  try {
    await endForgotten()
    const { rows: [open] } = await query('SELECT 1 FROM admin_shifts WHERE user_id = $1 AND ended_at IS NULL', [me])
    if (open) return res.status(409).json({ error: 'You’re already checked in.' })
    const code = generateNumericCode(6)
    // One code a minute; a new one replaces the old.
    const { rows: [saved] } = await query(
      `INSERT INTO admin_checkin_codes (user_id, code_hash, tries, sent_at, expires_at)
       VALUES ($1, $2, 0, now(), now() + make_interval(mins => $3))
       ON CONFLICT (user_id) DO UPDATE SET code_hash = $2, tries = 0, sent_at = now(), expires_at = now() + make_interval(mins => $3)
         WHERE admin_checkin_codes.sent_at < now() - interval '1 minute'
       RETURNING sent_at`,
      [me, codeHash(me, code), CODE_MINUTES],
    )
    // 409, not 429: a 429 picks up the rate limiter's window as "try again in
    // 60 minutes" (#1677), when it's one minute.
    if (!saved) return res.status(409).json({ error: 'A code was just sent. Wait a minute before asking for another.' })
    const { rows: [u] } = await query('SELECT email, name FROM users WHERE id = $1', [me])
    let to = String(u?.email || '')
    // The test co-admin and test owner (#1702) are opened only by the real
    // owner, so their check-in code goes to the owner's inbox.
    if (LIVE_TEST_ADMIN_EMAILS.includes(to.toLowerCase()) && realMainEmail()) to = realMainEmail()
    if (!to || to.toLowerCase().endsWith('@test.com')) {
      console.log(`[check-in code] ${to}: ${code}`)
    } else {
      // In the reader's language: the owner's when it's a test admin's code.
      const lang = await languageForEmail(to)
      const first = String(u.name || '').split(' ')[0]
      await sendEmail({
        to,
        subject: et(lang, 'Your VolunTrack check-in code'),
        html: `<p>${first ? et(lang, 'Hi {name},', { name: escapeHtml(first) }) : et(lang, 'Hi there,')}</p>
<p>${et(lang, 'Your code to check in for work is:')}</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
<p>${et(lang, 'It works for {n} minutes. If you didn’t try to check in, you can ignore this email.', { n: CODE_MINUTES })}</p>${emailFooterHtml(lang)}`,
      })
    }
    return res.json({ sent: true, minutes: CODE_MINUTES })
  } catch (error) {
    console.error('check-in code failed:', error.message)
    return res.status(500).json({ error: 'Could not send the code.' })
  }
})

// POST /api/admin/pay/checkin { code } — check in with the emailed code.
router.post('/checkin', codeLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const me = req.auth.sub
  const code = String(req.body?.code || '').replace(/\D/g, '')
  if (code.length !== 6) return res.status(400).json({ error: 'Type the 6-digit code from your email.' })
  try {
    // The try is counted in the same UPDATE, before the code is checked.
    const { rows: [c] } = await query(
      `UPDATE admin_checkin_codes SET tries = tries + 1
        WHERE user_id = $1 AND expires_at > now() AND tries < $2 RETURNING code_hash, tries`,
      [me, CODE_TRIES],
    )
    if (!c) return res.status(400).json({ error: 'That code has run out. Ask for a new one.', expired: true })
    const want = Buffer.from(c.code_hash, 'hex')
    const got = Buffer.from(codeHash(me, code), 'hex')
    if (!timingSafeEqual(want, got)) {
      const left = CODE_TRIES - c.tries
      return res.status(400).json({ error: left > 0 ? `That code isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right. Ask for a new one.' })
    }
    await query('DELETE FROM admin_checkin_codes WHERE user_id = $1', [me])
    // A shift left open while away is ended first, so checking in again works.
    await endForgotten()
    const { rows: [s] } = await query(
      `INSERT INTO admin_shifts (id, user_id, started_at, last_seen_at, source) VALUES ($1, $2, now(), now(), 'checkin')
       ON CONFLICT (user_id) WHERE ended_at IS NULL DO NOTHING RETURNING *`,
      [uid('shift'), me],
    )
    forgetCheckIn(me)
    if (!s) return res.status(409).json({ error: 'You’re already checked in.' })
    return res.status(201).json({ shift: shiftJson(s) })
  } catch (error) {
    console.error('check-in failed:', error.message)
    return res.status(500).json({ error: 'Could not check you in.' })
  }
})

// POST /api/admin/pay/active — the panel says this person is really there
// (a tap, typing or scrolling in the last minute; src/lib/adminActive.js).
// Keeps an open shift going; one already idle for IDLE_MINUTES stays ended,
// so coming back late means checking in again.
router.post('/active', ...admin, async (req, res) => {
  try {
    await endForgotten()
    const { rowCount } = await query(
      `UPDATE admin_shifts SET last_seen_at = now()
        WHERE user_id = $1 AND ended_at IS NULL AND (last_seen_at IS NULL OR last_seen_at > now() - make_interval(mins => $2))`,
      [req.auth.sub, IDLE_MINUTES],
    )
    if (!rowCount) forgetCheckIn(req.auth.sub)
    return res.json({ checkedIn: rowCount > 0, idleMinutes: IDLE_MINUTES })
  } catch (error) {
    console.error('admin active failed:', error.message)
    return res.status(500).json({ error: 'Could not note that you are here.' })
  }
})

// POST /api/admin/pay/checkout — end my open shift.
router.post('/checkout', ...admin, async (req, res) => {
  try {
    await endForgotten()
    const { rows: [s] } = await query(
      'UPDATE admin_shifts SET ended_at = now() WHERE user_id = $1 AND ended_at IS NULL RETURNING *',
      [req.auth.sub],
    )
    forgetCheckIn(req.auth.sub)
    if (!s) return res.status(409).json({ error: 'You’re not checked in.' })
    return res.json({ shift: shiftJson(s) })
  } catch (error) {
    console.error('check-out failed:', error.message)
    return res.status(500).json({ error: 'Could not check you out.' })
  }
})

// ---- The main admin ----

// GET /api/admin/pay/team?range=week|month|year — every co-admin's pay.
router.get('/team', ...main, async (req, res) => {
  try {
    await endForgotten()
    const today = await chicagoToday()
    const range = readRange(req.query.range)
    const { rows: people } = await query(`SELECT u.id, u.name, u.email FROM users u WHERE u.role = 'admin' AND u.id <> $1 AND ${sameSideSql('u', '$1')} ORDER BY u.name`, [req.auth.sub])
    const rows = await Promise.all(people.map(async (p) => ({ id: p.id, name: p.name || p.email, email: p.email, ...(await summaryOf(p.id, range, today)) })))
    return res.json({ today, range, ...rangeFor(range, today), people: rows, methods: METHODS })
  } catch (error) {
    console.error('pay team failed:', error.message)
    return res.status(500).json({ error: 'Could not load the team’s pay.' })
  }
})

async function coAdmin(id, me) {
  const { rows: [u] } = await query(`SELECT id, name, email FROM users WHERE id = $1 AND role = 'admin' AND id <> $2`, [String(id), me])
  return u || null
}

// GET /api/admin/pay/team/:id — one co-admin's shifts, payments and time off.
router.get('/team/:id', ...main, async (req, res) => {
  try {
    const u = await coAdmin(req.params.id, req.auth.sub)
    if (!u) return res.status(404).json({ error: 'That person isn’t a co-admin.' })
    await endForgotten()
    const [{ rows: shifts }, { rows: payments }, leaves] = await Promise.all([
      query('SELECT * FROM admin_shifts WHERE user_id = $1 ORDER BY started_at DESC LIMIT 100', [u.id]),
      query(`${PAYMENT_SELECT} WHERE p.user_id = $1 ORDER BY p.created_at DESC LIMIT 50`, [u.id]),
      leavesOf(u.id),
    ])
    const today = await chicagoToday()
    return res.json({
      shifts: shifts.map(shiftJson), payments: payments.map(paymentJson),
      timeOff: leaves.filter((l) => l.endsOn >= addDays(today, -90)).sort((a, b) => (a.startsOn < b.startsOn ? 1 : -1)),
    })
  } catch (error) {
    console.error('pay person failed:', error.message)
    return res.status(500).json({ error: 'Could not load their pay.' })
  }
})

// PUT /api/admin/pay/rates/:id { basis, amount, startsOn }
// Saved rates (main admin): GET the list, POST one, DELETE one.
const SAVED_KEY = 'admin_pay_saved_rates'
async function savedRates() {
  const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [SAVED_KEY])
  try { const v = JSON.parse(r?.value || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const writeSaved = (list) => query(
  `INSERT INTO site_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
  [SAVED_KEY, JSON.stringify(list)])

router.get('/saved-rates', ...main, async (_req, res) => {
  try { res.json({ rates: await savedRates() }) } catch (e) { console.error('[pay] saved rates:', e); res.status(500).json({ error: 'Could not load saved rates.' }) }
})

router.post('/saved-rates', ...main, async (req, res) => {
  let r
  try { r = readSavedRate(req.body) } catch (e) { return res.status(400).json({ error: e.message }) }
  try {
    const list = await savedRates()
    if (list.some((x) => x.name.toLowerCase() === r.name.toLowerCase())) return res.status(409).json({ error: 'You already have a saved rate with that name.' })
    if (list.length >= MAX_SAVED_RATES) return res.status(400).json({ error: `You can keep up to ${MAX_SAVED_RATES} saved rates. Delete one first.` })
    const rate = { id: uid('prate'), ...r }
    await writeSaved([...list, rate])
    res.status(201).json({ rate })
  } catch (e) { console.error('[pay] save rate:', e); res.status(500).json({ error: 'Could not save the rate.' }) }
})

router.delete('/saved-rates/:id', ...main, async (req, res) => {
  try {
    const list = await savedRates()
    const left = list.filter((x) => x.id !== req.params.id)
    if (left.length === list.length) return res.status(404).json({ error: 'That saved rate is gone.' })
    await writeSaved(left)
    res.status(204).end()
  } catch (e) { console.error('[pay] delete rate:', e); res.status(500).json({ error: 'Could not delete the rate.' }) }
})

router.put('/rates/:id', ...main, async (req, res) => {
  try {
    const u = await coAdmin(req.params.id, req.auth.sub)
    if (!u) return res.status(404).json({ error: 'That person isn’t a co-admin.' })
    let r
    try { r = readRate(req.body, await chicagoToday()) } catch (e) { return res.status(400).json({ error: e.message }) }
    await query(
      `INSERT INTO admin_pay_rates (user_id, basis, amount, starts_on, updated_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET basis = $2, amount = $3, starts_on = $4, updated_by = $5, updated_at = now()`,
      [u.id, r.basis, r.amount, r.startsOn, req.auth.sub],
    )
    notifyAdmins([u.id], { kind: 'admin_pay', title: 'Your pay was set', body: `${money(r.amount)} ${BASIS_LABEL[r.basis]}, from ${r.startsOn}`, link: '/admin/pay' })
    return res.json({ rate: await rateOf(u.id) })
  } catch (error) {
    console.error('pay rate failed:', error.message)
    return res.status(500).json({ error: 'Could not save the pay.' })
  }
})

// POST /api/admin/pay/team/:id/shifts { startedAt, endedAt, note } — add time they forgot.
router.post('/team/:id/shifts', ...main, async (req, res) => {
  try {
    const u = await coAdmin(req.params.id, req.auth.sub)
    if (!u) return res.status(404).json({ error: 'That person isn’t a co-admin.' })
    let s
    try { s = readShift(req.body) } catch (e) { return res.status(400).json({ error: e.message }) }
    const { rows: [row] } = await query(
      `INSERT INTO admin_shifts (id, user_id, started_at, ended_at, source, note, edited_by) VALUES ($1, $2, $3, $4, 'added', $5, $6) RETURNING *`,
      [uid('shift'), u.id, s.startedAt, s.endedAt, s.note, req.auth.sub],
    )
    return res.status(201).json({ shift: shiftJson(row) })
  } catch (error) {
    console.error('add shift failed:', error.message)
    return res.status(500).json({ error: 'Could not add the time.' })
  }
})

// PUT /api/admin/pay/shifts/:shiftId — fix a finished, unpaid shift.
router.put('/shifts/:shiftId', ...main, async (req, res) => {
  try {
    let s
    try { s = readShift(req.body) } catch (e) { return res.status(400).json({ error: e.message }) }
    const { rows: [row] } = await query(
      `UPDATE admin_shifts SET started_at = $2, ended_at = $3, note = $4, edited_by = $5, auto_ended = false, idle_ended = false
        WHERE id = $1 AND payment_id IS NULL AND ended_at IS NOT NULL RETURNING *`,
      [String(req.params.shiftId), s.startedAt, s.endedAt, s.note, req.auth.sub],
    )
    if (!row) return res.status(409).json({ error: 'Only finished time that isn’t paid yet can be changed.' })
    return res.json({ shift: shiftJson(row) })
  } catch (error) {
    console.error('fix shift failed:', error.message)
    return res.status(500).json({ error: 'Could not save the time.' })
  }
})

router.delete('/shifts/:shiftId', ...main, async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM admin_shifts WHERE id = $1 AND payment_id IS NULL', [String(req.params.shiftId)])
    if (!rowCount) return res.status(409).json({ error: 'Paid time can’t be deleted.' })
    return res.status(204).end()
  } catch (error) {
    console.error('delete shift failed:', error.message)
    return res.status(500).json({ error: 'Could not delete the time.' })
  }
})

// POST /api/admin/pay/team/:id/pay { amount?, method, reference?, note? } —
// record that the owner paid them what's owed now (or another amount, e.g.
// with a bonus). Hourly: claims every finished unpaid shift. Otherwise: the
// work days since the last payment through today, less time off.
router.post('/team/:id/pay', ...main, async (req, res) => {
  const me = req.auth.sub
  try {
    const u = await coAdmin(req.params.id, me)
    if (!u) return res.status(404).json({ error: 'That person isn’t a co-admin.' })
    const method = METHODS.includes(req.body?.method) ? req.body.method : null
    if (!method) return res.status(400).json({ error: 'Pick how you paid them.' })
    const typed = req.body?.amount === undefined || req.body?.amount === '' ? null : readAmount(req.body.amount)
    if (req.body?.amount !== undefined && req.body?.amount !== '' && typed === null) return res.status(400).json({ error: 'Type the amount like 250.00.' })
    const reference = String(req.body?.reference || '').trim().slice(0, 100) || null
    const note = String(req.body?.note || '').replace(/\s+/g, ' ').trim().slice(0, 300) || null
    const rate = await rateOf(u.id)
    if (!rate) return res.status(400).json({ error: 'Set their pay first.' })
    const today = await chicagoToday()
    const id = uid('pay')
    await query(
      `INSERT INTO admin_pay_payments (id, user_id, basis, rate, period_to, worked, amount, method, reference, note, paid_by)
       VALUES ($1, $2, $3, $4, $5, 0, 0, $6, $7, $8, $9)`,
      [id, u.id, rate.basis, rate.amount, today, method, reference, note, me],
    )
    let worked = 0; let minutes = 0; let periodFrom = null
    if (rate.basis === 'hour') {
      const { rows } = await query(
        `UPDATE admin_shifts SET payment_id = $2 WHERE user_id = $1 AND payment_id IS NULL AND ended_at IS NOT NULL
         RETURNING started_at, ended_at`,
        [u.id, id],
      )
      minutes = rows.reduce((n, r) => n + shiftMinutes(r.started_at, r.ended_at), 0)
      worked = earnedDetail(rate, { minutes }).amount
      periodFrom = rows.length ? rows.map((r) => new Date(r.started_at).toLocaleDateString('en-CA', { timeZone: TZ })).sort()[0] : null
    } else {
      // Claim the days in one UPDATE, reading the old paid-through date.
      const { rows: [r] } = await query(
        `UPDATE admin_pay_rates SET paid_through = $2
           FROM (SELECT to_char(paid_through, 'YYYY-MM-DD') AS old FROM admin_pay_rates WHERE user_id = $1 FOR UPDATE) o
          WHERE user_id = $1 AND (paid_through IS NULL OR paid_through < $2::date) RETURNING o.old`,
        [u.id, today],
      )
      if (r) {
        periodFrom = owedFrom(rate, r.old)
        worked = earnedDetail(rate, { from: periodFrom, to: today, leaves: await leavesOf(u.id) }).amount
      }
    }
    const amount = typed ?? worked
    if (!amount) {
      await query('DELETE FROM admin_pay_payments WHERE id = $1', [id])
      return res.status(400).json({ error: 'Nothing is owed right now. Type an amount to pay something anyway.' })
    }
    const { rows: [p] } = await query(
      `UPDATE admin_pay_payments SET worked = $2, amount = $3, minutes = $4, period_from = $5 WHERE id = $1 RETURNING id`,
      [id, worked, amount, minutes, periodFrom],
    )
    const { rows: [row] } = await query(`${PAYMENT_SELECT} WHERE p.id = $1`, [p.id])
    const payment = paymentJson(row)
    const whatIn = (lang) => (rate.basis === 'hour'
      ? et(lang, '{hours} at {rate} an hour', { hours: hoursText(minutes), rate: money(rate.amount) })
      : periodFrom ? et(lang, '{from} to {to}', { from: periodFrom, to: today }) : today)
    const what = whatIn('en')
    notifyAdmins([u.id], { kind: 'admin_pay', title: `You were paid ${money(amount)}`, body: `${method}${reference ? ` · ${reference}` : ''} · ${what}`, link: '/admin/pay' })
    payStubEmail(u, payment, whatIn).catch((e) => console.error('pay stub email failed:', e.message))
    return res.status(201).json({ payment })
  } catch (error) {
    console.error('pay failed:', error.message)
    return res.status(500).json({ error: 'Could not record the payment.' })
  }
})

async function payStubEmail(u, p, whatIn) {
  const to = String(u.email || '')
  if (!to || to.toLowerCase().endsWith('@test.com')) return
  const lang = await languageForEmail(to)
  const first = String(u.name || '').split(' ')[0]
  const row = (k, v) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${et(lang, k)}</td><td style="padding:4px 0"><strong>${escapeHtml(v)}</strong></td></tr>`
  await sendEmail({
    to,
    subject: et(lang, 'VolunTrack: you were paid {amount}', { amount: money(p.amount) }),
    html: `<p>${first ? et(lang, 'Hi {name},', { name: escapeHtml(first) }) : et(lang, 'Hi there,')}</p>
<p>${et(lang, 'The owner recorded a payment to you.')}</p>
<table>${row('Amount', money(p.amount))}${row('For', whatIn(lang))}${p.worked !== p.amount ? row('Worked out', money(p.worked)) : ''}${row('Paid by', p.method)}${p.reference ? row('Reference', p.reference) : ''}${p.note ? row('Note', p.note) : ''}</table>
<p><a href="${escapeHtml(site())}/admin/pay">${et(lang, 'See your hours and pay')}</a></p>${emailFooterHtml(lang)}`,
  })
}

// DELETE /api/admin/pay/payments/:id — undo the newest payment for someone
// (a mistake): its time is unpaid again.
router.delete('/payments/:id', ...main, async (req, res) => {
  try {
    const { rows: [p] } = await query(
      `SELECT id, user_id, basis, to_char(period_from, 'YYYY-MM-DD') AS period_from FROM admin_pay_payments p
        WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM admin_pay_payments q WHERE q.user_id = p.user_id AND q.created_at > p.created_at)`,
      [String(req.params.id)],
    )
    if (!p) return res.status(409).json({ error: 'Only their newest payment can be undone.' })
    await query('UPDATE admin_shifts SET payment_id = NULL WHERE payment_id = $1', [p.id])
    if (p.basis !== 'hour') {
      await query('UPDATE admin_pay_rates SET paid_through = $2 WHERE user_id = $1', [p.user_id, p.period_from ? addDays(p.period_from, -1) : null])
    }
    await query('DELETE FROM admin_pay_payments WHERE id = $1', [p.id])
    return res.status(204).end()
  } catch (error) {
    console.error('undo payment failed:', error.message)
    return res.status(500).json({ error: 'Could not undo it.' })
  }
})

export default router
