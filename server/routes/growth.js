// Getting-started checklist and school ambassadors (#1805). Mounted at
// /api/growth. Each route is behind its optional feature (server/featureSwitches.js).
import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { requireFeature } from '../featureAccess.js'
import { recordAudit, AUDIT } from '../audit.js'
import { onboardingSteps, ONBOARDING_ROLES } from '../onboardingSteps.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const n = async (sql, params) => Number((await query(sql, params)).rows[0]?.n || 0)

// GET /api/growth/onboarding → { steps: [{ id, done }] } for schools,
// co-advisers, organizations and Task Makers. Counts only.
router.get('/onboarding', limiter, requireDb, requireAuth(...ONBOARDING_ROLES), requireFeature('onboarding_checklist'), async (req, res) => {
  try {
    const { rows: [me] } = await query('SELECT id, role, school_id, organization_id, organizer_about FROM users WHERE id = $1', [req.auth.sub])
    if (!me) return res.status(404).json({ error: 'Account not found.' })
    const facts = {}
    if (me.role === 'school' || me.role === 'school_staff') {
      if (!me.school_id) return res.json({ steps: [] })
      const { rows: [s] } = await query('SELECT student_contact_email, requirements FROM schools WHERE id = $1', [me.school_id])
      facts.contactEmail = s?.student_contact_email
      facts.hasRequirements = !!(s?.requirements && Object.keys(s.requirements).length)
      facts.students = await n(`SELECT COUNT(*)::int AS n FROM users WHERE school_id = $1 AND role = 'student'`, [me.school_id])
      facts.staff = await n(`SELECT COUNT(*)::int AS n FROM users WHERE school_id = $1 AND role = 'school_staff'`, [me.school_id])
      facts.approvedLogs = await n(
        `SELECT COUNT(*)::int AS n FROM logs l JOIN users u ON u.id = l.user_id
          WHERE u.school_id = $1 AND u.role = 'student' AND l.verification_status = 'approved'`,
        [me.school_id],
      )
    } else if (me.role === 'org') {
      if (!me.organization_id) return res.json({ steps: [] })
      const { rows: [o] } = await query('SELECT profile_about, requirements FROM organizations WHERE id = $1', [me.organization_id])
      facts.profileAbout = o?.profile_about
      facts.hasRequirements = !!(o?.requirements && Object.keys(o.requirements).length)
      facts.schools = await n('SELECT COUNT(*)::int AS n FROM schools WHERE organization_id = $1', [me.organization_id])
    } else {
      facts.profileAbout = me.organizer_about
      facts.tasks = await n('SELECT COUNT(*)::int AS n FROM public_tasks WHERE created_by = $1', [me.id])
      facts.signups = await n(
        'SELECT COUNT(*)::int AS n FROM public_task_signups s JOIN public_tasks t ON t.id = s.task_id WHERE t.created_by = $1',
        [me.id],
      )
    }
    res.set('Cache-Control', 'private, no-store')
    return res.json({ steps: onboardingSteps(me.role, facts) })
  } catch (error) {
    console.error('onboarding checklist failed:', error.message)
    return res.status(500).json({ error: 'Could not load the checklist.' })
  }
})

// GET /api/growth/ambassadors/school → { students: [{ id, name, friends }] }:
// the school's own students whose invite link brought at least one friend,
// most first. School staff already see these names; nothing about the friends.
router.get('/ambassadors/school', limiter, requireDb, requireAuth('school', 'school_staff'), requireFeature('ambassadors'), async (req, res) => {
  try {
    const { rows: [me] } = await query('SELECT school_id FROM users WHERE id = $1', [req.auth.sub])
    if (!me?.school_id) return res.json({ students: [] })
    const { rows } = await query(
      `SELECT u.id, u.name, COUNT(f.id)::int AS friends
         FROM users u
         JOIN users f ON f.invited_by = u.id AND COALESCE(f.parental_consent_status, '') <> 'pending'
        WHERE u.school_id = $1 AND u.role = 'student'
        GROUP BY u.id, u.name
        ORDER BY friends DESC, u.name
        LIMIT 50`,
      [me.school_id],
    )
    recordAudit(req, { action: AUDIT.STUDENT_LIST_READ, schoolId: me.school_id, objectType: 'school_ambassadors', meta: { view: 'ambassadors', rows: rows.length } })
    res.set('Cache-Control', 'private, no-store')
    return res.json({ students: rows })
  } catch (error) {
    console.error('school ambassadors failed:', error.message)
    return res.status(500).json({ error: 'Could not load ambassadors.' })
  }
})

export default router
