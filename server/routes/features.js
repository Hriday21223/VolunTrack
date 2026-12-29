// On/off switches for optional features (#1832). Mounted at /api/features
// (router) and /api/admin/features (adminRouter). Rules: server/featureSwitches.js.

import express from 'express'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { recordAudit, AUDIT } from '../audit.js'
import {
  FEATURES, featuresFor, isFeatureOn, applySwitchChanges, applyAdminChanges,
} from '../featureSwitches.js'
import { adminOffList, featuresForUser, forgetAdminOffList, GLOBAL_KEY } from '../featureAccess.js'

const router = express.Router()
export const adminRouter = express.Router()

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

function asObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
}

// One shape for every settings card: the features this tenant may switch,
// its own choices, what each one comes out as, and what's killed globally.
function view(tenant, own, ctx, canEdit) {
  const resolved = {}
  const features = featuresFor(tenant)
  for (const f of features) resolved[f.key] = isFeatureOn(f.key, ctx)
  return { features, own: asObject(own), resolved, adminOff: asObject(ctx.adminOff), canEdit }
}

// ── The signed-in person's resolved map (useFeature reads this) ──────────
router.get('/me', limiter, requireDb, requireAuth(), async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store')
    return res.json({ features: await featuresForUser(req.auth) })
  } catch (error) {
    console.error('features/me failed:', error)
    // Fail closed: everything off.
    return res.json({ features: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, false])) })
  }
})

// ── School (main account edits; co-advisers read) ───────────────────────
async function schoolRow(userId) {
  const { rows: [row] } = await query(
    `SELECT s.id, s.feature_switches, o.feature_switches AS org_switches
       FROM users u JOIN schools s ON s.id = u.school_id
       LEFT JOIN organizations o ON o.id = s.organization_id
      WHERE u.id = $1`,
    [userId],
  )
  return row || null
}

async function schoolView(req, row) {
  const ctx = { adminOff: await adminOffList(), schoolSwitches: row.feature_switches, orgSwitches: row.org_switches }
  return view('school', row.feature_switches, ctx, req.auth.role === 'school')
}

router.get('/school', limiter, requireDb, requireAuth('school', 'school_staff'), async (req, res) => {
  try {
    const row = await schoolRow(req.auth.sub)
    if (!row) return res.status(404).json({ error: 'School not found.' })
    return res.json(await schoolView(req, row))
  } catch (error) {
    console.error('school features read failed:', error)
    return res.status(500).json({ error: 'Could not load features.' })
  }
})

router.put('/school', limiter, requireDb, requireAuth('school'), async (req, res) => {
  try {
    const row = await schoolRow(req.auth.sub)
    if (!row) return res.status(404).json({ error: 'School not found.' })
    const r = applySwitchChanges(row.feature_switches, req.body?.switches, 'school')
    if (r.error) return res.status(400).json({ error: r.error })
    await query('UPDATE schools SET feature_switches = $1 WHERE id = $2', [JSON.stringify(r.switches), row.id])
    recordAudit(req, { action: AUDIT.FEATURES_CHANGED, schoolId: row.id, objectType: 'school', objectId: row.id, meta: { changed: r.changed } })
    return res.json(await schoolView(req, { ...row, feature_switches: r.switches }))
  } catch (error) {
    console.error('school features save failed:', error)
    return res.status(500).json({ error: 'Could not save features.' })
  }
})

// ── Organization (district) account ──────────────────────────────────────
async function orgRow(userId) {
  const { rows: [row] } = await query(
    `SELECT o.id, o.feature_switches FROM users u JOIN organizations o ON o.id = u.organization_id WHERE u.id = $1`,
    [userId],
  )
  return row || null
}

async function orgView(row) {
  const ctx = { adminOff: await adminOffList(), orgSwitches: row.feature_switches }
  return view('org', row.feature_switches, ctx, true)
}

router.get('/org', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const row = await orgRow(req.auth.sub)
    if (!row) return res.status(404).json({ error: 'Organization not found.' })
    return res.json(await orgView(row))
  } catch (error) {
    console.error('org features read failed:', error)
    return res.status(500).json({ error: 'Could not load features.' })
  }
})

router.put('/org', limiter, requireDb, requireAuth('org'), async (req, res) => {
  try {
    const row = await orgRow(req.auth.sub)
    if (!row) return res.status(404).json({ error: 'Organization not found.' })
    const r = applySwitchChanges(row.feature_switches, req.body?.switches, 'org')
    if (r.error) return res.status(400).json({ error: r.error })
    await query('UPDATE organizations SET feature_switches = $1 WHERE id = $2', [JSON.stringify(r.switches), row.id])
    recordAudit(req, { action: AUDIT.FEATURES_CHANGED, organizationId: row.id, objectType: 'organization', objectId: row.id, meta: { changed: r.changed } })
    return res.json(await orgView({ ...row, feature_switches: r.switches }))
  } catch (error) {
    console.error('org features save failed:', error)
    return res.status(500).json({ error: 'Could not save features.' })
  }
})

// ── Task Maker (role volunteer) ──────────────────────────────────────────
async function organizerView(userId, own) {
  const ctx = { adminOff: await adminOffList(), organizerSwitches: own }
  return view('organizer', own, ctx, true)
}

router.get('/organizer', limiter, requireDb, requireAuth('volunteer'), async (req, res) => {
  try {
    const { rows: [row] } = await query('SELECT feature_switches FROM users WHERE id = $1', [req.auth.sub])
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    return res.json(await organizerView(req.auth.sub, row.feature_switches))
  } catch (error) {
    console.error('organizer features read failed:', error)
    return res.status(500).json({ error: 'Could not load features.' })
  }
})

router.put('/organizer', limiter, requireDb, requireAuth('volunteer'), async (req, res) => {
  try {
    const { rows: [row] } = await query('SELECT feature_switches FROM users WHERE id = $1', [req.auth.sub])
    if (!row) return res.status(404).json({ error: 'Account not found.' })
    const r = applySwitchChanges(row.feature_switches, req.body?.switches, 'organizer')
    if (r.error) return res.status(400).json({ error: r.error })
    await query('UPDATE users SET feature_switches = $1 WHERE id = $2', [JSON.stringify(r.switches), req.auth.sub])
    recordAudit(req, { action: AUDIT.FEATURES_CHANGED, objectType: 'user', objectId: req.auth.sub, meta: { changed: r.changed } })
    return res.json(await organizerView(req.auth.sub, r.switches))
  } catch (error) {
    console.error('organizer features save failed:', error)
    return res.status(500).json({ error: 'Could not save features.' })
  }
})

// ── VolunTrack admin: global kill switch (/api/admin/features) ───────────
// `resolved` here = not killed (each tenant then decides).
async function adminView() {
  forgetAdminOffList()
  const off = await adminOffList()
  const features = featuresFor('admin')
  const resolved = {}
  for (const f of features) resolved[f.key] = off[f.key] !== true
  return { features, own: {}, resolved, adminOff: off, canEdit: true }
}

adminRouter.get('/', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    return res.json(await adminView())
  } catch (error) {
    console.error('admin features read failed:', error)
    return res.status(500).json({ error: 'Could not load features.' })
  }
})

adminRouter.put('/', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    forgetAdminOffList()
    const r = applyAdminChanges(await adminOffList(), req.body?.switches)
    if (r.error) return res.status(400).json({ error: r.error })
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [GLOBAL_KEY, JSON.stringify(r.off)],
    )
    recordAudit(req, { action: AUDIT.FEATURES_CHANGED, objectType: 'site_settings', objectId: GLOBAL_KEY, meta: { changed: r.changed } })
    return res.json(await adminView())
  } catch (error) {
    console.error('admin features save failed:', error)
    return res.status(500).json({ error: 'Could not save features.' })
  }
})

export default router
