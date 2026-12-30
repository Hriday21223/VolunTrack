// A Task Maker's page extras (#1840, part of #1805), each behind its own
// switch (server/featureSwitches.js): fundraising_goal, support_links and
// sponsors. Mounted at /api/organizer-extras. The Task Maker edits them in
// Settings; signed-in people see them on /organizers/:id (extrasFor() is
// called from routes/organizerProfile.js). The rules are pure in
// server/organizerExtras.js. VolunTrack never takes money: the goal bar is
// two numbers typed by hand and the links open the organization's own pages.

import express from 'express'
import { randomBytes } from 'crypto'
import rateLimit from '../limiter.js'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { requireFeature, featuresForUser } from '../featureAccess.js'
import { parseImage } from './helpDesk.js'
import { MAX_LOGO_BYTES } from '../organizerProfileRules.js'
import { isObjectionable, OBJECTIONABLE_MESSAGE } from '../contentFilter.js'
import { cleanFundraising, cleanSupportLinks, cleanSponsor, MAX_SPONSORS } from '../organizerExtras.js'

const router = express.Router()

const limiter = rateLimit({
  keyGenerator: perPersonKey,
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

router.use(limiter)
router.use((_req, res, next) => (hasDatabase() ? next() : res.status(503).json({ error: 'Server database is not configured.' })))

const EXTRA_KEYS = ['fundraising_goal', 'support_links', 'sponsors']
const LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const sponsorOut = (r) => ({ id: r.id, name: r.name, url: r.url || '', logoId: r.logo_id || null })

async function sponsorsOf(userId) {
  const { rows } = await query(
    'SELECT id, name, url, logo_id FROM organizer_sponsors WHERE user_id = $1 ORDER BY created_at ASC LIMIT $2',
    [userId, MAX_SPONSORS],
  )
  return rows.map(sponsorOut)
}

// What a Task Maker's page shows: only the parts whose switch is on for that
// Task Maker, and nothing that's empty. Used by the organizer page.
export async function extrasFor(userId) {
  const on = await featuresForUser(userId)
  if (!EXTRA_KEYS.some((k) => on[k])) return null
  const { rows: [u] } = await query('SELECT organizer_fundraising, organizer_support_links FROM users WHERE id = $1', [userId])
  if (!u) return null
  const out = {}
  if (on.fundraising_goal && u.organizer_fundraising?.goal > 0) out.fundraising = u.organizer_fundraising
  if (on.support_links && Array.isArray(u.organizer_support_links) && u.organizer_support_links.length) out.supportLinks = u.organizer_support_links
  if (on.sponsors) {
    const s = await sponsorsOf(userId)
    if (s.length) out.sponsors = s
  }
  return Object.keys(out).length ? out : null
}

// GET /me — the Task Maker's own extras and which switches are on.
router.get('/me', requireAuth('volunteer'), async (req, res) => {
  try {
    const on = await featuresForUser(req.auth)
    const { rows: [u] } = await query('SELECT organizer_fundraising, organizer_support_links FROM users WHERE id = $1', [req.auth.sub])
    if (!u) return res.status(404).json({ error: 'Account not found.' })
    return res.json({
      features: Object.fromEntries(EXTRA_KEYS.map((k) => [k, on[k] === true])),
      fundraising: u.organizer_fundraising || null,
      supportLinks: u.organizer_support_links || [],
      sponsors: on.sponsors ? await sponsorsOf(req.auth.sub) : [],
    })
  } catch (error) {
    console.error('organizer extras read failed:', error)
    return res.status(500).json({ error: 'Could not load your page extras.' })
  }
})

// PUT /me/fundraising { goal, raised, label } — goal empty or 0 clears it.
router.put('/me/fundraising', requireAuth('volunteer'), requireFeature('fundraising_goal'), async (req, res) => {
  const f = cleanFundraising(req.body || {})
  if (f && f.error) return res.status(400).json({ error: f.error })
  if (f?.label && isObjectionable(f.label)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE })
  try {
    await query('UPDATE users SET organizer_fundraising = $1::jsonb WHERE id = $2', [f ? JSON.stringify(f) : null, req.auth.sub])
    return res.json({ fundraising: f })
  } catch (error) {
    console.error('organizer fundraising save failed:', error)
    return res.status(500).json({ error: 'Could not save your goal.' })
  }
})

// PUT /me/support-links { links: [{ kind: donate|merch|tickets, url }] }
router.put('/me/support-links', requireAuth('volunteer'), requireFeature('support_links'), async (req, res) => {
  const links = cleanSupportLinks(req.body?.links)
  if (links.error) return res.status(400).json({ error: links.error })
  try {
    await query('UPDATE users SET organizer_support_links = $1::jsonb WHERE id = $2', [links.length ? JSON.stringify(links) : null, req.auth.sub])
    return res.json({ supportLinks: links })
  } catch (error) {
    console.error('organizer support links save failed:', error)
    return res.status(500).json({ error: 'Could not save your links.' })
  }
})

// POST /me/sponsors { name, url, image? } — image is a data: URL (JPEG, PNG
// or WebP, bytes matching, under MAX_LOGO_BYTES: the same rules as the Task
// Maker's own logo, shrunk to 400 px on the device first).
router.post('/me/sponsors', requireAuth('volunteer'), requireFeature('sponsors'), async (req, res) => {
  const s = cleanSponsor(req.body || {})
  if (s.error) return res.status(400).json({ error: s.error })
  if (isObjectionable(s.name)) return res.status(400).json({ error: OBJECTIONABLE_MESSAGE })
  let img = null
  if (req.body?.image) {
    img = parseImage(req.body.image)
    if (!img || img.buf.length > MAX_LOGO_BYTES) return res.status(400).json({ error: 'Use a JPEG, PNG or WebP picture under 200 KB.' })
  }
  try {
    const { rows: [c] } = await query('SELECT COUNT(*)::int AS n FROM organizer_sponsors WHERE user_id = $1', [req.auth.sub])
    if (c.n >= MAX_SPONSORS) return res.status(400).json({ error: `You can list up to ${MAX_SPONSORS} sponsors.` })
    const id = `sp_${randomBytes(10).toString('hex')}`
    const logoId = img ? `sl_${randomBytes(12).toString('hex')}` : null
    const { rows } = await query(
      `INSERT INTO organizer_sponsors (id, user_id, name, url, logo, logo_type, logo_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, name, url, logo_id`,
      [id, req.auth.sub, s.name, s.url, img?.buf || null, img?.type || null, logoId],
    )
    return res.status(201).json({ sponsor: sponsorOut(rows[0]) })
  } catch (error) {
    console.error('organizer sponsor add failed:', error)
    return res.status(500).json({ error: 'Could not add the sponsor.' })
  }
})

// DELETE /me/sponsors/:id — always allowed, so a Task Maker can tidy up after
// turning the switch off.
router.delete('/me/sponsors/:id', requireAuth('volunteer'), async (req, res) => {
  try {
    const { rowCount } = await query('DELETE FROM organizer_sponsors WHERE id = $1 AND user_id = $2', [String(req.params.id || ''), req.auth.sub])
    if (!rowCount) return res.status(404).json({ error: 'Sponsor not found.' })
    return res.json({ ok: true })
  } catch (error) {
    console.error('organizer sponsor delete failed:', error)
    return res.status(500).json({ error: 'Could not remove the sponsor.' })
  }
})

// GET /sponsor-logo/:logoId — for signed-in people, as a blob. Nothing for a
// suspended Task Maker or across a block, like their own logo.
router.get('/sponsor-logo/:logoId', requireAuth(), async (req, res) => {
  const logoId = String(req.params.logoId || '')
  const notFound = () => res.status(404).json({ error: 'Not found.' })
  if (!/^sl_[0-9a-f]{24}$/.test(logoId)) return notFound()
  try {
    const { rows: [row] } = await query(
      `SELECT sp.logo, sp.logo_type FROM organizer_sponsors sp JOIN users u ON u.id = sp.user_id
        WHERE sp.logo_id = $1
          AND (u.id = $2 OR (u.posting_suspended_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM user_blocks b
                             WHERE (b.blocker_id = $2 AND b.blocked_id = u.id)
                                OR (b.blocker_id = u.id AND b.blocked_id = $2))))`,
      [logoId, req.auth.sub],
    )
    if (!row?.logo || !LOGO_TYPES.includes(row.logo_type)) return notFound()
    res.set('Content-Type', row.logo_type)
    res.set('Cache-Control', 'private, max-age=86400')
    res.set('X-Content-Type-Options', 'nosniff')
    return res.send(row.logo)
  } catch (error) {
    console.error('sponsor logo read failed:', error)
    return res.status(500).json({ error: 'Could not load the logo.' })
  }
})

export default router
