import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { attentionFor } from './helpDesk.js'
import { requireMainAdmin } from './adminTeam.js'
import { renewalDueSql } from '../renewalsDue.js'
import { atRiskSql, lastActiveSql, QUIET_DAYS } from '../atRisk.js'
import { chicagoMonth, goalsForMonth, readGoalTargets, saveGoals } from '../adminGoals.js'

// Admin → Today (#1265): the first page of the admin panel, one row of numbers
// that each open their tab. Every admin gets it (no RULES entry); each number
// is counted only when the admin has that area, so a co-admin never sees
// numbers from parts they can't open. Counts only, never names. Monthly goals
// (#1270) are shown to everyone; only the main admin sets them.
const router = express.Router()
const limiter = rateLimit({ keyGenerator: perPersonKey, windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' }))
const admin = [limiter, requireDb, requireAuth('admin')]

const REAL_USER = `u.role <> 'admin' AND u.email NOT ILIKE '%@test.com'`
const TODAY = `(now() AT TIME ZONE 'America/Chicago')::date`
// Monday of this week, Chicago.
const WEEK_START = `date_trunc('week', now() AT TIME ZONE 'America/Chicago')`

router.get('/', ...admin, async (req, res) => {
  const me = req.auth.sub
  try {
    const { permissions, isMain } = await adminAccess(me)
    const has = (a) => permissions.includes(a)
    const [att, users, money, renewals, inc, meetings, goals, atRisk] = await Promise.all([
      attentionFor(me),
      has('users') ? query(
        `SELECT (SELECT COUNT(*)::int FROM users u WHERE (u.created_at AT TIME ZONE 'America/Chicago')::date = ${TODAY} AND ${REAL_USER}) AS signups_today,
                (SELECT COALESCE(SUM(l.hours), 0)::float FROM logs l JOIN users u ON u.id = l.user_id
                  WHERE (l.created_at AT TIME ZONE 'America/Chicago') >= ${WEEK_START} AND l.verification_status <> 'rejected' AND ${REAL_USER}) AS hours_week`,
      ).then((r) => r.rows[0]) : null,
      has('schools') ? query(
        `SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::float AS total,
                COUNT(*) FILTER (WHERE due_date < CURRENT_DATE)::int AS overdue
           FROM invoices WHERE status NOT IN ('paid', 'void')`,
      ).then((r) => r.rows[0]) : null,
      // Renewals due by the end of this month (#1316).
      has('schools') ? query(
        `SELECT (SELECT COUNT(*)::int FROM schools s WHERE ${renewalDueSql('s', 'school')}) AS schools,
                (SELECT COUNT(*)::int FROM organizations o WHERE ${renewalDueSql('o', 'organization')}) AS orgs,
                (SELECT COUNT(*)::int FROM invoices WHERE entity_type = 'school' AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL) AS claims_schools,
                (SELECT COUNT(*)::int FROM invoices WHERE entity_type = 'organization' AND status = 'sent' AND claimed_at IS NOT NULL AND claim_rejected_at IS NULL) AS claims_orgs,
                (SELECT COUNT(*)::int FROM invoices WHERE status = 'sent' AND payment_pending_at IS NOT NULL AND claim_rejected_at IS NULL) AS pending_bank`,
      ).then((r) => r.rows[0]) : null,
      has('incidents') ? query(`SELECT COUNT(*)::int AS n FROM incidents WHERE status <> 'resolved'`).then((r) => r.rows[0]) : null,
      query(
        `SELECT m.id, m.title, m.kind, m.with_name, m.starts_at, m.ends_at, m.link,
                EXISTS (SELECT 1 FROM admin_meeting_attendees a WHERE a.meeting_id = m.id AND a.user_id = $1) AS mine
           FROM admin_meetings m
          WHERE (m.starts_at AT TIME ZONE 'America/Chicago')::date = ${TODAY} AND m.ends_at > now() - interval '1 hour'
          ORDER BY m.starts_at LIMIT 20`,
        [me],
      ).then((r) => r.rows),
      goalsForMonth(),
      // Paying customers gone quiet for 30 days (#1335).
      has('schools') ? query(
        `SELECT 'school' AS kind, s.id, s.name, ${lastActiveSql('s', 'school')} AS last_active_at FROM schools s WHERE ${atRiskSql('s', 'school')}
         UNION ALL
         SELECT 'organization', o.id, o.name, ${lastActiveSql('o', 'organization')} FROM organizations o WHERE ${atRiskSql('o', 'organization')}
         ORDER BY last_active_at ASC NULLS FIRST LIMIT 50`,
      ).then((r) => r.rows) : null,
    ])
    const cards = []
    if (users) {
      cards.push({ key: 'signups', label: 'Sign-ups today', value: users.signups_today, to: '/admin/signup-stats' })
      cards.push({ key: 'hours', label: 'Hours logged this week', value: Math.round(users.hours_week * 100) / 100, to: '/admin/signup-stats' })
    }
    if (att.inbox != null) cards.push({ key: 'inbox', label: 'Inbox waiting for a reply', value: att.inbox, to: '/admin/inbox', alert: att.inbox > 0 })
    if (att.feedback != null) cards.push({ key: 'feedback', label: 'Bugs & requests to review', value: att.feedback, to: '/admin/feedback', alert: att.feedback > 0 })
    cards.push({ key: 'helpLine', label: 'Waiting in the help line', value: att.helpLine, to: '/admin/help-desk', alert: att.helpLine > 0 })
    if (money) cards.push({ key: 'unpaid', label: 'Unpaid invoices', value: money.n, to: '/admin/schools', detail: money.n ? `$${money.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${money.overdue ? ` · ${money.overdue} past due` : ''}` : null, alert: money.overdue > 0 })
    if (renewals) {
      const n = renewals.schools + renewals.orgs
      const parts = [renewals.schools && `${renewals.schools} school${renewals.schools === 1 ? '' : 's'}`, renewals.orgs && `${renewals.orgs} organization${renewals.orgs === 1 ? '' : 's'}`].filter(Boolean)
      cards.push({ key: 'renewals', label: 'Renewals due this month', value: n, to: renewals.schools || !renewals.orgs ? '/admin/schools?due=month' : '/admin/organizations?due=month', detail: n ? parts.join(' · ') : null, alert: n > 0 })
    }
    // Customers who said they paid (#1318), waiting for "Yes, it's paid".
    if (renewals) {
      const n = renewals.claims_schools + renewals.claims_orgs
      cards.push({ key: 'claims', label: 'Payments to confirm', value: n, to: renewals.claims_schools || !renewals.claims_orgs ? '/admin/schools?claims=1' : '/admin/organizations?claims=1', detail: n ? 'They say they’ve paid' : null, alert: n > 0 })
    }
    // Marked pending at the bank (#1320): accounts work meanwhile.
    if (renewals?.pending_bank) cards.push({ key: 'pendingBank', label: 'Pending at the bank', value: renewals.pending_bank, to: '/admin/organizations?claims=1', detail: 'Accounts work until you decide' })
    if (atRisk) {
      const schoolsN = atRisk.filter((r) => r.kind === 'school').length
      cards.push({ key: 'atRisk', label: 'Customers at risk', value: atRisk.length, to: schoolsN || !atRisk.length ? '/admin/schools?risk=1' : '/admin/organizations?risk=1', detail: atRisk.length ? `Quiet for ${QUIET_DAYS}+ days` : null, alert: atRisk.length > 0 })
    }
    if (inc) cards.push({ key: 'incidents', label: 'Open incidents', value: inc.n, to: '/admin/incidents', alert: inc.n > 0 })
    if (isMain && att.approvals) cards.push({ key: 'approvals', label: 'Waiting for your OK', value: att.approvals, to: '/admin/today', alert: true })
    return res.json({
      cards,
      meetings: meetings.map((m) => ({ id: m.id, title: m.title, kind: m.kind, withName: m.with_name, startsAt: m.starts_at, endsAt: m.ends_at, link: m.link, mine: m.mine })),
      goals,
      atRisk: atRisk ? atRisk.map((r) => ({ kind: r.kind, id: r.id, name: r.name, lastActiveAt: r.last_active_at })) : null,
      quietDays: QUIET_DAYS,
      isMain: isMain === true,
    })
  } catch (error) {
    console.error('admin today failed:', error.message)
    return res.status(500).json({ error: 'Could not load today.' })
  }
})

// PUT /api/admin/today/goals { schools?, organizations?, signups?, hours? }
// Main admin only: this month's targets (blank/0 leaves one out; all blank
// clears the month).
router.put('/goals', ...admin, requireMainAdmin, async (req, res) => {
  try {
    let targets
    try { targets = readGoalTargets(req.body) } catch (e) { return res.status(400).json({ error: e.message }) }
    const { rows: [u] } = await query('SELECT name FROM users WHERE id = $1', [req.auth.sub])
    await saveGoals(chicagoMonth(), targets, u?.name)
    return res.json({ goals: await goalsForMonth() })
  } catch (error) {
    console.error('admin goals save failed:', error.message)
    return res.status(500).json({ error: 'Could not save the goals.' })
  }
})

export default router
