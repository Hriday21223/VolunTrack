import express from 'express'
import rateLimit from 'express-rate-limit'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { adminAccess } from '../adminPermissions.js'
import { likePattern, accountCodeFrom } from './adminUsers.js'

// GET /api/admin/search?q= (#1227): the search box at the top of the admin
// panel. Looks through people, schools, organizations and events at once and
// says where each one opens. It spans several admin areas, so it has no
// single RULES entry in server/adminPermissions.js: each kind below is only
// searched when the admin has that kind's area (KIND_AREA).
const router = express.Router()
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
const requireDb = (_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Database not configured.' }))

export const PER_KIND = 5
export const KIND_AREA = { people: 'users', schools: 'schools', organizations: 'schools', events: 'events' }
export const kindsFor = (permissions) => Object.keys(KIND_AREA).filter((k) => permissions.includes(KIND_AREA[k]))

const ROLE = { student: 'Student', volunteer: 'Task Maker', parent: 'Parent', school: 'School adviser', school_staff: 'School staff', org: 'Organization account' }
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null)

const SEARCHES = {
  async people(like, q) {
    const { rows } = await query(
      `SELECT u.id, u.name, u.email, u.role, u.account_code, COALESCE(s.name, o.name) AS place
         FROM users u
         LEFT JOIN schools s ON s.id = u.school_id
         LEFT JOIN organizations o ON o.id = u.organization_id
        WHERE u.role <> 'admin' AND (u.email ILIKE $1 OR u.name ILIKE $1 OR u.account_code ILIKE $1 OR u.account_code = $3)
        ORDER BY (u.account_code = $3 OR LOWER(u.email) = LOWER($2)) DESC, u.created_at DESC
        LIMIT ${PER_KIND}`,
      [like, q, accountCodeFrom(q)],
    )
    return rows.map((r) => ({
      kind: 'person', id: r.id, title: r.name || r.email,
      detail: [ROLE[r.role] || r.role, r.email, r.place].filter(Boolean).join(' · '),
      to: `/admin/people?user=${encodeURIComponent(r.id)}`,
    }))
  },
  async schools(like) {
    const { rows } = await query(
      `SELECT id, name, contact_email, account_code FROM schools
        WHERE name ILIKE $1 OR contact_email ILIKE $1 OR account_code ILIKE $1
        ORDER BY name LIMIT ${PER_KIND}`,
      [like],
    )
    return rows.map((r) => ({
      kind: 'school', id: r.id, title: r.name, detail: ['School', r.account_code, r.contact_email].filter(Boolean).join(' · '),
      to: `/admin/schools?q=${encodeURIComponent(r.account_code || r.name)}`,
    }))
  },
  async organizations(like) {
    const { rows } = await query(
      `SELECT id, name, contact_email, account_code FROM organizations
        WHERE name ILIKE $1 OR contact_email ILIKE $1 OR account_code ILIKE $1
        ORDER BY name LIMIT ${PER_KIND}`,
      [like],
    )
    return rows.map((r) => ({
      kind: 'organization', id: r.id, title: r.name, detail: ['Organization', r.account_code, r.contact_email].filter(Boolean).join(' · '),
      to: `/admin/organizations?q=${encodeURIComponent(r.account_code || r.name)}`,
    }))
  },
  async events(like) {
    const [ours, codes, tasks] = await Promise.all([
      query(`SELECT id, title, starts_at FROM school_events WHERE title ILIKE $1 ORDER BY starts_at DESC LIMIT ${PER_KIND}`, [like]),
      query(`SELECT id, code, event_name FROM event_codes WHERE code ILIKE $1 OR event_name ILIKE $1 ORDER BY created_at DESC LIMIT ${PER_KIND}`, [like]),
      query(
        `SELECT t.id, t.title, t.date, t.created_by, COALESCE(t.creator_name, u.name) AS organizer
           FROM public_tasks t LEFT JOIN users u ON u.id = t.created_by
          WHERE t.title ILIKE $1 ORDER BY t.date DESC LIMIT ${PER_KIND}`,
        [like],
      ),
    ])
    return [
      ...ours.rows.map((r) => ({ kind: 'event', id: r.id, title: r.title, detail: ['Event for schools', day(r.starts_at)].filter(Boolean).join(' · '), to: '/admin/events' })),
      ...codes.rows.map((r) => ({ kind: 'event_code', id: r.id, title: r.code, detail: ['Event code', r.event_name].filter(Boolean).join(' · '), to: '/admin/events' })),
      ...tasks.rows.map((r) => ({
        kind: 'volunteer_event', id: r.id, title: r.title,
        detail: ['Volunteer event', day(r.date), r.organizer ? `by ${r.organizer}` : null].filter(Boolean).join(' · '),
        to: `/admin/people?user=${encodeURIComponent(r.created_by)}`,
      })),
    ].slice(0, PER_KIND * 2)
  },
}

router.get('/', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const q = String(req.query.q || '').trim()
  if (q.length < 2) return res.json({ results: [] })
  if (q.length > 100) return res.status(400).json({ error: 'That search is too long.' })
  try {
    const { permissions } = await adminAccess(req.auth.sub)
    const like = likePattern(q)
    const groups = await Promise.all(kindsFor(permissions).map((k) => SEARCHES[k](like, q)))
    return res.json({ results: groups.flat() })
  } catch (error) {
    console.error('admin search failed:', error.message)
    return res.status(500).json({ error: 'Could not search.' })
  }
})

export default router
