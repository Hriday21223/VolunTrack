import crypto from 'node:crypto'
import { query, hasDatabase } from './db.js'
import { uid } from './ids.js'

// Invite-only early access (Dec 22, 2026, owner's wish: the free server can't
// hold everyone before launch). While the switch is on, a new student, event
// host or parent account (POST /api/auth/register, Google/Apple included)
// needs an early-access code: a shared word made in Admin → Site settings,
// usable up to `max_uses` times (e.g. one per club, 60 uses). Schools, clubs
// and organizations sign up as before. Off = everyone signs up as before.

const KEY = 'early_access'
const CACHE_MS = 30_000
export const CODE_RE = /^[A-Z0-9-]{4,24}$/
export const MAX_USES = 5000
// Each code is for one kind of account (owner's wish, Dec 22, 2026): a
// student code can't make a parent account. NULL (codes made before this)
// works for any of them.
export const CODE_ROLES = ['student', 'parent', 'volunteer', 'club']

// A code can be for more than one kind (owner's wish, Dec 23, 2026), e.g.
// students and parents but not Task Makers: stored comma-separated
// ('student,parent'). All three, or 'any', is stored as NULL. Returns
// undefined when nothing valid was picked.
export function codeRolesValue(input) {
  const list = (Array.isArray(input) ? input : String(input ?? '').split(','))
    .map((r) => String(r).trim())
  if (list.includes('any')) return null
  const picked = CODE_ROLES.filter((r) => list.includes(r))
  if (picked.length === 0) return undefined
  return picked.length === CODE_ROLES.length ? null : picked.join(',')
}

// Does a code stored with this for_role let this kind of account sign up?
export function codeAllowsRole(forRole, role) {
  return forRole == null || String(forRole).split(',').includes(String(role || ''))
}

let state = { on: false }
let loadedAt = 0

export function cleanCode(input) {
  return String(input || '').trim().toUpperCase().replace(/\s+/g, '')
}

export async function readEarlyAccess() {
  if (!hasDatabase()) return state
  if (Date.now() - loadedAt < CACHE_MS) return state
  try {
    const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [KEY])
    const v = r ? JSON.parse(r.value) : null
    state = { on: v?.on === true }
  } catch (e) { console.error('early access setting load failed:', e.message) }
  loadedAt = Date.now()
  return state
}

export async function saveEarlyAccess(on, adminId) {
  await query(
    `INSERT INTO site_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY, JSON.stringify({ on: on === true, by: adminId, at: new Date().toISOString() })],
  )
  state = { on: on === true }
  loadedAt = Date.now()
  return state
}

export const CODE_NEEDED = 'VolunTrack is invite-only until launch. Enter your early-access code.'
export const CODE_WRONG = 'That early-access code isn’t right, or it has been used up.'
export const CODE_OTHER_TYPE = 'That early-access code is for a different kind of account. Check you picked the right account type, or ask for the right code.'

// Wrong code, used up, or for another kind of account?
async function whyRefused(c) {
  const { rows } = await query(
    'SELECT 1 FROM early_access_codes WHERE code = $1 AND ended_at IS NULL AND uses < max_uses', [c],
  )
  return { status: 403, error: rows[0] ? CODE_OTHER_TYPE : CODE_WRONG, earlyAccess: true }
}

// Is this code usable right now? (Checked at send-code, so a wrong code is
// caught before an email goes out; nothing is spent.)
export async function earlyAccessProblem(code, role) {
  if (!(await readEarlyAccess()).on) return null
  const c = cleanCode(code)
  if (!c) return { status: 403, error: CODE_NEEDED, earlyAccess: true }
  const { rows } = await query(
    `SELECT 1 FROM early_access_codes WHERE code = $1 AND ended_at IS NULL AND uses < max_uses
        AND (for_role IS NULL OR $2 = ANY(string_to_array(for_role, ',')))`,
    [c, String(role || '')],
  )
  return rows[0] ? null : whyRefused(c)
}

// Spends one use in a single conditional UPDATE, so two sign-ups can't take
// the last one. Returns the code's id (to give back if the sign-up then
// fails), null when the switch is off, or a problem.
export async function spendEarlyAccess(code, role) {
  if (!(await readEarlyAccess()).on) return { id: null }
  const c = cleanCode(code)
  if (!c) return { problem: { status: 403, error: CODE_NEEDED, earlyAccess: true } }
  const { rows } = await query(
    `UPDATE early_access_codes SET uses = uses + 1
      WHERE code = $1 AND ended_at IS NULL AND uses < max_uses
        AND (for_role IS NULL OR $2 = ANY(string_to_array(for_role, ','))) RETURNING id`,
    [c, String(role || '')],
  )
  return rows[0] ? { id: rows[0].id } : { problem: await whyRefused(c) }
}

export async function giveBackEarlyAccess(id) {
  if (!id) return
  await query('UPDATE early_access_codes SET uses = GREATEST(uses - 1, 0) WHERE id = $1', [id])
    .catch((e) => console.error('early access give back failed:', e.message))
}

// ---------------------------------------------------------------------------
// Making and changing codes, shared by the admin screen and the automation key.

export class CodeError extends Error {
  constructor(message, status = 400) { super(message); this.status = status }
}

export async function createCode({ code, label, forRoles, maxUses, by, viaKey = false }) {
  const c = cleanCode(code) || `VT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  if (!CODE_RE.test(c)) throw new CodeError('Use 4 to 24 letters, numbers or dashes for the code.')
  const n = Number(maxUses)
  if (!Number.isInteger(n) || n < 1 || n > MAX_USES) throw new CodeError(`Pick how many people can use it (1 to ${MAX_USES}).`)
  const forRole = codeRolesValue(forRoles)
  if (forRole === undefined) throw new CodeError('Pick which kind of account the code is for.')
  const l = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 80) || null
  try {
    await query(
      'INSERT INTO early_access_codes (id, code, label, for_role, max_uses, created_by, via_key) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [uid('eac'), c, l, forRole, n, by || null, viaKey],
    )
  } catch (error) {
    if (error.code === '23505') throw new CodeError('That code already exists. Pick another.', 409)
    throw error
  }
  return c
}

// Up or down, never below the number who already used it. `where` is
// { id } (admin screen) or { code } (automation key).
export async function setCodeMaxUses(where, maxUses) {
  const n = Number(maxUses)
  if (!Number.isInteger(n) || n < 1 || n > MAX_USES) throw new CodeError(`Pick how many people can use it (1 to ${MAX_USES}).`)
  const [col, val] = where.id ? ['id', String(where.id)] : ['code', cleanCode(where.code)]
  const { rows: [r] } = await query(`SELECT uses FROM early_access_codes WHERE ${col} = $1 AND ended_at IS NULL`, [val])
  if (!r) throw new CodeError('That code has ended or doesn’t exist. Make a new one.', 404)
  if (n < r.uses) throw new CodeError(`${r.uses} people already used it, so it can’t be lower than ${r.uses}.`)
  await query(`UPDATE early_access_codes SET max_uses = GREATEST($2, uses) WHERE ${col} = $1 AND ended_at IS NULL`, [val, n])
}

// ---------------------------------------------------------------------------
// The automation key (owner's wish, Dec 23, 2026): one key, made by the admin
// and shown once, that an outside automation (the Instagram DM flow) uses to
// read the open codes, make a code and change a code's People number. It can
// do nothing else: no ending codes, no on/off switch, no other route, and at
// most KEY_DAILY_CODES new codes a day. Only a SHA-256 of it is kept (it is 32
// random bytes, so a fast hash is enough). Making a new key replaces the old.

const KEY_SETTING = 'early_access_key'
const KEY_RE = /^vt_eak_[A-Za-z0-9_-]{43}$/
export const KEY_DAILY_CODES = 10
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex')

async function readKeyRow() {
  const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [KEY_SETTING])
  try { return r ? JSON.parse(r.value) : null } catch { return null }
}

export async function automationKeyInfo() {
  const k = await readKeyRow()
  return k?.hash ? { hint: k.hint, createdAt: k.at, lastUsedAt: k.lastUsedAt || null } : null
}

export async function makeAutomationKey(adminId) {
  const key = `vt_eak_${crypto.randomBytes(32).toString('base64url')}`
  const value = { hash: sha256(key), hint: key.slice(-4), at: new Date().toISOString(), by: adminId }
  await query(
    `INSERT INTO site_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY_SETTING, JSON.stringify(value)],
  )
  return key
}

export async function revokeAutomationKey() {
  await query('DELETE FROM site_settings WHERE key = $1', [KEY_SETTING])
}

// Middleware: `Authorization: Bearer vt_eak_…`. Sets req.earlyKey = { by }.
export async function requireAutomationKey(req, res, next) {
  const header = String(req.headers.authorization || '')
  const key = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!KEY_RE.test(key)) return res.status(401).json({ error: 'Send the early-access key as "Authorization: Bearer vt_eak_…".' })
  try {
    const k = await readKeyRow()
    const given = Buffer.from(sha256(key), 'hex')
    const stored = Buffer.from(k?.hash || '0'.repeat(64), 'hex')
    if (!k?.hash || !crypto.timingSafeEqual(given, stored)) return res.status(401).json({ error: 'That early-access key is not valid.' })
    req.earlyKey = { by: k.by || null }
    // At most one write a minute, so a busy automation doesn't hammer the row.
    if (!k.lastUsedAt || Date.now() - Date.parse(k.lastUsedAt) > 60_000) {
      query('UPDATE site_settings SET value = $2 WHERE key = $1', [KEY_SETTING, JSON.stringify({ ...k, lastUsedAt: new Date().toISOString() })]).catch(() => {})
    }
    next()
  } catch (error) {
    console.error('early access key check failed:', error.message)
    return res.status(500).json({ error: 'Could not check the key.' })
  }
}

export async function codesMadeByKeyToday() {
  const { rows: [r] } = await query("SELECT COUNT(*)::int AS n FROM early_access_codes WHERE via_key AND created_at > now() - interval '1 day'")
  return r.n
}

const SIGNUP_PAGE = { student: 'student', parent: 'parent', volunteer: 'task-maker' }
export function signupLink(code, forRole) {
  const roles = forRole ? String(forRole).split(',') : []
  const page = roles.length === 1 ? SIGNUP_PAGE[roles[0]] : ''
  const base = String(process.env.FRONTEND_URL || 'https://volunteer-track-two.vercel.app').replace(/\/$/, '')
  return `${base}/register${page ? `/${page}` : ''}?early=${encodeURIComponent(code)}`
}
