import { query, hasDatabase } from './db.js'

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
export const CODE_ROLES = ['student', 'parent', 'volunteer']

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
