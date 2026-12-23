import express from 'express'
import rateLimit from '../limiter.js'
import validator from 'validator'
import { query, hasDatabase } from '../db.js'
import { requireAuth } from '../auth.js'
import { normalizePromo, publicPromo, NO_PROMO } from '../promo.js'
import { hasEncryptionKey } from '../secrets.js'
import { emailStatus, emailHealthSnapshot, refreshEmailHealth, sendEmail } from '../email.js'
import { EMAIL_KEY_FIELDS, saveEmailOverrides } from '../emailSettings.js'
import { recordAudit, AUDIT } from '../audit.js'
import { readMaintenance, saveMaintenance, DEFAULT_MESSAGE } from '../maintenance.js'
import {
  readEarlyAccess, saveEarlyAccess, createCode, setCodeMaxUses, CodeError,
  automationKeyInfo, makeAutomationKey, revokeAutomationKey, requireAutomationKey,
  codesMadeByKeyToday, KEY_DAILY_CODES, signupLink,
} from '../earlyAccess.js'
import { uid } from '../ids.js'
import crypto from 'node:crypto'
import { perPersonKey, EVERYDAY_MAX } from '../rateKey.js'
import { requireOwnerOk } from '../approvals.js'
import { LAUNCH_DATE } from '../launchChecklist.js'

const router = express.Router()

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: EVERYDAY_MAX, keyGenerator: perPersonKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
})

function requireDb(_req, res, next) {
  if (!hasDatabase()) return res.status(503).json({ error: 'Server database is not configured.' })
  next()
}

const DEFAULT_OFFICE_HOURS = {
  days: 'Monday – Friday',
  hours: '9:00 AM – 5:00 PM (CT)',
  note: 'Replies may take up to 48 hours.',
}

// Maintenance switch (#1164). GET is public: the app checks it on load and
// while its maintenance notice is showing, so it has its own roomier limit.
const statusLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: EVERYDAY_MAX, keyGenerator: perPersonKey, standardHeaders: true, legacyHeaders: false })
router.get('/maintenance', statusLimiter, async (_req, res) => {
  const m = await readMaintenance().catch(() => ({ on: false }))
  res.set('Cache-Control', 'no-store')
  return res.json({ on: m.on, message: m.on ? (m.message || null) : null, since: m.on ? m.since : null })
})

router.put('/maintenance', limiter, requireDb, requireAuth('admin'), requireOwnerOk('maintenance.on'), async (req, res) => {
  if (typeof req.body?.on !== 'boolean') return res.status(400).json({ error: 'Say whether to turn it on or off.' })
  try {
    const m = await saveMaintenance(req.body, req.auth.sub)
    return res.json({ on: m.on, message: m.message, since: m.since, defaultMessage: DEFAULT_MESSAGE })
  } catch (error) {
    console.error('maintenance save failed:', error.message)
    return res.status(500).json({ error: 'Could not change maintenance mode.' })
  }
})

// Invite-only early access (Dec 22, 2026, server/earlyAccess.js). GET is
// public: the sign-up page asks for a code only while it's on.
router.get('/early-access', statusLimiter, async (_req, res) => {
  const e = await readEarlyAccess().catch(() => ({ on: false }))
  res.set('Cache-Control', 'no-store')
  return res.json({ on: e.on })
})

async function earlyAccessAdminView() {
  const e = await readEarlyAccess()
  const { rows } = await query(
    `SELECT id, code, label, for_role, max_uses, uses, created_at, ended_at FROM early_access_codes
      ORDER BY ended_at IS NOT NULL, created_at DESC LIMIT 200`,
  )
  return {
    on: e.on,
    automationKey: await automationKeyInfo(),
    codes: rows.map((r) => ({ id: r.id, code: r.code, label: r.label, forRole: r.for_role, maxUses: r.max_uses, uses: r.uses, createdAt: r.created_at, endedAt: r.ended_at })),
  }
}

router.get('/early-access/admin', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    return res.json(await earlyAccessAdminView())
  } catch (error) {
    console.error('early access load failed:', error.message)
    return res.status(500).json({ error: 'Could not load early access.' })
  }
})

router.put('/early-access/admin', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  if (typeof req.body?.on !== 'boolean') return res.status(400).json({ error: 'Say whether to turn it on or off.' })
  try {
    await saveEarlyAccess(req.body.on, req.auth.sub)
    return res.json(await earlyAccessAdminView())
  } catch (error) {
    console.error('early access save failed:', error.message)
    return res.status(500).json({ error: 'Could not change early access.' })
  }
})

const codeFail = (res, error, what) => {
  if (error instanceof CodeError) return res.status(error.status).json({ error: error.message })
  console.error(`early access ${what} failed:`, error.message)
  return res.status(500).json({ error: `Could not ${what}.` })
}

// A new code: the admin's own word (e.g. DHS-NHS) or a random one, for one or
// more of student, parent, volunteer (forRoles; the older forRole too).
router.post('/early-access/admin/codes', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    await createCode({ ...req.body, forRoles: req.body?.forRoles ?? req.body?.forRole, by: req.auth.sub })
    return res.status(201).json(await earlyAccessAdminView())
  } catch (error) { return codeFail(res, error, 'make the code') }
})

router.post('/early-access/admin/codes/:id/end', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    await query('UPDATE early_access_codes SET ended_at = now() WHERE id = $1 AND ended_at IS NULL', [String(req.params.id)])
    return res.json(await earlyAccessAdminView())
  } catch (error) {
    console.error('early access end failed:', error.message)
    return res.status(500).json({ error: 'Could not end the code.' })
  }
})

// Change how many people a code is for (owner's wish, Dec 23, 2026): up or
// down, never below the number who already used it.
router.patch('/early-access/admin/codes/:id', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    await setCodeMaxUses({ id: req.params.id }, req.body?.maxUses)
    return res.json(await earlyAccessAdminView())
  } catch (error) { return codeFail(res, error, 'change the code') }
})

// The automation key (server/earlyAccess.js): the admin makes it (shown once)
// or turns it off.
router.post('/early-access/admin/key', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  try {
    const key = await makeAutomationKey(req.auth.sub)
    return res.status(201).json({ key, ...(await earlyAccessAdminView()) })
  } catch (error) { return codeFail(res, error, 'make the key') }
})
router.delete('/early-access/admin/key', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    await revokeAutomationKey()
    return res.json(await earlyAccessAdminView())
  } catch (error) { return codeFail(res, error, 'turn off the key') }
})

// What the automation key can do, and nothing more: see the open codes, make
// a code (up to KEY_DAILY_CODES a day) and change a code's People number.
const keyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again later.' } })
const keyCodes = async () => {
  const { rows } = await query(
    `SELECT code, label, for_role, max_uses, uses, created_at FROM early_access_codes
      WHERE ended_at IS NULL ORDER BY created_at DESC LIMIT 200`,
  )
  return rows.map((r) => ({
    code: r.code, label: r.label, forRoles: r.for_role ? r.for_role.split(',') : ['student', 'parent', 'volunteer'],
    uses: r.uses, maxUses: r.max_uses, left: Math.max(r.max_uses - r.uses, 0), signupLink: signupLink(r.code, r.for_role), createdAt: r.created_at,
  }))
}
router.get('/early-access/automation/codes', keyLimiter, requireDb, requireAutomationKey, async (_req, res) => {
  try {
    res.set('Cache-Control', 'no-store')
    return res.json({ on: (await readEarlyAccess()).on, codes: await keyCodes() })
  } catch (error) { return codeFail(res, error, 'load the codes') }
})
router.post('/early-access/automation/codes', keyLimiter, requireDb, requireAutomationKey, async (req, res) => {
  try {
    if (await codesMadeByKeyToday() >= KEY_DAILY_CODES) return res.status(403).json({ error: `This key can make up to ${KEY_DAILY_CODES} codes a day. Make more in Admin.` })
    const code = await createCode({ label: req.body?.label, forRoles: req.body?.forRoles, maxUses: req.body?.maxUses, by: req.earlyKey.by, viaKey: true })
    console.log(`early access code ${code} made by the automation key`)
    const made = (await keyCodes()).find((c) => c.code === code)
    return res.status(201).json(made)
  } catch (error) { return codeFail(res, error, 'make the code') }
})
router.patch('/early-access/automation/codes/:code', keyLimiter, requireDb, requireAutomationKey, async (req, res) => {
  try {
    await setCodeMaxUses({ code: req.params.code }, req.body?.maxUses)
    const code = String(req.params.code).trim().toUpperCase()
    return res.json((await keyCodes()).find((c) => c.code === code) || { ok: true })
  } catch (error) { return codeFail(res, error, 'change the code') }
})

// Daily numbers for the automation key (owner's wish, Dec 23, 2026): counts
// only, never a name, email or message, so a morning email can say "12 new
// students yesterday". Days are Chicago days; @test.com accounts don't count.
const TZ = 'America/Chicago'
const ROLES = ['student', 'parent', 'volunteer', 'school', 'school_staff', 'org']
const byRole = (rows) => Object.fromEntries(ROLES.map((r) => [r, rows.find((x) => x.role === r)?.n || 0]))
router.get('/automation/stats', keyLimiter, requireDb, requireAutomationKey, async (_req, res) => {
  try {
    const day = `(now() AT TIME ZONE '${TZ}')::date`
    const yesterday = `created_at >= ((${day} - 1)::timestamp AT TIME ZONE '${TZ}') AND created_at < (${day}::timestamp AT TIME ZONE '${TZ}')`
    const today = `created_at >= (${day}::timestamp AT TIME ZONE '${TZ}')`
    const real = "email NOT ILIKE '%@test.com'"
    const count = async (sql) => (await query(sql)).rows[0]?.n || 0
    const roles = async (when) => byRole((await query(`SELECT role, COUNT(*)::int AS n FROM users WHERE ${real} ${when ? `AND ${when}` : ''} GROUP BY role`)).rows)
    const [{ rows: [d] }, yRoles, tRoles, totals] = await Promise.all([
      query(`SELECT (${day} - 1)::text AS yesterday, ${day}::text AS today`),
      roles(yesterday), roles(today), roles(null),
    ])
    const [schools, orgs, early, hours, contact, rev, codes, e] = await Promise.all([
      count(`SELECT COUNT(*)::int AS n FROM schools WHERE ${yesterday}`),
      count(`SELECT COUNT(*)::int AS n FROM organizations WHERE ${yesterday}`),
      count(`SELECT COUNT(*)::int AS n FROM users WHERE ${real} AND early_access_code_id IS NOT NULL AND ${yesterday}`),
      query(`SELECT COALESCE(SUM(l.hours), 0)::float AS h, COUNT(*)::int AS n FROM logs l JOIN users u ON u.id = l.user_id
              WHERE u.email NOT ILIKE '%@test.com' AND l.created_at >= ((${day} - 1)::timestamp AT TIME ZONE '${TZ}') AND l.created_at < (${day}::timestamp AT TIME ZONE '${TZ}')`),
      count(`SELECT COUNT(*)::int AS n FROM contact_messages WHERE direction = 'inbound' AND ${yesterday}`),
      query(`SELECT COUNT(*)::int AS n, ROUND(AVG(rating)::numeric, 1)::float AS avg, COUNT(*) FILTER (WHERE rating <= 2)::int AS low FROM reviews WHERE ${yesterday}`),
      keyCodes(),
      readEarlyAccess(),
    ])
    const daysToLaunch = Math.ceil((Date.parse(`${LAUNCH_DATE}T00:00:00-06:00`) - Date.now()) / 86_400_000)
    res.set('Cache-Control', 'no-store')
    return res.json({
      timezone: TZ,
      yesterday: d.yesterday,
      today: d.today,
      launchDate: LAUNCH_DATE,
      daysToLaunch,
      newAccounts: { yesterday: yRoles, todaySoFar: tRoles },
      totalAccounts: totals,
      newSchools: schools,
      newOrganizations: orgs,
      hoursLogged: { entries: hours.rows[0].n, hours: hours.rows[0].h },
      contactMessages: contact,
      reviews: { count: rev.rows[0].n, averageRating: rev.rows[0].avg, lowRatings: rev.rows[0].low },
      earlyAccess: {
        on: e.on,
        signupsYesterday: early,
        codes: codes.map(({ code, forRoles, uses, maxUses, left }) => ({ code, forRoles, uses, maxUses, left })),
      },
    })
  } catch (error) { return codeFail(res, error, 'load the numbers') }
})

// Public: the Contact page reads this to render the office-hours card.
router.get('/office-hours', limiter, requireDb, async (_req, res) => {
  try {
    const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'office_hours'`)
    if (rows.length === 0) return res.json(DEFAULT_OFFICE_HOURS)
    return res.json({ ...DEFAULT_OFFICE_HOURS, ...JSON.parse(rows[0].value) })
  } catch (error) {
    console.error('get office hours failed:', error)
    return res.status(500).json({ error: 'Could not fetch office hours.' })
  }
})

// Admin-only: edit the office-hours card from the admin panel.
router.patch('/office-hours', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const days = String(req.body.days || '').trim()
  const hours = String(req.body.hours || '').trim()
  const note = String(req.body.note || '').trim()

  if (!days || days.length > 200) return res.status(400).json({ error: 'Invalid days.' })
  if (!hours || hours.length > 200) return res.status(400).json({ error: 'Invalid hours.' })
  if (note.length > 200) return res.status(400).json({ error: 'Invalid note.' })

  try {
    const value = JSON.stringify({ days, hours, note })
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('office_hours', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
      [value],
    )
    return res.json({ days, hours, note })
  } catch (error) {
    console.error('update office hours failed:', error)
    return res.status(500).json({ error: 'Could not update office hours.' })
  }
})

// --- Payment instructions ("how to pay us") ---

// Free-form bank details the admin fills in once, rendered wherever a customer
// is asked to pay (dashboards, invoice emails, payment notices) next to their
// account code. Every field is optional — an unset setting renders nothing.
const PAYMENT_INSTRUCTION_FIELDS = ['bankName', 'accountName', 'accountNumber', 'routingNumber', 'swift', 'reference', 'notes']

// Shared with server/routes/invoices.js and the payment-notice emails, which
// need the instructions server-side rather than over HTTP.
export async function getPaymentInstructions() {
  try {
    const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'payment_instructions'`)
    if (rows.length === 0) return null
    const parsed = JSON.parse(rows[0].value)
    return PAYMENT_INSTRUCTION_FIELDS.some((f) => parsed[f]) ? parsed : null
  } catch (error) {
    console.error('get payment instructions failed:', error)
    return null
  }
}

// Bank details, so unlike /office-hours this is NOT public — only the accounts
// that actually receive an invoice (and the admin) can read it.
router.get('/payment-instructions', limiter, requireDb, requireAuth('school', 'school_staff', 'org', 'admin'), async (_req, res) => {
  const instructions = await getPaymentInstructions()
  return res.json(instructions || {})
})

// Admin-only: edit the payment instructions from the admin panel.
router.patch('/payment-instructions', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const value = {}
  for (const field of PAYMENT_INSTRUCTION_FIELDS) {
    const raw = String(req.body[field] ?? '').trim()
    const max = field === 'notes' ? 1000 : 200
    if (raw.length > max) return res.status(400).json({ error: `${field} is too long.` })
    if (raw) value[field] = raw
  }

  try {
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('payment_instructions', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
      [JSON.stringify(value)],
    )
    return res.json(value)
  } catch (error) {
    console.error('update payment instructions failed:', error)
    return res.status(500).json({ error: 'Could not update payment instructions.' })
  }
})

// --- Join offer ("10% off your first month") ---

// The single active offer, raw and including `enabled`. Admin-side and
// server-side readers use this; the public one below strips it.
export async function getPromoOffer() {
  try {
    const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'promo_offer'`)
    if (rows.length === 0) return { ...NO_PROMO }
    const { offer } = normalizePromo(JSON.parse(rows[0].value))
    // A stored row that no longer validates (an older shape, a hand-edited
    // value) is treated as "no offer" rather than crashing every reader.
    return offer || { ...NO_PROMO }
  } catch (error) {
    console.error('get promo offer failed:', error)
    return { ...NO_PROMO }
  }
}

/**
 * How many times a code has been claimed. Counted from the invoices themselves
 * rather than a counter column, so voiding an invoice returns its use and there
 * is no separate tally that can drift. An uncoded offer is never capped, so it
 * has nothing to count.
 */
export async function countPromoRedemptions(code) {
  if (!code) return 0
  try {
    const { rows } = await query(
      `SELECT count(*)::int AS n FROM invoices WHERE discount_code = $1 AND status <> 'void'`,
      [code],
    )
    return rows[0]?.n || 0
  } catch (error) {
    console.error('count promo redemptions failed:', error)
    // Fail closed: an unknown count reads as "fully claimed" rather than
    // letting a broken query hand out an unlimited number of discounts.
    return Number.MAX_SAFE_INTEGER
  }
}

// Public: the landing-page hero renders this, and nothing else does — see
// CLAUDE.md for why the offer is kept off the signup pages and dashboards. Returns `{ offer: null }` when nothing is running — there is
// nothing sensitive here, it is marketing copy the admin chose to publish.
router.get('/promo', limiter, async (_req, res) => {
  if (!hasDatabase()) return res.json({ offer: null })
  const offer = await getPromoOffer()
  return res.json({ offer: publicPromo(offer, await countPromoRedemptions(offer.code)) })
})

// Admin-only: read the offer back for editing, `enabled` and all.
router.get('/promo/admin', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  const offer = await getPromoOffer()
  return res.json({ offer, redemptionsUsed: await countPromoRedemptions(offer.code) })
})

// Admin-only: replace the offer. There is exactly one, so this is a full
// overwrite rather than a merge — clearing a field in the form clears it here.
router.patch('/promo', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { offer, error } = normalizePromo(req.body)
  if (error) return res.status(400).json({ error })
  try {
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('promo_offer', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
      [JSON.stringify(offer)],
    )
    return res.json({ offer, redemptionsUsed: await countPromoRedemptions(offer.code) })
  } catch (err) {
    console.error('update promo offer failed:', err)
    return res.status(500).json({ error: 'Could not update the offer.' })
  }
})

// --- Blueprint docs (the admin panel's Blueprint tab) ---

// Links to the living reference pages for how this app is built. They are kept
// out of the repo so they can be refreshed without a deploy, and out of every
// public surface: they spell out each role's powers and every server gate, so
// both reading and editing them is admin-only.
//
// The two shipped links are the defaults, returned when nothing has been saved
// yet. Saving is a full overwrite of the list, so an admin can also drop one.
const DEFAULT_BLUEPRINT_DOCS = [
  {
    title: 'The VolunTrack Field Guide',
    url: 'https://claude.ai/artifact/6kfF7uqPM7rSG9maQWYKyh',
    summary: 'Every role and feature, read from the source: what each of the seven account types can do, billing and pricing, supervisor verification, public tasks, auth, data custody, and the quirks worth knowing.',
  },
  {
    title: 'App Pipeline',
    url: 'https://claude.ai/artifact/Vgp53Gh2VBkYgQf1SMVAEq',
    summary: 'How a click becomes a stored hour: the localStorage lane, the Postgres lane, the direct-to-bucket proof path, the middleware chain, and all 18 mounted routers with their access gates.',
  },
]

const MAX_BLUEPRINT_DOCS = 30

// A link an admin pastes here is rendered as an anchor in their own panel, so
// the scheme matters: only https, never a javascript: or data: URL.
function normalizeBlueprintDocs(input) {
  if (!Array.isArray(input)) return { error: 'Expected a list of blueprints.' }
  if (input.length > MAX_BLUEPRINT_DOCS) return { error: `At most ${MAX_BLUEPRINT_DOCS} blueprints.` }

  const docs = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') return { error: 'Each blueprint needs a title and a link.' }
    const title = String(raw.title ?? '').trim()
    const url = String(raw.url ?? '').trim()
    const summary = String(raw.summary ?? '').trim()

    if (!title || title.length > 120) return { error: 'A blueprint needs a title of 1–120 characters.' }
    if (!validator.isURL(url, { protocols: ['https'], require_protocol: true })) {
      return { error: `"${title}" needs an https link.` }
    }
    if (url.length > 500) return { error: `The link for "${title}" is too long.` }
    if (summary.length > 800) return { error: `The summary for "${title}" is too long.` }

    docs.push(summary ? { title, url, summary } : { title, url })
  }
  return { docs }
}

router.get('/blueprint-docs', limiter, requireDb, requireAuth('admin'), async (_req, res) => {
  try {
    const { rows } = await query(`SELECT value FROM site_settings WHERE key = 'blueprint_docs'`)
    if (rows.length === 0) return res.json({ docs: DEFAULT_BLUEPRINT_DOCS })
    const { docs } = normalizeBlueprintDocs(JSON.parse(rows[0].value))
    // A stored value that no longer validates falls back to the defaults rather
    // than emptying the tab.
    return res.json({ docs: docs || DEFAULT_BLUEPRINT_DOCS })
  } catch (error) {
    console.error('get blueprint docs failed:', error)
    return res.status(500).json({ error: 'Could not fetch the blueprints.' })
  }
})

router.put('/blueprint-docs', limiter, requireDb, requireAuth('admin'), async (req, res) => {
  const { docs, error } = normalizeBlueprintDocs(req.body.docs)
  if (error) return res.status(400).json({ error })
  try {
    await query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ('blueprint_docs', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = now()`,
      [JSON.stringify(docs)],
    )
    return res.json({ docs })
  } catch (err) {
    console.error('update blueprint docs failed:', err)
    return res.status(500).json({ error: 'Could not save the blueprints.' })
  }
})

// ----- Email provider keys (#302) -----
// Lets an admin replace a revoked Brevo key or Gmail app password from Admin →
// Settings instead of editing Render. The keys are write-only: nothing here
// ever returns one, only whether it is set and where it came from.

const emailTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many test emails. Please try again later.' },
})

function requireEncryption(_req, res, next) {
  if (!hasEncryptionKey()) {
    return res.status(503).json({ error: 'Email keys cannot be saved: APP_ENCRYPTION_KEY is not configured.' })
  }
  next()
}

function emailSettingsResponse() {
  return { ...emailStatus(), encryptionAvailable: hasEncryptionKey(), health: emailHealthSnapshot() }
}

router.get('/email', limiter, requireDb, requireAuth('admin'), (_req, res) => {
  res.json(emailSettingsResponse())
})

router.patch('/email', limiter, requireDb, requireAuth('admin'), requireEncryption, async (req, res) => {
  const set = {}
  for (const field of Object.keys(EMAIL_KEY_FIELDS)) {
    const raw = req.body?.[field]
    if (raw == null || raw === '') continue
    const value = typeof raw === 'string' ? raw.trim() : ''
    // Brevo keys are ~90 characters and Gmail app passwords 16; anything far
    // outside that is a paste mistake, not a key.
    if (value.length < 8 || value.length > 512) {
      return res.status(400).json({ error: `${field === 'brevoApiKey' ? 'Brevo API key' : 'SMTP password'} doesn't look right — check what you pasted.` })
    }
    set[field] = value
  }
  const clear = Array.isArray(req.body?.clear)
    ? [...new Set(req.body.clear)].filter((f) => f in EMAIL_KEY_FIELDS && !(f in set))
    : []
  if (Object.keys(set).length === 0 && clear.length === 0) {
    return res.status(400).json({ error: 'Nothing to change.' })
  }

  try {
    await saveEmailOverrides({ set, clear })
  } catch (error) {
    console.error('update email keys failed:', error.message)
    return res.status(500).json({ error: 'Could not save the email keys.' })
  }
  // Field names only — never a key in the audit trail.
  recordAudit(req, { action: AUDIT.EMAIL_PROVIDER_CHANGED, objectType: 'site_settings', objectId: 'email_overrides', meta: { set: Object.keys(set), cleared: clear } })
  // Probe the new key now so the health shown back reflects it.
  await refreshEmailHealth()
  return res.json(emailSettingsResponse())
})

// Sends a real message to the signed-in admin, which is the only check that
// covers the sender address too — the health probe only proves the key works.
router.post('/email/test', emailTestLimiter, requireDb, requireAuth('admin'), async (req, res) => {
  const to = req.auth.email
  if (!to || !validator.isEmail(to)) return res.status(400).json({ error: 'Your account has no email address to send to.' })
  const result = await sendEmail({
    to,
    subject: 'VolunTrack test email',
    html: '<p>This is a test from System → Site settings. If you can read it, email is working.</p>',
  })
  await refreshEmailHealth()
  return res.json({ sent: result.sent, error: result.sent ? null : (result.error || 'No email provider is configured.'), to, ...emailSettingsResponse() })
})

export default router
