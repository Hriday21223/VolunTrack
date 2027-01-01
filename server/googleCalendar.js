// Google Calendar on a booking page: an admin connects their own calendar and
// the times they're busy there are hidden (server/bookingStore.js). We ask
// Google only for free/busy (the calendar.freebusy scope), so we never see
// what an event is, and busy times are never saved. Off until
// GOOGLE_CALENDAR_CLIENT_ID / _SECRET, PUBLIC_API_URL and APP_ENCRYPTION_KEY
// are set. The refresh token is stored encrypted in admin_calendar_links.
import { query } from './db.js'
import { hasEncryptionKey, encryptSecret, decryptSecret } from './secrets.js'
import { emailFromIdToken } from './storage/gdrive.js'
import { notifyAdmins } from './adminNotify.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy'
const CACHE_MS = 60 * 1000
const STALE_MS = 60 * 60 * 1000

const apiBase = () => (process.env.PUBLIC_API_URL || '').replace(/\/$/, '')
export const calendarRedirect = () => `${apiBase()}/api/booking/google/callback`
export const googleCalendarOn = (env = process.env) =>
  Boolean(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET && env.PUBLIC_API_URL) && hasEncryptionKey()

export function calendarAuthUrl(state) {
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  for (const [k, v] of Object.entries({
    client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID || '', redirect_uri: calendarRedirect(), response_type: 'code',
    scope: `${CALENDAR_SCOPE} openid email`, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
  })) u.searchParams.set(k, v)
  return u.toString()
}

async function tokenRequest(fields) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CALENDAR_CLIENT_ID || '', client_secret: process.env.GOOGLE_CALENDAR_CLIENT_SECRET || '', ...fields }),
    signal: AbortSignal.timeout(8000),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok || !d.access_token) throw Object.assign(new Error(d.error || `Google sign-in failed (${res.status})`), { gone: d.error === 'invalid_grant' })
  return d
}

/** Google's answer → [{ start, end }] in ms. Pure, for tests. */
export function readBusy(data) {
  const cal = data?.calendars?.primary
  if (!cal || cal.errors?.length) throw new Error('Google did not return the calendar.')
  return (cal.busy || []).map((b) => ({ start: Date.parse(b.start), end: Date.parse(b.end) }))
    .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start)
}

const tokens = new Map() // admin id → { token, until }
const cache = new Map() // admin id → { at, busy }
const forget = (id) => { tokens.delete(id); cache.delete(id) }

/** Saves the calendar from Google's redirect. */
export async function connectCalendar(adminId, code) {
  const d = await tokenRequest({ code, redirect_uri: calendarRedirect(), grant_type: 'authorization_code' })
  if (!String(d.scope || '').split(' ').includes(CALENDAR_SCOPE)) throw Object.assign(new Error('calendar access not granted'), { code: 'scope' })
  if (!d.refresh_token) throw new Error('Google returned no refresh token')
  await query(
    `INSERT INTO admin_calendar_links (admin_id, email, token_encrypted) VALUES ($1, $2, $3)
     ON CONFLICT (admin_id) DO UPDATE SET email = $2, token_encrypted = $3, broken_at = NULL, connected_at = now()`,
    [adminId, emailFromIdToken(d.id_token), encryptSecret(d.refresh_token)],
  )
  forget(adminId)
}

/** → { on, email, broken } for the settings card. */
export async function calendarStatus(adminId) {
  const available = googleCalendarOn()
  const { rows: [r] } = await query('SELECT email, broken_at FROM admin_calendar_links WHERE admin_id = $1', [adminId])
  return { available, connected: Boolean(r), email: r?.email || null, broken: Boolean(r?.broken_at) }
}

/** Disconnects it, and gives the access back to Google. */
export async function disconnectCalendar(adminId) {
  forget(adminId)
  const { rows: [r] } = await query('DELETE FROM admin_calendar_links WHERE admin_id = $1 RETURNING email, token_encrypted', [adminId])
  if (!r) return
  // Google's revoke ends everything that Google account allowed our project,
  // so leave it alone while the same account holds a school's proof files or
  // another admin's calendar.
  const { rows: [other] } = await query(
    `SELECT 1 FROM tenant_storage WHERE provider = 'gdrive' AND lower(access_key_id) = lower($1)
     UNION ALL SELECT 1 FROM admin_calendar_links WHERE lower(email) = lower($1)`, [r.email || ''])
  if (other || !r.email) return
  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: decryptSecret(r.token_encrypted) }), signal: AbortSignal.timeout(8000),
    })
  } catch (e) { console.error('calendar revoke failed:', e.message) }
}

async function accessToken(adminId, encrypted) {
  const hit = tokens.get(adminId)
  if (hit && hit.until > Date.now() + 60_000) return hit.token
  const d = await tokenRequest({ refresh_token: decryptSecret(encrypted), grant_type: 'refresh_token' })
  tokens.set(adminId, { token: d.access_token, until: Date.now() + (Number(d.expires_in) || 3600) * 1000 })
  return d.access_token
}

/**
 * The busy times in the admin's Google Calendar, or [] when none is connected.
 * Never throws: with Google down it uses times up to an hour old, else none,
 * so the booking page keeps working. When Google says the access is gone, the
 * admin is told once to connect again. `fresh` skips the one-minute cache.
 * Call it before taking the calendar lock, never inside it.
 */
export async function calendarBusy(adminId, { from, to, fresh = false }) {
  if (!googleCalendarOn()) return []
  const hit = cache.get(adminId)
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS && hit.to >= to) return hit.busy
  try {
    const { rows: [r] } = await query('SELECT token_encrypted FROM admin_calendar_links WHERE admin_id = $1 AND broken_at IS NULL', [adminId])
    if (!r) return []
    const token = await accessToken(adminId, r.token_encrypted)
    const res = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: [{ id: 'primary' }] }),
      signal: AbortSignal.timeout(8000),
    })
    if (res.status === 401) tokens.delete(adminId)
    if (!res.ok) throw new Error(`Google Calendar answered ${res.status}`)
    const busy = readBusy(await res.json())
    cache.set(adminId, { at: Date.now(), to, busy })
    return busy
  } catch (e) {
    console.error('google calendar read failed:', e.message)
    if (e.gone) {
      const { rowCount } = await query('UPDATE admin_calendar_links SET broken_at = now() WHERE admin_id = $1 AND broken_at IS NULL', [adminId]).catch(() => ({ rowCount: 0 }))
      if (rowCount) notifyAdmins([adminId], { kind: 'admin_meeting', title: 'Your Google Calendar is disconnected', body: 'Your booking page can’t see when you’re busy there. Connect it again.', link: '/admin/calendar' })
    }
    return hit && Date.now() - hit.at < STALE_MS ? hit.busy : []
  }
}
