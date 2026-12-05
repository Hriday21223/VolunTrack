import { query, hasDatabase } from './db.js'

// Maintenance switch in Admin → Site settings (#1164): like MAINTENANCE_MODE=1
// on Render (#725), but turned on and off from the panel, with a message.
// While on, every change (anything but GET/HEAD/OPTIONS) answers 503 with
// `maintenance: true`, except sign-in (so an admin can get in to turn it off)
// and anything an admin does. Reads keep working. Stored in site_settings and
// cached here: the instance that saves it knows at once, any other within
// CACHE_MS.

const KEY = 'maintenance_mode'
const CACHE_MS = 30_000
export const MAX_MESSAGE = 300
export const DEFAULT_MESSAGE = 'VolunTrack is being updated. Please try again in a few minutes. Hours you log now are kept on your device and sent automatically.'

let state = { on: false, message: '', since: null }
let loadedAt = 0
let loading = null

export function cleanMaintenance(input) {
  const on = input?.on === true
  const message = String(input?.message || '').replace(/\s+/g, ' ').trim().slice(0, MAX_MESSAGE)
  return { on, message }
}

async function load() {
  if (!hasDatabase()) return state
  try {
    const { rows: [r] } = await query('SELECT value FROM site_settings WHERE key = $1', [KEY])
    const v = r ? JSON.parse(r.value) : null
    state = v ? { on: v.on === true, message: v.message || '', since: v.since || null } : { on: false, message: '', since: null }
  } catch (e) { console.error('maintenance setting load failed:', e.message) }
  loadedAt = Date.now()
  return state
}

// Fresh enough for the middleware without waiting on the database every
// request: answers the cached state and refreshes it in the background.
export function maintenanceNow() {
  if (Date.now() - loadedAt > CACHE_MS && !loading) loading = load().finally(() => { loading = null })
  return state
}

export async function readMaintenance() {
  if (Date.now() - loadedAt > CACHE_MS) await load()
  return state
}

export async function saveMaintenance(input, adminId) {
  const { on, message } = cleanMaintenance(input)
  const since = on ? (state.on && state.since ? state.since : new Date().toISOString()) : null
  const value = JSON.stringify({ on, message, since, by: adminId })
  await query(
    `INSERT INTO site_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY, value],
  )
  state = { on, message, since }
  loadedAt = Date.now()
  return state
}

// Sign-in steps stay open while it's on, so an admin can sign in to turn it off.
const SIGN_IN_PATHS = /^\/api\/auth\/(login|totp\/challenge|passkey\/challenge|email-otp|sso\/exchange|reauth)/

export function maintenanceGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  const m = maintenanceNow()
  if (!m.on || req.auth?.role === 'admin') return next()
  const path = String(req.originalUrl || '').split('?')[0]
  if (SIGN_IN_PATHS.test(path)) return next()
  res.set('Retry-After', '300')
  return res.status(503).json({ error: m.message || DEFAULT_MESSAGE, maintenance: true })
}
